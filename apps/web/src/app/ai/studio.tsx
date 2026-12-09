"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";
import Link from "next/link";
import { ArrowUpRight, FileSearch, Landmark, MessageCircle, ReceiptText } from "lucide-react";
import { money, number } from "@segueprosolar/shared";

const tabs = [
  { id: "scan-bill", title: "Bill scanner", heading: "Electricity bill scanner", icon: ReceiptText },
  { id: "audit-quote", title: "Quote auditor", heading: "Competitor quote auditor", icon: FileSearch },
  { id: "advisor", title: "Solar advisor", heading: "Solar advisor", icon: MessageCircle },
  { id: "policy-qa", title: "Policy Q&A", heading: "Official policy Q&A", icon: Landmark },
] as const;
type Tab = typeof tabs[number]["id"];
const advisorSamples = ["Rohini me 200 gaz ghar, ₹6,500 bill, power cut hota hai. Hybrid options batao.",
  "3 kW Waaree vs Tata Power Solar in Delhi?", "Delhi RWA 50 kW, 40 households. Subsidy kitni milegi?"];
const policySamples = ["Delhi RWA subsidy rules?", "Do I need DCR panels for PM Surya Ghar?", "How does Delhi ₹3/unit GBI work?", "How do I verify a debarred vendor?"];

type Estimate = { kw: number; central: number; state: number; gross: number; net: number; emi: number; payback: number | null; monthlyBill: number | null; source: string };
type Kit = { id: string; brand: string; name: string; price: number; capacityKw: number; href: string };
type Common = { mode: "local" | "sample" | "groq"; notice?: string };
type Bill = Common & { bill: {
  discomCode: string | null; state: string | null; phase: "single" | "three" | null; sanctionedLoadKw: number | null;
  monthlyBillInr: number | null; monthlyUnitsKwh: number | null; consumerCategory: string | null; confidence: number | null;
}; estimate: Estimate | null; planner: string };
type AuditedQuote = Common & { quote: { vendorName: string | null; capacityKw: number | null; totalPriceInr: number | null;
  panelBrand: string | null; inverterBrand: string | null; includedItems: string[]; missingItems: string[] }; wattPrice: number | null; baseline: number | null; benchmark: string | null; vendor: "listed" | "deactivated" | "unconfirmed"; flags: string[]; kit: Kit | null };
type Advice = Common & { reply: string; site: { name: string; discomCode: string }; model: Estimate | null; kit: Kit | null;
  alternatives?: Kit[]; needsHouseholds: boolean; planner: string; budget: number | null; dealerMatches: { name: string; km: number; net: number; eligible: boolean }[] };
type Policy = Common & { readings: { id: string; title: string; text: string; url: string }[]; version: string; reply?: string };

async function jpeg(file: File) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new Error("Choose a JPG, PNG or WebP image.");
  if (file.size > 15_000_000) throw new Error("Choose an image under 15 MB before compression.");
  const image = await createImageBitmap(file).catch(() => { throw new Error("This image could not be read."); });
  try {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Image compression is unavailable here. Paste text instead.");
    for (const [limit, quality] of [[1280, .84], [1100, .76], [900, .64], [720, .55]]) {
      const scale = Math.min(1, limit / Math.max(image.width, image.height));
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const encoded = canvas.toDataURL("image/jpeg", quality);
      if ((encoded.length - 23) * .75 < 1_200_000 && encoded.startsWith("data:image/jpeg;base64,")) return encoded;
    }
    throw new Error("The compressed image is still too large. Crop it or paste the text.");
  } finally { image.close(); }
}

