import { dealerDirectory, discoms, installationSegments, upPolicy, utilityRegions } from "@segueprosolar/shared";
import { sql } from "drizzle-orm";
import { db, pool } from "./client.js";
import { dealers, discomTariffs, utilityRegionsTable } from "./schema.js";

try {
  await db.transaction(async (tx) => {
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
  console.log(`Seed ready: ${dealerDirectory.length} directory entries and ${discoms.length} utilities.`);
} finally { await pool.end(); }
