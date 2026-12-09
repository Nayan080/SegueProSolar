import { randomUUID } from "node:crypto";
import { Hono } from "hono";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { indianMobilePattern, monthlyEmi, residentialSubsidy, discoms } from "@segueprosolar/shared";
import catalog from "../../../packages/shared/data/store-catalog.json" with { type: "json" };
import { settlementSplit } from "../../../packages/shared/payments/razorpay-route.js";
import { db } from "./db/client.js";
import { dealers, orderMilestones, qualifiedLeads, sellerOffers, storeOrders, storeProducts } from "./db/schema.js";

export const storeCatalog = catalog;
const mode = z.enum(["subsidized_turnkey", "direct_buy"]);
const point = z.object({ lat: z.number().min(6).max(38), lng: z.number().min(67).max(99) });
export const gisCartSchema = point.extend({
  recommendedKw: z.number().positive().max(1000),
  segment: z.enum(["residential", "rwa", "commercial", "industrial"]),
  systemType: z.enum(["on_grid", "hybrid", "off_grid"]),
  discomCode: z.string().max(30),
  sanctionedLoadKw: z.number().min(0).nullish(),
  isDcr: z.boolean().optional(),
  usableAreaSqft: z.number().nonnegative().max(1e8).nullable().optional(),
  confirmStateTopUp: z.boolean().optional(),
  legacyGbi: z.boolean().optional(),
  households: z.number().int().min(1).max(100000).optional(),
  bill: z.number().min(0).max(1e9).optional(),
});
const cart = z.object({
  site: gisCartSchema.optional(),
  checkoutMode: mode,
  items: z.array(z.object({ id: z.string(), quantity: z.number().int().min(1).max(100) })).min(1).max(25),
  electrical: z.object({
    stringVmp: z.number().positive().optional(),
    arrayWatts: z.number().positive().optional(),
    maxArrayWatts: z.number().positive().optional(),
    batteryVoltage: z.number().positive().optional(),
  }).optional(),
});
const order = cart.extend({
  consent: z.literal(true),
  referralCode: z.string().regex(/^SPS-[A-Z0-9]{8,32}$/).optional(),
  customerName: z.string().trim().min(2).max(100),
  customerPhone: z.string().trim().regex(indianMobilePattern),
});

type Product = typeof catalog[number];
type Cart = z.infer<typeof cart>;
type Selection = { product: Product; quantity: number };
type Offer = {
  dealerId: string; partner: string; km: number | null; price: number; install: number;
  commission: number; days: number; verified: boolean; almm: boolean; demo: boolean;
};

export function alternatives(id: string) {
  const product = catalog.find(row => row.id === id);
  if (!product) return [];
  return catalog.filter(row => row.specGroupId === product.specGroupId).sort((a, b) => a.price - b.price);
}

export function getCart(site: z.infer<typeof gisCartSchema>) {
  const residential = site.segment === "residential" || site.segment === "rwa";
  const category = residential ? (site.systemType === "hybrid" ? "hybrid_battery" : "solar_kit") : "bulk";
  const candidates = catalog.filter(row => row.brand === "Waaree" && row.category === category && row.systemType === site.systemType);
  const nearest = candidates.filter(row => row.capacityKw <= site.recommendedKw + 0.25)
    .sort((a, b) => b.capacityKw - a.capacityKw)[0];
  if (nearest && site.recommendedKw <= nearest.capacityKw * 1.25) return [{ id: nearest.id, quantity: 1 }];
  const modules = catalog.find(row => row.category === "module" && row.brand === "Waaree")!;
  if (site.recommendedKw < modules.capacityKw || site.recommendedKw > 100 * modules.capacityKw) return [];
  return [{ id: modules.id, quantity: Math.floor(site.recommendedKw / modules.capacityKw) }];
}

