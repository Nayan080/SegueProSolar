"use client";

import { LeadActions, shareReport } from "../lead-actions";
import { Featured, trackFeatured } from "../featured";
import { MobileField } from "../mobile-field";
import { ProductArt } from "./product-art";
import { findProduct } from "./catalog";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { money, monthlyEmi } from "@segueprosolar/shared";

const categories = [
  ["solar_kit", "Solar Kits"], ["hybrid_battery", "Hybrid + Battery"], ["module", "Modules"],
  ["inverter", "Inverters"], ["accessory", "Accessories"], ["bulk", "C&I Bulk Buy"],
];
type Product = {
  id: string; brand: string; name: string; category: string; isDcr: boolean; price: number; warranty: number;
  capacityKw: number; install: number;
  bom: string[]; badges?: string[]; offer?: { partner: string; km: number | null; days: number; price: number; install: number; demo: boolean; almm: boolean } | null;
};
type Item = { id: string; quantity: number };
type Site = { segment: string; lat: number; lng: number; recommendedKw: number; discomCode: string; bill?: number };
type Quote = {
  gross: number; net: number; subsidy: number; central: number; state: number; subsidyPending: boolean; milestones: { label: string; percentage: number; amountInr: number; status: string }[]; emi: number; partner: string | null;
  compatibility: { passes: boolean; warnings: string[] };
};
type Confirmation = Quote & { id: string; status: string; milestones: { label: string; percentage: number; amountInr: number; status: string }[] };

async function request<T>(path: string, body?: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch("/api/store" + path, body ? {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal,
  } : { signal });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? "Store temporarily unavailable.");
  return result;
}

