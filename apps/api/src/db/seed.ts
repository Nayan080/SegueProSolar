import { dealerDirectory, discoms, installationSegments, upPolicy, utilityRegions } from "@segueprosolar/shared";
import { sql } from "drizzle-orm";
import { db, pool } from "./client.js";
import { dealers, discomTariffs, utilityRegionsTable, specGroups, storeProducts, sellerOffers } from "./schema.js";
import catalog from "../../../../packages/shared/data/store-catalog.json" with { type: "json" };

try {
  await db.transaction(async (tx) => {
    const sampleSellers = await Promise.all([
      { name: "Delhi catalog sample", lat: 28.61, lng: 77.21, radius: 100 },
      { name: "India shipping sample", lat: 28.47, lng: 77.03, radius: 3500 },
    ].map(async sample => {
      const [seller] = await tx.insert(dealers).values({
        name: sample.name, tier: "manufacturer_network",
        headquartersLocation: sql`ST_SetSRID(ST_MakePoint(${sample.lng}, ${sample.lat}),4326)::geography`,
        serviceRadiusKm: String(sample.radius), maxKw: "1000", isDemo: true,
      }).onConflictDoUpdate({ target: dealers.name, set: { isDemo: true } }).returning({ id: dealers.id });
      return seller!;
    }));
    for (const product of catalog) {
      await tx.insert(specGroups).values({
        id: product.specGroupId, title: product.name, category: product.category, capacityKw: String(product.capacityKw),
        phase: product.phase, systemType: product.systemType, requiresDcr: product.isDcr,
      }).onConflictDoNothing();
      const [row] = await tx.insert(storeProducts).values({
        skuCode: product.id, specGroupId: product.specGroupId, brand: product.brand, name: product.name,
        category: product.category, capacityKw: String(product.capacityKw), phase: product.phase, systemType: product.systemType,
        isWaareeBenchmark: product.brand === "Waaree", isDcr: product.isDcr, mrpInr: product.price, bomItems: product.bom,
        wattageWp: product.category === "module" ? Math.round(product.capacityKw * 1000) : null,
        mpptMinV: product.mppt?.[0], mpptMaxV: product.mppt?.[1], batteryVoltageV: product.battery == null ? null : String(product.battery),
        warrantyProductYrs: product.warranty,
      }).onConflictDoUpdate({ target: storeProducts.skuCode, set: { skuCode: product.id } }).returning({ id: storeProducts.id });
      await tx.insert(sellerOffers).values(sampleSellers.map((seller, index) => ({
        dealerId: seller.id, productId: row!.id, offerPriceInr: product.price + index * 500,
        installationFeePerKwInr: product.install, platformCommissionPct: String(4 + index),
        fulfillmentMode: product.install ? "both" : "direct_ship", deliveryDays: 5 + index * 2,
      }))).onConflictDoNothing();
    }
    for (const region of utilityRegions) {
      await tx.insert(utilityRegionsTable).values({
        ...region, avgTariffLocal: String(region.avgTariffLocal),
        boundaryGeom: sql`ST_SetSRID(ST_GeomFromGeoJSON(${JSON.stringify(region.boundary)}::text), 4326)`,
      }).onConflictDoNothing();
    }
    for (const dealer of dealerDirectory) {
      await tx.insert(dealers).values({
        name: dealer.name, tier: dealer.tier,
        headquartersLocation: sql`ST_SetSRID(ST_MakePoint(${dealer.lng}, ${dealer.lat}),4326)::geography`,
        serviceRadiusKm: String(dealer.serviceRadiusKm), empaneledDiscoms: dealer.listedFor,
        panelBrands: dealer.panelBrands, inverterBrands: dealer.inverterBrands,
        minKw: String(dealer.minKw), maxKw: String(dealer.maxKw),
        pricePerKwResInr: dealer.homeRate, pricePerKwCiInr: dealer.businessRate,
        isDemo: false, sourceUrl: dealer.source, verifiedAt: dealer.currentList ? new Date("2026-12-08T00:00:00Z") : null,
      }).onConflictDoNothing({ target: dealers.name });
    }
    for (const utility of discoms) {
      for (const segment of installationSegments) {
        await tx.insert(discomTariffs).values({
          state: utility.state, discomCode: utility.code, discomName: utility.name, segment,
          avgTariffInr: String(segment === "residential" || segment === "rwa" ? utility.homeRate : utility.businessRate),
          maxNetMeteringKw: String(utility.planningKw), sourceUrl: utility.source,
          stateSubsidyJson: { note: utility.stateNote, perKw: utility.statePerKw, cap: utility.stateCap, source: utility.stateCap ? upPolicy : null },
        }).onConflictDoNothing({ target: [discomTariffs.discomCode, discomTariffs.segment] });
      }
    }
  });
  console.info(`Seed ready: ${dealerDirectory.length} directory entries and ${discoms.length} utilities.`);
} finally { await pool.end(); }
