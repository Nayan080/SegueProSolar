import { sql } from "drizzle-orm";
import { db } from "./db/client.js";
import { dealerDirectory } from "@segueprosolar/shared";
import { invalidPinQuery } from "@segueprosolar/shared";
import { Hono } from "hono";
import { z } from "zod";
import { assessGeometry, assessmentModes, dealerSorts, dealerTiers, discoms, estimate, fallbackSolar, installationSegments, panelTypes, systemTypes } from "@segueprosolar/shared";
import { geocode, getSolar, reverseGeocode } from "./providers.js";
import { findDealers } from "./db/directory.js";
import { createProposal } from "./proposal.js";
import { buildingFootprint, detectUtility } from "./gis.js";
import store from "./store.js";
import leads from "./leads.js";
import ai from "./ai/routes.js";

const app = new Hono();
app.route("/api/store", store);
app.route("/api/leads", leads);
app.route("/api/ai", ai);
app.get("/health", (c) => c.json({ status: "ok", service: "segueprosolar-api" }));
app.get("/api", (c) => c.json({ status: "ok", service: "segueprosolar-api" }));
app.get("/api/health", (c) => {
  c.header("Cache-Control", "no-store");
  return c.json({ status: "ok" as const, timestamp: new Date().toISOString(), region: "delhi-first" as const });
});
app.get("/api/discoms", (c) => c.json(discoms));

const point = z.object({ lat: z.number().min(6).max(38), lng: z.number().min(67).max(99) });
const site = point.extend({ name: z.string().min(1).max(300), city: z.string().min(1).max(120), discomCode: z.string().max(30) });
const ring = z.array(point).max(200);
const geometry = z.object({ polygon: ring, obstacles: z.array(ring).max(30) });
const amount = z.number().min(0).max(1e10);
const input = z.object({
  segment: z.enum(installationSegments), mode: z.enum(assessmentModes), system: z.enum(systemTypes), panel: z.enum(panelTypes),
  mounting: z.enum(["flush", "elevated"]), bill: amount, tariff: z.number().positive().max(100), areaSqm: amount.nullable(),
  sanctionedKw: amount.nullable(), gridCapKw: amount.nullable(), requestedKw: amount.nullable(),
  households: z.number().int().min(1).max(100000), dcr: z.boolean(), confirmStateTopUp: z.boolean(), statePerKw: amount, stateCap: amount,
  delhi: z.boolean().optional(), legacyGbi: z.boolean().optional(), localRwaRate: amount.optional(),
  incomeTaxRate: z.number().min(0).max(1), gstRate: z.number().min(0).max(1), claimItc: z.boolean(), halfYear: z.boolean(),
});
const dealerQuery = z.object({
  point, kw: amount, segment: z.enum(installationSegments), discomCode: z.string().max(30),
  radius: z.number().positive().max(5000).nullable(), central: amount, state: amount, eligibleOnly: z.boolean(),
  tier: z.enum(dealerTiers).optional(), sort: z.enum(dealerSorts),
});
const resource = z.object({
  source: z.enum(["PVGIS", "Regional planning estimate", "Planning assumption"]),
  monthly: z.array(z.object({ month: z.string().max(10), kwhPerKw: amount, irradiation: amount.nullable() })).length(12),
});
const proposal = z.object({ site, input, solar: resource.optional(), polygon: ring });