export function checkCompatibility(input: Cart, items: Selection[], verifiedInstaller = false) {
  const warnings: string[] = [];
  const system = items.find(({ product }) => ["solar_kit", "hybrid_battery", "bulk", "inverter"].includes(product.category))?.product;
  const inverters = items.filter(({ product }) => ["solar_kit", "hybrid_battery", "bulk", "inverter"].includes(product.category));
  if (inverters.some(line => line.product.category === "inverter") && inverters.reduce((sum, line) => sum + line.quantity, 0) > 1) {
    warnings.push("Duplicate inverters: kits already include an inverter. Review standalone inverter quantities.");
    if (new Set(inverters.map(line => line.product.capacityKw + ":" + line.product.phase)).size > 1) warnings.push("The selected inverters have different capacity or phase ratings.");
  }
  const panels = items.filter(({ product }) => ["module", "solar_kit", "hybrid_battery", "bulk"].includes(product.category));
  const dcr = panels.length > 0 && panels.every(({ product }) => product.isDcr);
  if (input.site?.segment === "residential" && (!dcr || input.checkoutMode === "direct_buy")) {
    warnings.push("Residential subsidy requires eligible DCR panels and subsidized turnkey installation by a DISCOM-empaneled partner.");
  }
  if (input.checkoutMode === "subsidized_turnkey" && !verifiedInstaller) warnings.push("Confirm a DISCOM-empaneled installer before relying on subsidy.");
  if (system?.phase === "1ph" && Math.max(system.capacityKw, input.site?.sanctionedLoadKw ?? 0, input.site?.recommendedKw ?? 0) > 5) {
    warnings.push("Check three-phase service with your DISCOM for this system or sanctioned load.");
  }
  const standalonePanels = panels.filter(({ product }) => product.category === "module");
  const electrical = input.electrical;
  if (system?.mppt && electrical?.stringVmp !== undefined) {
    if (electrical.stringVmp < system.mppt[0]! || electrical.stringVmp > system.mppt[1]!) {
      warnings.push("String operating voltage is outside the inverter MPPT range.");
    }
  } else if (standalonePanels.length && system?.mppt) {
    warnings.push("Confirm string count, cold open-circuit voltage, MPPT range and inverter DC limits with the installer.");
  }
  if (electrical?.arrayWatts && electrical.maxArrayWatts && electrical.arrayWatts > electrical.maxArrayWatts) {
    warnings.push("Array wattage exceeds the inverter DC input limit.");
  }
  if (system?.systemType === "hybrid" && system.battery) {
    if (electrical?.batteryVoltage !== undefined && electrical.batteryVoltage !== system.battery) {
      warnings.push("Battery voltage does not match the hybrid inverter specification.");
    } else if (electrical?.batteryVoltage === undefined) {
      warnings.push("Confirm the supplied battery voltage and BMS protocol against the hybrid inverter datasheet.");
    }
  }
  if (panels.length && !system) warnings.push("Select a compatible inverter and protection equipment to complete this panel-only cart.");
  return { passes: warnings.length === 0, warnings };
}

export function milestonePlan(checkoutMode: Cart["checkoutMode"], total: number) {
  const schedule = checkoutMode === "direct_buy" ? [{ label: "Direct shipment", percentage: 100 }] : [
    { label: "Hardware delivery", percentage: 30 },
    { label: "Installation completion", percentage: 50 },
    { label: "DISCOM net-meter commissioning", percentage: 20 },
  ];
  let remaining = total;
  return schedule.map((step, index) => {
    const amountInr = index === schedule.length - 1 ? remaining : Math.round(total * step.percentage / 100);
    remaining -= amountInr;
    return { ...step, stepNumber: index + 1, amountInr, status: "locked" };
  });
}