async function request<T>(tab: Tab, body: object, signal: AbortSignal): Promise<T> {
  const response = await fetch(`/api/ai/${tab}`, { method: "POST", signal,
    headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new Error(result?.error ?? "Solar AI is temporarily unavailable.");
  return result as T;
}

function EstimatePanel({ estimate }: { estimate: Estimate }) {
  const entries = [
    ["Recommended size", `${number(estimate.kw, 1)} kW`], ["Installation estimate", money(estimate.gross)],
    ["Central subsidy estimate", money(estimate.central)], ["State subsidy estimate", money(estimate.state)],
    ["Estimated net cost", money(estimate.net)], ["Estimated monthly EMI", money(estimate.emi)],
    ["Current monthly bill", estimate.monthlyBill === null ? "Not provided" : money(estimate.monthlyBill)],
    ["Estimated payback", estimate.payback === null ? "Not available" : `${number(estimate.payback, 1)} years`],
  ];
  return <><dl className="ai-metrics">{entries.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    <p className="compact muted">{estimate.source}. EMI assumes 9% over five years on the estimated net cost. Subsidies assume eligible equipment and approval. Confirm roof area and utility requirements before purchase.</p></>;
}

function KitCard({ kit }: { kit: Kit }) {
  return <article className="panel ai-kit"><strong>{kit.brand} · {kit.name}</strong>
    <p>{number(kit.capacityKw, 1)} kW · {money(kit.price)} indicative hardware price</p>
    <Link href={kit.href} className="button button-outline">Review kit in Solar Store <ArrowUpRight size={15}/></Link>
  </article>;
}

function DocumentTab({ tab }: { tab: "scan-bill" | "audit-quote" }) {
  const billTab = tab === "scan-bill";
  const [bill, setBill] = useState<Bill>();
  const [quote, setQuote] = useState<AuditedQuote>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File>();
  const [consent, setConsent] = useState(false);
  const [residential, setResidential] = useState(true);
  const [hybrid, setHybrid] = useState(false);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);

  async function run(sample: boolean) {
    controller.current?.abort();
    const active = new AbortController();
    controller.current = active;
    setBusy(true); setError(""); setBill(undefined); setQuote(undefined);
    try {
      const image = !sample && file ? await jpeg(file) : undefined;
      const payload = sample ? { sample } : { text, image, consent, residential, hybrid };
      if (billTab) setBill(await request<Bill>(tab, payload, active.signal));
      else setQuote(await request<AuditedQuote>(tab, payload, active.signal));
    } catch (error) {
      if (!active.signal.aborted) setError(error instanceof Error ? error.message : "Could not read the document.");
    } finally { if (!active.signal.aborted) setBusy(false); }
  }

  return <div className="ai-split">
    <form className="panel ai-form" onSubmit={event => { event.preventDefault(); void run(false); }}>
      <label htmlFor="ai-document">Paste {billTab ? "electricity bill" : "solar quote"} text</label>
      <textarea id="ai-document" rows={7} value={text} maxLength={4000} onChange={event => setText(event.target.value)}
        placeholder={billTab ? "BRPL · Monthly bill ₹2,400 · Sanctioned load 5 kW" : "Vendor: Installer name · 3 kW · Total ₹1,80,000 · DCR panels"}/>
      <label htmlFor="ai-file">Or upload a JPG, PNG or WebP</label>
      <input id="ai-file" type="file" accept="image/jpeg,image/png,image/webp" onChange={event => { setFile(event.target.files?.[0]); setConsent(false); }}/>
      <p className="compact muted">Remove names, account numbers, phone numbers and exact addresses. Submitted text and images can be sent to Groq when live inference is enabled.</p>
      {file && <label className="check"><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)}/> I agree to send this image for extraction.</label>}
      {!billTab && <div className="ai-actions">
        <label className="check"><input type="checkbox" checked={residential} onChange={event => setResidential(event.target.checked)}/> Residential quote</label>
        <label className="check"><input type="checkbox" checked={hybrid} onChange={event => setHybrid(event.target.checked)}/> Includes battery</label>
      </div>}
      <div className="ai-actions">
        <button className="button button-dark" disabled={busy || (!text.trim() && !file) || (!!file && !consent)}>{busy ? "Reading…" : billTab ? "Scan bill" : "Audit quote"}</button>
        <button type="button" className="button button-outline" disabled={busy} onClick={() => void run(true)}>{billTab ? "Try Sample Delhi BRPL Bill" : "Try Sample WhatsApp Quote"}</button>
      </div>
      {error && <p role="alert" className="location-alert">{error}</p>}
    </form>
    <section className="panel ai-results" aria-live="polite" aria-busy={busy}>
      <h3>{billTab ? "Bill and system estimate" : "Quote findings"}</h3>
      {!bill && !quote && <p>{busy ? "Reading the submitted details…" : "Submit a document or try the sample to see the result here."}</p>}
      {bill && <>
        <p>{bill.mode === "sample" ? "Sample bill · " : ""}{[bill.bill.discomCode, bill.bill.state].filter(Boolean).join(" · ") || "Utility not identified"}</p>
        <p className="compact muted">{bill.bill.monthlyUnitsKwh === null ? "Units unknown" : `${number(bill.bill.monthlyUnitsKwh)} kWh`}
          {" · "}{bill.bill.sanctionedLoadKw === null ? "Load unknown" : `${number(bill.bill.sanctionedLoadKw, 1)} kW sanctioned`}
          {" · "}{bill.bill.phase ? `${bill.bill.phase} phase` : "Phase unknown"}{bill.bill.consumerCategory && ` · ${bill.bill.consumerCategory}`}
          {bill.bill.confidence !== null && ` · Model confidence ${number(bill.bill.confidence * 100)}%`}</p>
        {bill.estimate ? <EstimatePanel estimate={bill.estimate}/> : <p>Monthly bill amount was unclear. Check the document or enter the bill directly in the planner.</p>}
        {bill.notice && <p className="compact muted">{bill.notice}</p>}
        <Link href={bill.planner} className="button button-dark">Open Pre-Filled in GIS Planner <ArrowUpRight size={15}/></Link>
      </>}
      {quote && <>
        <p><strong>{quote.quote.vendorName ?? "Vendor not identified"}</strong> · {quote.quote.totalPriceInr === null ? "Price not identified" : money(quote.quote.totalPriceInr)}</p>
        <p>{quote.quote.capacityKw === null ? "Size unknown" : `${number(quote.quote.capacityKw, 1)} kW`} · Panels {quote.quote.panelBrand ?? "not identified"} · Inverter {quote.quote.inverterBrand ?? "not identified"}</p>
        {quote.wattPrice !== null && <p><strong>{quote.benchmark ?? "No comparable benchmark"} · ₹{number(quote.wattPrice, 1)}/Wp</strong>
          {quote.baseline !== null && ` · Planner reference ₹${number(quote.baseline, 1)}/Wp`}</p>}
        <p className="compact muted">The reference is an indicative installation estimate. Compare gross prices with the same equipment, battery, GST and installation scope.</p>
        <p>Vendor status: {quote.vendor === "deactivated" ? "Deactivated registry match" : quote.vendor === "listed" ? "Published listing match" : "Unconfirmed"}
          {" · "}<Link className="text-link" href="/dealers">Check vendor records</Link></p>
        {quote.quote.includedItems.length > 0 && <p>Items mentioned: {quote.quote.includedItems.join(", ")}</p>}
        {quote.quote.missingItems.length > 0 && <p>Items excluded: {quote.quote.missingItems.join(", ")}</p>}
        {quote.flags.length > 0 && <ul className="ai-list">{quote.flags.map(flag => <li key={flag}>{flag}</li>)}</ul>}
        {quote.kit && <><p className="compact muted">Closest catalog kit by size. Verify suitability for the site before ordering.</p>
          <Link href={quote.kit.href} className="button button-dark">Build Better Equivalent Cart in Store <ArrowUpRight size={15}/></Link></>}
        {quote.notice && <p className="compact muted">{quote.notice}</p>}
      </>}
    </section>
  </div>;
}

