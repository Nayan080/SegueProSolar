import { indianMobilePattern } from "@segueprosolar/shared";
import { bodyLimit } from "hono/body-limit";
import { Hono } from "hono";
import { z } from "zod";
import { db } from "./db/client.js";
import { qualifiedLeads } from "./db/schema.js";

const lead = z.object({
  lat: z.number().min(6).max(38), lng: z.number().min(67).max(99),
  usableAreaSqft: z.number().nonnegative().max(1e8).nullable().optional(),
  discomCode: z.string().max(30), monthlyBillInr: z.number().nonnegative().max(1e9),
  recommendedKw: z.number().positive().max(10000), estimatedBudgetInr: z.number().nonnegative().max(1e10),
  segment: z.enum(["residential", "rwa", "commercial", "industrial"]),
  referralCode: z.string().regex(/^SPS-[A-Z0-9]{8,32}$/).optional(),
  name: z.string().trim().min(2).max(100), phone: z.string().trim().regex(indianMobilePattern),
  consent: z.literal(true),
});
const qualified = lead.extend({ action: z.enum(["quote", "site_visit"]) });
const loan = lead.extend({
  lender: z.enum(["SBI Surya Ghar", "Ecofy", "Solfin", "Credit Fair"]),
  tenure: z.union([z.literal(3), z.literal(5), z.literal(7), z.literal(10)]),
});

const app = new Hono();
const contact = lead.pick({ name: true, phone: true, consent: true }).extend({ message: z.string().trim().min(10).max(2000) });
app.post("/contact", bodyLimit({ maxSize: 12000 }), async c => {
  const parsed = contact.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "Enter a valid Indian mobile number, message and consent." }, 400);
  if (!process.env.DATABASE_URL) return c.json({ error: "The enquiry form is temporarily unavailable. Use WhatsApp support if listed." }, 503);
  const { name, phone, message } = parsed.data;
  try {
    const [row] = await db.insert(qualifiedLeads).values({ kind: "contact", tier: "general", context: { message }, contact: { name, phone } })
      .returning({ id: qualifiedLeads.id });
    return c.json({ id: row!.id }, 201);
  } catch { return c.json({ error: "The enquiry could not be saved. Please try again." }, 503); }
});
app.post("/:kind", async c => {
  const kind = c.req.param("kind");
  if (kind !== "qualified" && kind !== "loan-enquiry") return c.notFound();
  const parsed = (kind === "qualified" ? qualified : loan).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "Check your details and confirm consent." }, 400);
  if (!process.env.DATABASE_URL) return c.json({ error: "Enquiries are temporarily offline." }, 503);
  const { name, phone, consent: _consent, ...context } = parsed.data;
  const tier = context.segment === "residential" || context.segment === "rwa" ? context.segment : "ci_high_value";
  try {
    const [row] = await db.insert(qualifiedLeads).values({ kind, tier, context, contact: { name, phone } })
      .returning({ id: qualifiedLeads.id });
    let forwarded = false;
    if (kind === "qualified" && process.env.PARTNER_LEAD_WEBHOOK_URL) {
      try {
        const url = new URL(process.env.PARTNER_LEAD_WEBHOOK_URL);
        if (url.protocol === "https:") forwarded = (await fetch(url, { method: "POST", redirect: "error",
          headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(3000),
          body: JSON.stringify({ id: row!.id, tier, context, name, phone }),
        })).ok;
      } catch { /* The enquiry remains stored for follow-up. */ }
    }
    return c.json({ id: row!.id, forwarded }, 201);
  } catch { return c.json({ error: "Could not save the enquiry." }, 503); }
});
export default app;