async function offersFor(product: Product, checkoutMode: Cart["checkoutMode"], site?: Cart["site"]): Promise<Offer[]> {
  if (!process.env.DATABASE_URL) {
    if (checkoutMode === "subsidized_turnkey" && !product.install) return [];
    return [
      { partner: "Delhi catalog sample", lat: 28.61, lng: 77.21, radius: 100 },
      { partner: "India shipping sample", lat: 28.47, lng: 77.03, radius: 3500 },
    ].flatMap((sample, index) => {
      const rad = Math.PI / 180;
      const haversine = site ? Math.sin((site.lat - sample.lat) * rad / 2) ** 2
        + Math.cos(site.lat * rad) * Math.cos(sample.lat * rad) * Math.sin((site.lng - sample.lng) * rad / 2) ** 2 : null;
      const km = haversine === null ? null : 12742 * Math.asin(Math.sqrt(haversine));
      return km !== null && km > sample.radius ? [] : [{
        dealerId: `sample-${index}`, partner: sample.partner, km, price: product.price + index * 500,
        install: product.install, commission: 4 + index, days: 5 + index * 2, verified: false, almm: false, demo: true,
      }];
    });
  }
  const location = site ? sql`ST_SetSRID(ST_MakePoint(${site.lng}, ${site.lat}), 4326)::geography` : undefined;
  const distance = location ? sql<number>`ST_Distance(${dealers.headquartersLocation}, ${location}) / 1000` : sql<null>`NULL`;
  const verified = sql<boolean>`COALESCE(NOT ${dealers.isDemo} AND ${dealers.verifiedAt} IS NOT NULL AND ${site?.discomCode ?? ""} = ANY(${dealers.empaneledDiscoms}), false)`;
  const allowed = checkoutMode === "direct_buy" ? "direct_ship" : checkoutMode;
  const rows = await db.select({
    dealerId: dealers.id, partner: dealers.name, km: distance, price: sellerOffers.offerPriceInr,
    install: sellerOffers.installationFeePerKwInr, commission: sellerOffers.platformCommissionPct,
    days: sellerOffers.deliveryDays, verified, demo: dealers.isDemo, almm: storeProducts.isAlmmListed,
  }).from(sellerOffers).innerJoin(storeProducts, eq(storeProducts.id, sellerOffers.productId))
    .innerJoin(dealers, eq(dealers.id, sellerOffers.dealerId)).where(and(
      eq(storeProducts.skuCode, product.id), eq(storeProducts.isActive, true),
      sql`${sellerOffers.fulfillmentMode} IN (${allowed}, 'both') AND ${sellerOffers.stockStatus} <> 'out_of_stock'`,
      location ? sql`ST_DWithin(${dealers.headquartersLocation}, ${location}, ${dealers.serviceRadiusKm} * 1000)` : undefined,
    )).orderBy(sql`${verified} DESC, ${dealers.isDemo}, ${distance}, ${sellerOffers.offerPriceInr}`);
  return rows.map(row => ({ ...row, almm: row.almm === true, install: row.install ?? 0, commission: Number(row.commission) }));
}

function publicOffer(offer?: Offer) {
  if (!offer) return null;
  const { commission: _commission, dealerId: _dealerId, ...details } = offer;
  return details;
}

const app = new Hono();
const read = async (request: { json(): Promise<unknown> }) => request.json().catch(() => null);
const queryMode = (value?: string) => mode.safeParse(value).data ?? "direct_buy";

app.get("/products", async c => {
  const query = c.req.query();
  const location = point.safeParse({ lat: Number(query.lat), lng: Number(query.lng) }).data;
  const site = location ? { ...location, segment: "residential" as const, systemType: "on_grid" as const,
    recommendedKw: 3, discomCode: query.discomCode ?? "" } : undefined;
  const products = catalog.filter(product => (!query.category || product.category === query.category)
    && (!query.brand || product.brand.toLowerCase() === query.brand.toLowerCase())
    && (!query.spec_group_id || product.specGroupId === query.spec_group_id)
    && (query.is_dcr === undefined || String(product.isDcr) === query.is_dcr));
  const result = await Promise.all(products.map(async product => ({
    ...product, offer: publicOffer((await offersFor(product, queryMode(query.checkout_mode), site).catch(() => []))[0]),
  })));
  return c.json({ products: result });
});

