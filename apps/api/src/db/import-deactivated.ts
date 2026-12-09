import { readFile } from "node:fs/promises";
import { z } from "zod";
import { db, pool } from "./client.js";
import { deactivatedVendors } from "./schema.js";

const vendorRows = z.array(z.object({
  name: z.string().trim().min(2).max(300),
  sourceUrl: z.url().refine(value => {
    const url = new URL(value);
    return url.protocol === "https:" && (url.hostname === "pmsuryaghar.gov.in" || url.hostname.endsWith(".pmsuryaghar.gov.in"));
  }),
})).min(1);
try {
  if (!process.env.DATABASE_URL || !process.argv[2]) throw new Error("Provide DATABASE_URL and a vendor data file.");
  const rows = vendorRows.parse(JSON.parse(await readFile(process.argv[2], "utf8")));
  const unique = [...new Map(rows.map(row => [row.name, row])).values()];
  await db.transaction(async tx => {
    for (const row of unique) await tx.insert(deactivatedVendors).values(row).onConflictDoUpdate({
      target: deactivatedVendors.name, set: { sourceUrl: row.sourceUrl, updatedAt: new Date() },
    });
  });
  console.info(`Imported ${unique.length} deactivated vendors.`);
} finally { await pool.end(); }