function QuestionTab({ tab }: { tab: "advisor" | "policy-qa" }) {
  const advisorTab = tab === "advisor";
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [chat, setChat] = useState<{ question: string; answer: Advice }[]>([]);
  const [policy, setPolicy] = useState<Policy>();
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);

  async function ask(value: string, sample = false) {
    controller.current?.abort();
    const active = new AbortController();
    controller.current = active;
    setBusy(true); setError("");
    try {
      if (advisorTab) {
        const previous = sample ? undefined : chat.at(-1)?.question;
        const answer = await request<Advice>(tab, { question: value, previous }, active.signal);
        setChat(current => [...current.slice(-5), { question: value, answer }]);
      } else setPolicy(await request<Policy>(tab, { question: value }, active.signal));
      setQuestion("");
    } catch (error) {
      if (!active.signal.aborted) setError(error instanceof Error ? error.message : "Could not answer the question.");
    } finally { if (!active.signal.aborted) setBusy(false); }
  }

  function submit(event: FormEvent) { event.preventDefault(); void ask(question.trim()); }
  return <div className="ai-question">
    <form className="panel ai-form" onSubmit={submit}>
      <label htmlFor="ai-question">{advisorTab ? "Ask in English, Hindi or Hinglish" : "Ask about Delhi or India solar policy"}</label>
      <textarea id="ai-question" rows={3} value={question} onChange={event => setQuestion(event.target.value)} maxLength={1200}/>
      <div className="ai-actions">
        <button className="button button-dark" disabled={busy || question.trim().length < 5}>{busy ? "Checking…" : "Ask Solar AI"}</button>
        {(advisorTab ? advisorSamples : policySamples).map(sample => <button key={sample} type="button"
          className="button button-outline ai-chip" disabled={busy} onClick={() => void ask(sample, true)}>{sample}</button>)}
      </div>
      {error && <p role="alert" className="location-alert">{error}</p>}
    </form>
    <section className="ai-answers" aria-live="polite" aria-busy={busy} aria-label={advisorTab ? "Conversation" : "Policy sources"}>
      {chat.map(({ question, answer }, index) => <article className="panel ai-results" key={`${index}-${question}`}>
        <p className="ai-user-message">{question}</p><p>{answer.reply}</p>
        {answer.model && <><h3>{answer.site.name}{answer.site.discomCode && ` · ${answer.site.discomCode}`}</h3>
          <EstimatePanel estimate={answer.model}/></>}
        {answer.needsHouseholds && <p>Enter the number of eligible dwellings in the planner to calculate RWA assistance.</p>}
        {answer.budget !== null && <p>Stated budget {money(answer.budget)}</p>}
        {answer.kit && <>
          {answer.model && Math.abs(answer.model.kw - answer.kit.capacityKw) > .3 && <p className="compact muted">Closest catalog size. Check capacity and storage needs with the installer.</p>}
          <KitCard kit={answer.kit}/>
        </>}
        {answer.alternatives?.map(product => <KitCard key={product.id} kit={product}/>)}
        {answer.dealerMatches.length > 0 && <><h3>Nearby directory matches</h3><ul className="ai-list">{answer.dealerMatches.map(row =>
          <li key={row.name}>{row.name} · {number(row.km, 1)} km · {money(row.net)} estimated</li>)}</ul></>}
        {answer.notice && <p className="compact muted">{answer.notice}</p>}
        <Link href={answer.planner} className="button button-dark">Inspect on GIS Map <ArrowUpRight size={15}/></Link>
      </article>)}
      {policy && <article className="panel ai-results"><h3>Policy findings</h3>
        {policy.reply && <p>{policy.reply}</p>}
        {policy.readings.map(source => <section className="ai-policy-source" key={source.id}>
          <h4>{source.title}</h4><p>{source.text}</p>
          <a className="source-chip" href={source.url} target="_blank" rel="noreferrer">{new URL(source.url).hostname} <ArrowUpRight size={13}/></a>
        </section>)}
        <p className="compact muted">Source library version {policy.version}</p>
      </article>}
    </section>
  </div>;
}