app.get("/api/geocode", (c) => c.redirect(`/api/gis/geocode?q=${encodeURIComponent(c.req.query("q") ?? "")}`, 307));
app.get("/api/gis/geocode", async (c) => {
  const query = z.string().trim().min(2).max(180).safeParse(c.req.query("q"));
  if (!query.success) return c.json({ error: "Enter an Indian address, city or PIN." }, 400);
  if (invalidPinQuery(query.data)) return c.json({ error: "Enter a six-digit Indian PIN code beginning with 1–9." }, 400);
  try { return c.json(await geocode(query.data)); }
  catch { return c.json({ error: "Address search is temporarily unavailable. Try a major city or use the map pin." }, 503); }
});
const coordinate = z.string().trim().min(1).transform(Number);
const queryPoint = z.object({ lat: coordinate, lng: coordinate }).pipe(point);
app.get("/api/reverse-geocode", (c) => c.redirect(`/api/gis/reverse-geocode?${new URLSearchParams(c.req.query())}`, 307));
app.get("/api/gis/reverse-geocode", async (c) => {
  const parsed = queryPoint.safeParse(c.req.query());
  if (!parsed.success) return c.json({ error: "Enter valid coordinates inside India." }, 400);
  c.header("Cache-Control", "private, no-store");
  try {
    const found = await reverseGeocode(parsed.data);
    return found ? c.json(found) : c.json({ error: "No Indian address found for this pin." }, 404);
  } catch { return c.json({ error: "The address could not be looked up. Your map pin can still be used." }, 503); }
});
app.get("/api/gis/building-footprint", async (c) => {
  const parsed = queryPoint.safeParse(c.req.query());
  if (!parsed.success) return c.json({ error: "Enter valid site coordinates." }, 400);
  return c.json(await buildingFootprint(parsed.data));
});
app.get("/api/gis/detect-utility", async (c) => {
  const parsed = z.object({ lat: coordinate, lng: coordinate }).pipe(
    z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }),
  ).safeParse(c.req.query());
  if (!parsed.success) return c.json({ error: "Enter valid site coordinates." }, 400);
  return c.json({ utility: await detectUtility(parsed.data) });
});
app.get("/api/gis/irradiance", async (c) => {
  const parsed = queryPoint.safeParse(c.req.query());
  const kw = z.coerce.number().min(0).max(100000).safeParse(c.req.query("kw") ?? "1");
  if (!parsed.success || !kw.success) return c.json({ error: "Enter valid coordinates and system capacity." }, 400);
  const resource = await getSolar(parsed.data, c.req.query("mode") === "open_land" ? "open_land" : "rooftop");
  return c.json({ ...resource, kw: kw.data, monthly: resource.monthly.map((month) => ({ ...month, kwh: month.kwhPerKw * kw.data })) });
});
app.post("/api/solar", async (c) => {
  const parsed = z.object({ point, mode: z.enum(assessmentModes) }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "Invalid solar request." }, 400);
  return c.json(await getSolar(parsed.data.point, parsed.data.mode));
});
app.post("/api/geometry", async (c) => {
  const parsed = geometry.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "Invalid site geometry." }, 400);
  const { polygon, obstacles } = parsed.data;
  try { return c.json(assessGeometry(polygon, obstacles)); }
  catch { return c.json({ error: "Redraw the site as a closed boundary." }, 422); }
});
app.post("/api/dealers", async (c) => {
  const parsed = dealerQuery.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "Invalid dealer filters." }, 400);
  return c.json(await findDealers(parsed.data));
});
app.post("/api/proposal", async (c) => {
  const parsed = proposal.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "Invalid proposal inputs." }, 400);
  const { site, input, polygon } = parsed.data;
  const solar = parsed.data.solar ?? fallbackSolar();
  const model = estimate(input, solar);
  if (!model.kw) return c.json({ error: "The site must have capacity for a system." }, 422);
  const directory = await findDealers({
    point: site, kw: model.kw, segment: input.segment, discomCode: site.discomCode,
    radius: null, central: model.central, state: model.state, eligibleOnly: false, sort: "distance",
  });
  const source = solar.source;
  return c.body(createProposal(site, input.areaSqm, polygon, model, directory.dealers, source), 200, {
    "Content-Type": "application/pdf", "Content-Disposition": 'attachment; filename="segueprosolar-proposal.pdf"',
    "Cache-Control": "no-store",
  });
});

app.get("/api/vendors", async c => {
  const query = z.string().trim().min(3).max(100).safeParse(c.req.query("q"));
  if (!query.success) return c.json({ error: "Enter at least three characters." }, 400);
  const name = query.data.toLowerCase();
  if (process.env.DATABASE_URL) {
    try {
      const result = await db.execute(sql`
        SELECT name, CASE WHEN verified_at IS NULL THEN 'Directory listing' ELSE 'Registered listing' END AS status, source_url AS source
        FROM dealers WHERE NOT is_demo AND strpos(lower(name), ${name}) > 0
        UNION ALL
        SELECT name, 'Deactivated listing', source_url FROM deactivated_vendors WHERE strpos(lower(name), ${name}) > 0
        LIMIT 20
      `);
      return c.json({ vendors: result.rows });
    } catch { return c.json({ error: "Vendor database temporarily unavailable." }, 503); }
  }
  return c.json({ vendors: dealerDirectory.filter(row => row.name.toLowerCase().includes(name)).slice(0, 20)
    .map(row => ({ name: row.name, status: "Directory listing", source: row.source })) });
});

app.get("/api/sponsored/dealer", async c => {
  if (!process.env.DATABASE_URL) return c.json({ featured: null });
  const result = await db.execute(sql`SELECT id, name, sponsored_label AS label, source_url AS source
    FROM dealers WHERE NOT is_demo AND is_sponsored ORDER BY name LIMIT 1`).catch(() => null);
  return c.json({ featured: result?.rows[0] ?? null });
});

app.post("/api/analytics/sponsored-event", async c => {
  const parsed = z.object({ id: z.string().min(1).max(100), surface: z.enum(["dealers", "store"]),
    event: z.enum(["impression", "click"]) }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "Invalid sponsored event." }, 400);
  console.info(JSON.stringify({ type: "sponsored_event", ...parsed.data }));
  return c.body(null, 204);
});

export default app;
