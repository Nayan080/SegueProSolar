"use client";
import { useState } from "react";
import { money, monthlyEmi } from "@segueprosolar/shared";

type Context = { lat: number; lng: number; discomCode: string; recommendedKw: number; segment: string; bill?: number; usableAreaSqft?: number | null };
const lenders = ["SBI Surya Ghar", "Ecofy", "Solfin", "Credit Fair"];

export function LeadActions({ site, budget, monthlySavings }: { site: Context; budget: number; monthlySavings?: number }) {
  const [action, setAction] = useState<"quote" | "site_visit" | "loan">();
  const [tenure, setTenure] = useState(5);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  if (site.recommendedKw <= 0 || budget <= 0) return null;
  const emi = monthlyEmi(budget, .09, tenure);
  return <section aria-label="Solar enquiries">
    <div className="store-tabs">
      <button className="button button-outline" onClick={() => { setStatus(""); setAction("quote"); }}>Get verified quotes</button>
      <button className="button button-outline" onClick={() => { setStatus(""); setAction("site_visit"); }}>Request site visit</button>
      <button className="button button-outline" onClick={() => { setStatus(""); setAction("loan"); }}>Check solar loan options</button>
    </div>
    {action && <section className="panel enquiry-panel" aria-label="Enquiry details">
      <form onSubmit={async event => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const referralCode = new URL(window.location.href).searchParams.get("ref") ?? sessionStorage.getItem("solar-inbound-ref");
        setBusy(true);
        setStatus("");
        try {
          const response = await fetch("/api/leads/" + (action === "loan" ? "loan-enquiry" : "qualified"), {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ...site, monthlyBillInr: site.bill ?? 0, estimatedBudgetInr: budget,
              ...(referralCode && /^SPS-[A-Z0-9]{8,32}$/.test(referralCode) ? { referralCode } : {}),
              name: form.get("name"), phone: form.get("phone"), consent: form.get("consent") === "on",
              ...(action === "loan" ? { lender: form.get("lender"), tenure } : { action }),
            }),
          });
          const result = await response.json();
          if (!response.ok) throw new Error(result.error);
          setStatus("Enquiry saved. Reference " + result.id);
          setAction(undefined);
        } catch (error) { setStatus(error instanceof Error ? error.message : "Could not save the enquiry."); }
        finally { setBusy(false); }
      }}>
        {action === "loan" && <>
          <label>Lender <select name="lender">{lenders.map(name => <option key={name}>{name}</option>)}</select></label>
          <label>Term <select value={tenure} onChange={e => setTenure(Number(e.target.value))}>{[3, 5, 7, 10].map(years => <option key={years} value={years}>{years} years</option>)}</select></label>
          <p>Illustrative EMI {money(emi)}/month at 9% · Current bill {money(site.bill ?? 0)}/month.</p>
          {monthlySavings !== undefined && <p>Estimated monthly savings after EMI {money(monthlySavings - emi)}.</p>}
          <p>The enquiry requests follow-up. The lender determines approval and actual terms.</p>
        </>}
        <label>Name <input name="name" minLength={2} maxLength={100} autoComplete="name" required/></label>
        <label>Phone <input name="phone" type="tel" minLength={10} maxLength={18} autoComplete="tel" required/></label>
        <label><input type="checkbox" name="consent" required/> I agree to share my contact and site details for this enquiry.</label>
        <button className="button button-dark" disabled={busy}>Send enquiry</button> <button type="button" className="button button-outline" onClick={() => setAction(undefined)}>Cancel</button>
      </form>
    </section>}
    {status && <p role="status">{status}</p>}
  </section>;
}

export function shareReport(summary: string) {
  let code = localStorage.getItem("solar-referral");
  if (!code) {
    code = "SPS-" + crypto.randomUUID().replaceAll("-", "").slice(0, 16).toUpperCase();
    localStorage.setItem("solar-referral", code);
  }
  const referral = new URL("/planner", location.origin);
  referral.searchParams.set("ref", code);
  const whatsapp = new URL("https://wa.me/");
  whatsapp.searchParams.set("text", `${summary}\n${referral}`);
  window.open(whatsapp, "_blank", "noopener,noreferrer");
}