export default function Store() {
  const [category, setCategory] = useState(categories[0]![0]);
  const [site, setSite] = useState<Site>();
  const [products, setProducts] = useState<Product[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [checkoutMode, setMode] = useState("direct_buy");
  const comparisonDialog = useRef<HTMLDialogElement>(null);
  const [comparison, setComparison] = useState<{ source: string; products: Product[]; featured?: { id: string } | null }>();
  const [quote, setQuote] = useState<Quote>();
  const [confirmation, setConfirmation] = useState<Confirmation>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const params = new URL(window.location.href).searchParams;
    const product = findProduct(params.get("product") ?? "");
    if (product) setCategory(product.category);
    if (product && params.get("from") === "ai") {
      setItems([{ id: product.id, quantity: 1 }]);
      return;
    }
    try {
      const saved = sessionStorage.getItem("solar-store-cart");
      if (saved) {
        const cart = JSON.parse(saved) as { site: Site; items: Item[] };
        setSite(cart.site);
        setItems(cart.items);
        setMode("subsidized_turnkey");
      }
    } catch { setError("Could not load the planner cart."); }
  }, []);

  const params = new URLSearchParams({ checkout_mode: checkoutMode });
  if (site) {
    params.set("lat", String(site.lat));
    params.set("lng", String(site.lng));
    params.set("discomCode", site.discomCode);
  }
  const query = params.toString();

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    request<{ products: Product[] }>("/products?" + query, undefined, controller.signal)
      .then(data => { setProducts(data.products); setLoading(false); })
      .catch(e => { if (!controller.signal.aborted) { setError(e.message); setLoading(false); } });
    return () => controller.abort();
  }, [query]);

  useEffect(() => {
    setQuote(undefined);
    if (!items.length) return;
    const controller = new AbortController();
    request<Quote>("/compatibility-check", { items, site, checkoutMode }, controller.signal)
      .then(setQuote).catch(e => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [items, site, checkoutMode]);

  useEffect(() => {
    const dialog = comparisonDialog.current;
    if (comparison && dialog && !dialog.open) dialog.showModal();
    if (!comparison && dialog?.open) dialog.close();
  }, [comparison]);

  function add(id: string) {
    setItems(previous => previous.some(item => item.id === id) ? previous : [...previous, { id, quantity: 1 }]);
  }

  async function compare(product: Product) {
    setError("");
    try {
      const data = await request<{ products: Product[]; featured?: { id: string } | null }>("/products/" + product.id + "/alternatives?" + query);
      setComparison({ source: product.id, products: data.products, featured: data.featured });
    } catch (e) { setError((e as Error).message); }
  }

  async function checkout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    setBusy(true);
    const details = new FormData(event.currentTarget);
    try {
      setConfirmation(await request<Confirmation>("/orders", { items, site, checkoutMode,
        referralCode: sessionStorage.getItem("solar-inbound-ref") ?? undefined,
        consent: details.get("consent") === "on", customerName: details.get("name"), customerPhone: details.get("phone") }));
      sessionStorage.removeItem("solar-store-cart");
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  function download(result: Confirmation) {
    const summary = [
      `SegueProSolar order ${result.id}`, `Status: ${result.status}`, `Partner: ${result.partner ?? "Pending assignment"}`,
      `Total: ${money(result.gross)}`, ...result.milestones.map(step => `${step.label}: ${money(step.amountInr)} (${step.status})`),
    ].join("\n");
    const url = URL.createObjectURL(new Blob([summary], { type: "text/plain" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "solar-order-" + result.id + ".txt";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return <main className="wrap workspace">
    <div className="workspace-heading"><div><h1>Solar store</h1>
      <p>{site ? `Shopping for your ${site.recommendedKw} kW planner estimate` : "Compare solar kits and components by specification."}</p>
    </div><Link href="/planner" className="button button-outline">Open solar planner</Link></div>
    <p>Catalog prices are estimates. Partner availability, ALMM model status, and installation details require confirmation.</p>
    <div className="store-tabs" aria-label="Product categories">{categories.map(([id, label]) =>
      <button key={id} className="button button-outline" aria-pressed={category === id} onClick={() => setCategory(id)}>{label}</button>)}</div>
    {error && <p role="alert">{error}</p>}
    {loading && <p role="status">Loading catalog…</p>}
    <div className="store-layout">
      <section className="store-products" aria-label="Products">{products.filter(product => product.category === category).map(product =>
        <article className="panel" key={product.id}>
          <ProductArt category={product.category}/>
          <strong>{product.brand}</strong><h2><Link href={`/store/${product.id}`}>{product.name}</Link></h2>
          <p>{money(product.offer?.price ?? product.price)} hardware estimate</p>
          <p>{money(monthlyEmi((product.offer?.price ?? product.price) + (checkoutMode === "subsidized_turnkey" ? (product.offer?.install ?? product.install) * product.capacityKw : 0), .09, 5))}/month estimated before subsidy</p>
          <p>{product.isDcr ? "DCR specification" : "Non-DCR or not applicable"} · {product.offer?.almm ? "ALMM listed" : "ALMM unverified"}</p>
          <p>{product.offer ? `${product.offer.partner}${product.offer.demo ? " (illustrative pricing)" : ""}${product.offer.km == null ? "" : ` · ${product.offer.km.toFixed(1)} km`} · ${product.offer.days} days estimated` : "Partner and delivery pending confirmation"}</p>
          <details><summary>Bill of materials</summary><ul>{product.bom.map(line => <li key={line}>{line}</li>)}</ul></details>
          <div className="store-tabs"><button className="button button-dark" onClick={() => add(product.id)}>{category === "bulk" ? "Add to quote request" : "Add to cart"}</button>
          <button className="button button-outline" onClick={() => compare(product)}>Swap & save · Compare brands</button></div>
        </article>)}</section>
      <aside className="panel store-cart" aria-label="Cart">
        <h2>Cart and checkout</h2>
        {confirmation ? <section aria-live="polite">
          <h3>{confirmation.status === "preview" ? "Order preview" : "Order request received"}</h3>
          <p>{confirmation.partner ?? "Partner assignment pending"}</p><p>Reference {confirmation.id}</p>
          <ol>{confirmation.milestones.map(step => <li key={step.label}>{step.label} · {step.percentage}% · {money(step.amountInr)} · {step.status}</li>)}</ol>
          <button className="button button-dark" onClick={() => download(confirmation)}>Download order summary</button>
          <button className="button button-outline" onClick={() => { setConfirmation(undefined); setItems([]); }}>Start new cart</button>
        </section> : <>
          <label>Checkout mode<select value={checkoutMode} onChange={e => setMode(e.target.value)}>
            <option value="subsidized_turnkey">Subsidized turnkey</option><option value="direct_buy">Direct hardware buy</option>
          </select></label>
          {items.length === 0 && <p>Add a product or bring a cart from the planner.</p>}
          {items.map(item => <div className="store-line" key={item.id}>
            <span>{products.find(product => product.id === item.id)?.name ?? item.id}</span>
            <label>Qty <input type="number" min={1} max={100} value={item.quantity} onChange={e => {
              const quantity = e.target.valueAsNumber;
              if (Number.isInteger(quantity) && quantity >= 1 && quantity <= 100) setItems(all => all.map(row => row.id === item.id ? { ...row, quantity } : row));
            }}/></label>
            <button className="button button-outline" onClick={() => setItems(all => all.filter(row => row.id !== item.id))}>Remove</button>
          </div>)}
          {quote && <div aria-live="polite">
            <p className={quote.compatibility.passes ? "store-pass" : "store-warning"}>{quote.compatibility.passes ? "No compatibility warnings from the available specs." : "Review before ordering"}</p>
            <ul>{quote.compatibility.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>
            {checkoutMode === "direct_buy" && items.some(item => products.some(product => product.id === item.id && product.isDcr && product.install > 0)) &&
              <button className="button button-outline" onClick={() => setMode("subsidized_turnkey")}>Switch to subsidized turnkey</button>}
            <p>Gross {money(quote.gross)} · Central subsidy {money(quote.central)} · State capital incentive {money(quote.state)} · Estimated net {money(quote.net)}</p>
            {quote.subsidyPending && <p>Subsidy estimate is conditional on application approval, equipment verification and installer eligibility. Milestones use the gross price.</p>}
            <p>Estimated EMI {money(quote.emi)}/month at 9% over 5 years{site?.bill ? ` · Current electricity bill ${money(site.bill)}/month` : ""}</p>
            {checkoutMode === "subsidized_turnkey" && <div className="table-scroll" tabIndex={0} role="region" aria-label="Milestone payments"><table><caption>Proposed milestone payments</caption><tbody>{quote.milestones.map(step => <tr key={step.label}><th scope="row">{step.label}</th><td>{step.percentage}%</td><td>{money(step.amountInr)}</td></tr>)}</tbody></table></div>}
            <button className="button button-outline" onClick={() => shareReport(`SegueProSolar cart${site ? ` for ${site.recommendedKw} kW` : ""}: estimated subsidy ${money(quote.subsidy)}, estimated net cost ${money(quote.net)}.`)}>Share report on WhatsApp</button>
            {site && <LeadActions site={site} budget={quote.gross}/>}
          </div>}
          {items.length > 0 && <form onSubmit={checkout}>
            <label>Name<input name="name" autoComplete="name" required minLength={2} maxLength={100}/></label>
            <MobileField/>
            <label><input name="consent" type="checkbox" required/> I consent to use of my contact and site details to process this order request as described in the <Link href="/privacy">Privacy Policy</Link>.</label>
            <p>Checkout records a request. Milestones remain locked until confirmation.</p>
            <button className="button button-dark" disabled={busy || !quote}>{busy ? "Saving…" : "Submit order request"}</button>
          </form>}
        </>}
      </aside>
    </div>
    <dialog ref={comparisonDialog} className="store-comparison" aria-labelledby="store-comparison-title" onClose={() => setComparison(undefined)} onClick={event => { if (event.target === event.currentTarget) setComparison(undefined); }}>
      {comparison && <div className="store-comparison-content">
        <div className="dialog-heading"><h2 id="store-comparison-title">Compare similar brands</h2><button autoFocus className="button button-outline" onClick={() => setComparison(undefined)}>Close</button></div>
        {comparison.featured && comparison.products.some(row => row.id === comparison.featured?.id) && <Featured id={comparison.featured.id} surface="store">
          {comparison.products.find(row => row.id === comparison.featured?.id)?.brand} <button className="button button-outline" onClick={() => { trackFeatured(comparison.featured!.id, "store", "click"); add(comparison.featured!.id); setComparison(undefined); }}>Add featured product</button>
        </Featured>}
        <div className="store-products">{comparison.products.map(product => <article className="panel" key={product.id}>
          <strong>{product.brand}</strong><p>{product.name}</p><p>{money(product.offer?.price ?? product.price)} · {product.warranty} yr indicative warranty</p>
          <p>{product.badges?.join(" · ")}</p>
          <button className="button button-dark" onClick={() => {
            setItems(previous => {
              const original = previous.find(item => item.id === comparison.source);
              if (product.id === comparison.source && original) return previous;
              const remaining = previous.filter(item => item.id !== comparison.source);
              const target = remaining.find(item => item.id === product.id);
              return target ? remaining.map(item => item.id === product.id ? { ...item, quantity: Math.min(100, item.quantity + (original?.quantity ?? 0)) } : item)
                : [...remaining, { id: product.id, quantity: original?.quantity ?? 1 }];
            });
            setComparison(undefined);
          }}>{items.some(item => item.id === comparison.source) ? "Swap in cart" : "Add to cart"}</button>
        </article>)}</div>
      </div>}
    </dialog>
  </main>;
}