export default function Studio() {
  const [active, setActive] = useState(0);
  const [status, setStatus] = useState<{ demo: boolean; notice: string | null }>();
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/ai/status", { signal: controller.signal }).then(async response => {
      if (response.ok) setStatus(await response.json());
    }).catch(() => {});
    return () => controller.abort();
  }, []);
  function moveTab(event: KeyboardEvent<HTMLButtonElement>) {
    const next = event.key === "ArrowRight" ? (active + 1) % tabs.length
      : event.key === "ArrowLeft" ? (active + tabs.length - 1) % tabs.length
      : event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : -1;
    if (next < 0) return;
    event.preventDefault(); setActive(next); buttons.current[next]?.focus();
  }
  const selected = tabs[active]!;
  return <>
    {status?.demo && <p className="source-chip">{status.notice}</p>}
    <div className="ai-tabs" role="tablist" aria-label="Solar AI tools">
      {tabs.map(({ id, title, icon: Icon }, index) => <button key={id} ref={node => { buttons.current[index] = node; }}
        role="tab" type="button" aria-selected={active === index} tabIndex={active === index ? 0 : -1}
        id={`tab-${id}`} aria-controls={`panel-${id}`} onClick={() => setActive(index)} onKeyDown={moveTab}><Icon aria-hidden="true" size={19}/>{title}</button>)}
    </div>
    <section className="ai-panel" role="tabpanel" id={`panel-${selected.id}`} aria-labelledby={`tab-${selected.id}`} tabIndex={0}>
      <h2>{selected.heading}</h2>
      {selected.id === "scan-bill" || selected.id === "audit-quote"
        ? <DocumentTab key={selected.id} tab={selected.id}/>
        : <QuestionTab key={selected.id} tab={selected.id}/>}
    </section>
  </>;
}
