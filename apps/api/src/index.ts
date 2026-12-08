import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { z } from "zod";
import { assessGeometry, assessmentModes, dealerSorts, dealerTiers, discoms, estimate, fallbackSolar, installationSegments, panelTypes, systemTypes } from "@segueprosolar/shared";
import { geocode, getSolar, reverseGeocode } from "./providers.js";
import { findDealers } from "./db/directory.js";
import { createProposal } from "./proposal.js";

const app = new Hono();
app.get("/health", (c) => c.json({ status: "ok", service: "segueprosolar-api" }));
app.get("/api/health", (c) => c.json({ status: "ok" }));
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
  incomeTaxRate: z.number().min(0).max(1), gstRate: z.number().min(0).max(1), claimItc: z.boolean(), halfYear: z.boolean(),
});
const dealerQuery = z.object({
  point, kw: amount, segment: z.enum(installationSegments), discomCode: z.string().max(30),
  radius: z.number().positive().max(5000).nullable(), central: amount, state: amount, eligibleOnly: z.boolean(),
  tier: z.enum(dealerTiers).optional(), sort: z.enum(dealerSorts),
});
const roof = z.object({
  quality: z.string().max(20), date: z.string().max(30).nullable(), maxPanels: amount,
  usableSqm: amount.nullable(), panelWatts: z.number().positive().max(2000),
  segments: z.array(z.object({ tilt: amount, azimuth: amount, areaSqm: amount, sunshineHours: amount.nullable() })).max(250),
  configs: z.array(z.object({ count: z.number().positive().max(100000), annualKwh: amount })).max(5000),
});
const resource = z.object({
  source: z.enum(["PVGIS", "Planning assumption"]),
  monthly: z.array(z.object({ month: z.string().max(10), kwhPerKw: amount, irradiation: amount.nullable() })).length(12),
  roof: roof.nullable(), roofStatus: z.string().max(250),
});
const proposal = z.object({ site, input, solar: resource.optional(), polygon: ring });

app.get("/api/geocode", async (c) => {
  const query = z.string().trim().min(2).max(180).safeParse(c.req.query("q"));
  if (!query.success) return c.json({ error: "Enter an Indian address, city or PIN." }, 400);
  try { return c.json(await geocode(query.data)); }
  catch { return c.json({ error: "Address search is temporarily unavailable. Try a major city or use the map pin." }, 503); }
});
app.get("/api/reverse-geocode", async (c) => {
  const coordinate = z.string().trim().min(1).transform(Number);
  const parsed = z.object({ lat: coordinate, lng: coordinate }).pipe(point).safeParse(c.req.query());
  if (!parsed.success) return c.json({ error: "Enter valid coordinates inside India." }, 400);
  c.header("Cache-Control", "private, no-store");
  try {
    const found = await reverseGeocode(parsed.data);
    return found ? c.json(found) : c.json({ error: "No Indian address found for this pin." }, 404);
  } catch { return c.json({ error: "The address could not be looked up. Your map pin can still be used." }, 503); }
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
  const source = solar.roof ? `${solar.source}. Includes solar data from Google.` : solar.source;
  return c.body(createProposal(site, input.areaSqm, polygon, model, directory.dealers, source), 200, {
    "Content-Type": "application/pdf", "Content-Disposition": 'attachment; filename="segueprosolar-proposal.pdf"',
    "Cache-Control": "no-store",
  });
});

const port = Number(process.env.API_PORT ?? 4000);
serve({ fetch: app.fetch, port, hostname: process.env.API_HOST ?? "127.0.0.1" }, (info) => {
  console.log(`API listening on http://localhost:${info.port}`);
});