app.get("/products/:id/alternatives", async c => {
  const rows = alternatives(c.req.param("id"));
  if (!rows.length) return c.json({ error: "Product not found." }, 404);
  const query = c.req.query();
  const location = point.safeParse({ lat: Number(query.lat), lng: Number(query.lng) }).data;
  const site = location ? { ...location, segment: "residential" as const, systemType: "on_grid" as const,
    recommendedKw: 3, discomCode: query.discomCode ?? "" } : undefined;
  const products = await Promise.all(rows.map(async product => ({
    ...product, offer: publicOffer((await offersFor(product, queryMode(query.checkout_mode), site).catch(() => []))[0]),
  })));
  products.sort((a, b) => (a.offer?.price ?? a.price) - (b.offer?.price ?? b.price));
  const closest = products.filter(product => product.offer?.km != null)
    .sort((a, b) => a.offer!.km! - b.offer!.km!)[0];
  const longest = Math.max(...products.map(product => product.warranty));
  const uniqueLongest = products.filter(product => product.warranty === longest).length === 1;
  const featured = process.env.DATABASE_URL ? await db.select({ id: storeProducts.skuCode, label: storeProducts.sponsoredLabel })
    .from(storeProducts).where(and(eq(storeProducts.specGroupId, rows[0]!.specGroupId), eq(storeProducts.isSponsored, true), eq(storeProducts.isActive, true)))
    .orderBy(storeProducts.skuCode).limit(1).catch(() => []) : [];
  return c.json({ featured: featured[0] ?? null, products: products.map((product, index) => ({ ...product, badges: [
    ...(index === 0 ? ["Lowest Price"] : []),
    ...(product === closest ? ["Closest Local Stock"] : []),
    ...(uniqueLongest && product.warranty === longest ? ["Longest Warranty"] : []),
    ...(product.brand === "Waaree" ? ["Waaree Benchmark"] : []),
  ] })) });
});

app.post("/gis-to-cart", async c => {
  const parsed = gisCartSchema.safeParse(await read(c.req));
  if (!parsed.success) return c.json({ error: "Check the planner location and system size." }, 400);
  const items = getCart(parsed.data);
  return c.json({ site: parsed.data, items });
});

function resolveItems(input: Cart): Selection[] | null {
  const products = new Map(catalog.map(product => [product.id, product]));
  if (new Set(input.items.map(item => item.id)).size !== input.items.length) return null;
  const items = input.items.flatMap(item => {
    const product = products.get(item.id);
    return product ? [{ product, quantity: item.quantity }] : [];
  });
  return items.length === input.items.length ? items : null;
}

async function quote(input: Cart, items: Selection[]) {
  const offerLists = await Promise.all(items.map(({ product }) => offersFor(product, input.checkoutMode, input.site)));
  const common = offerLists[0]?.find(offer => !offer.demo && offerLists.every(list => list.some(row => row.dealerId === offer.dealerId))
    && (input.checkoutMode === "direct_buy" || offerLists.every(list => list.some(row => row.dealerId === offer.dealerId && row.verified))));
  const lines = items.map(({ product, quantity }, index) => {
    const offer = common ? offerLists[index]?.find(row => row.dealerId === common.dealerId) : undefined;
    const isKit = ["solar_kit", "hybrid_battery", "bulk"].includes(product.category);
    const install = input.checkoutMode === "subsidized_turnkey" && isKit ? (offer?.install ?? product.install) * product.capacityKw : 0;
    const total = Math.round(quantity * ((offer?.price ?? product.price) + install));
    return { id: product.id, name: product.name, brand: product.brand, quantity, total, commission: settlementSplit(total, offer?.commission ?? 5).commissionInr };
  });
  const gross = lines.reduce((sum, line) => sum + line.total, 0);
  const commission = Math.round(lines.reduce((sum, line) => sum + line.commission, 0));
  const eligible = common?.verified && input.checkoutMode === "subsidized_turnkey" && input.site?.segment === "residential";
  const panelLines = items.map(({ product, quantity }, index) => ({ product, quantity, offers: offerLists[index] ?? [] }))
    .filter(({ product }) => ["module", "solar_kit", "hybrid_battery", "bulk"].includes(product.category));
  const eligibleCapacity = eligible && panelLines.every(({ product, offers }) =>
    product.isDcr && offers.some(offer => offer.dealerId === common?.dealerId && offer.almm))
    ? panelLines.reduce((sum, line) => sum + line.product.capacityKw * line.quantity, 0) : 0;
  const site = input.site;
  const utility = discoms.find(row => row.code === site?.discomCode);
  const planningCapacity = site && utility && input.checkoutMode === "subsidized_turnkey" && site.systemType !== "off_grid"
    && site.isDcr !== false && panelLines.length > 0 && panelLines.every(line => line.product.isDcr)
    && items.some(line => ["solar_kit", "hybrid_battery", "inverter"].includes(line.product.category))
    ? Math.min(site.recommendedKw, panelLines.reduce((sum, line) => sum + line.product.capacityKw * line.quantity, 0)) : 0;
  const societyKw = Math.min(planningCapacity, 500, (site?.households ?? 0) * 3);
  const central = Math.min(gross, Math.round(site?.segment === "rwa" ? societyKw * 18000 : site?.segment === "residential" ? residentialSubsidy(planningCapacity) : 0));
  const local = utility?.state === "Delhi"
    ? site?.segment === "rwa" ? societyKw * 11000 : site?.segment === "residential" && !site.legacyGbi ? Math.min(78000, planningCapacity * 26000) : 0
    : utility && site?.segment === "residential" ? Math.min(utility.stateCap, planningCapacity * utility.statePerKw) : 0;
  const state = site?.confirmStateTopUp ? Math.round(Math.min(local, gross - central)) : 0;
  const subsidy = central + state;
  return { lines, gross, commission, central, state, subsidy, net: gross - subsidy, emi: Math.round(monthlyEmi(gross, .09, 5)),
    partner: common?.partner ?? null, dealerId: common?.dealerId ?? null,
    compatibility: checkCompatibility(input, items, !!common?.verified), subsidyPending: subsidy > 0 && (eligibleCapacity === 0 || state > 0) };
}

function publicQuote(pricing: Awaited<ReturnType<typeof quote>>) {
  const { commission: _commission, dealerId: _dealerId, lines, ...totals } = pricing;
  return { ...totals, lines: lines.map(({ commission: _lineCommission, ...line }) => line) };
}

app.post("/compatibility-check", async c => {
  const parsed = cart.safeParse(await read(c.req));
  if (!parsed.success) return c.json({ error: "Add valid products to your cart." }, 400);
  const items = resolveItems(parsed.data);
  if (!items) return c.json({ error: "The cart contains unknown or duplicate products." }, 400);
  try { const pricing = await quote(parsed.data, items);
    return c.json({ ...publicQuote(pricing), milestones: milestonePlan(parsed.data.checkoutMode, pricing.gross) }); }
  catch { return c.json({ error: "Seller quotes are temporarily unavailable." }, 503); }
});

app.post("/orders", async c => {
  const parsed = order.safeParse(await read(c.req));
  if (!parsed.success) return c.json({ error: "Check customer details and cart items." }, 400);
  const input = parsed.data;
  const items = resolveItems(input);
  if (!items) return c.json({ error: "The cart contains unknown or duplicate products." }, 400);
  try {
    const pricing = await quote(input, items);
    const id = randomUUID();
    const milestones = milestonePlan(input.checkoutMode, pricing.gross);
    const status = process.env.DATABASE_URL ? "pending_confirmation" : "preview";
    if (process.env.DATABASE_URL) {
      await db.transaction(async tx => {
        await tx.insert(storeOrders).values({
          id, checkoutMode: input.checkoutMode, customerName: input.customerName, customerPhone: input.customerPhone,
          consentAt: new Date(), referralCode: input.referralCode,
          assignedDealerId: pricing.dealerId, discomCode: input.site?.discomCode,
          siteLocation: input.site ? `SRID=4326;POINT(${input.site.lng} ${input.site.lat})` : undefined,
          grossTotalInr: pricing.gross, estimatedSubsidyInr: pricing.subsidy, netPayableInr: pricing.net,
          platformCommissionInr: pricing.commission, emiMonthlyInr: pricing.emi, itemsSnapshot: pricing.lines,
        });
        if (input.site) await tx.insert(qualifiedLeads).values({
          kind: "checkout", tier: input.site.segment === "rwa" || input.site.segment === "residential" ? input.site.segment : "ci_high_value",
          context: { ...input.site, orderId: id, monthlyBillInr: input.site.bill ?? 0, estimatedBudgetInr: pricing.gross, referralCode: input.referralCode },
          contact: { name: input.customerName, phone: input.customerPhone },
        });
        await tx.insert(orderMilestones).values(milestones.map(step => ({ ...step, orderId: id })));
      });
    }
    return c.json({ id, status, ...publicQuote(pricing), milestones }, 201);
  } catch {
    return c.json({ error: "The order could not be saved. Please try again." }, 503);
  }
});

export default app;
