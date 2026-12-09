"use client";

import { Featured, trackFeatured } from "../featured";
import { VendorCheck } from "../vendor-check";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, Building2, ChevronRight, MapPin, SlidersHorizontal, X } from "lucide-react";
import { dealerTiers, defaultSite, matchDealers, money, number, tierNames } from "@segueprosolar/shared";
import type { DealerMatch, DealerQuery, DealerTier } from "@segueprosolar/shared";

type Context = Pick<DealerQuery, "point" | "kw" | "segment" | "discomCode" | "central" | "state"> & { label: string };
const defaults: Context = { point: defaultSite, label: defaultSite.name, kw: 3, segment: "residential", discomCode: defaultSite.discomCode, central: 78000, state: 0 };
const notPublished = "Ask for quote";

export default function Dealers() {
  const [featured, setFeatured] = useState<{ id: string; name: string; source: string | null }>();
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/sponsored/dealer", { signal: controller.signal }).then(res => res.json()).then(result => setFeatured(result.featured ?? undefined)).catch(() => {});
    return () => controller.abort();
  }, []);
  const [context, setContext] = useState(defaults);
  const [tier, setTier] = useState<DealerTier | "">("");
  const [radius, setRadius] = useState("150");
  const [sort, setSort] = useState<DealerQuery["sort"]>("distance");
  const [eligibleOnly, setEligibleOnly] = useState(false);
  const [picks, setPicks] = useState<string[]>([]);
  const [remote, setRemote] = useState<{ key: string; source: string; dealers: DealerMatch[] }>();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem("segue-site");
      if (saved) {
        const value: Context = JSON.parse(saved);
        if (Number.isFinite(value.point?.lat) && Number.isFinite(value.point?.lng) && Number.isFinite(value.kw)) setContext(value);
      }
    } catch { /* use the sample site */ }
  }, []);
  const query = useMemo<DealerQuery>(() => ({ ...context, radius: radius === "all" ? null : Number(radius), sort, tier: tier || undefined, eligibleOnly }), [context, radius, sort, tier, eligibleOnly]);
  const key = JSON.stringify(query);
  const list = remote?.key === key ? remote.dealers : matchDealers(query);
  const compared = list.filter((row) => picks.includes(row.id));
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/dealers", { method: "POST", headers: { "Content-Type": "application/json" }, body: key, signal: controller.signal })
      .then(async (response) => { if (response.ok) { const data = await response.json(); if (!controller.signal.aborted) setRemote({ key, ...data }); } })
      .catch(() => {});
    return () => controller.abort();
  }, [key]);
  function toggle(row: DealerMatch) {
    const visible = list.map((item) => item.id);
    setPicks((ids) => ids.includes(row.id) ? ids.filter((id) => id !== row.id) : [...ids.filter((id) => visible.includes(id)).slice(0, 2), row.id]);
  }
  const rows: [string, (row: DealerMatch) => string][] = [
    ["Indicative rate", (row) => `₹${number(row.rate / 1000, 1)}/Wp`], ["Gross budget", (row) => money(row.gross)],
    ["Conditional subsidy", (row) => row.conditionalAid ? money(row.conditionalAid) : "Confirm eligibility"],
    ["Estimated net budget", (row) => money(row.net)], ["Distance to listing area", (row) => `${number(row.km, 1)} km`],
    ["Panel brands", (row) => row.panelBrands.join(", ") || notPublished], ["Inverter brands", (row) => row.inverterBrands.join(", ") || notPublished],
    ["Workmanship warranty", (row) => row.workmanship ? `${row.workmanship} yr` : notPublished], ["Performance warranty", (row) => row.performance ? `${row.performance} yr` : notPublished],
    ["Installation time", (row) => row.installDays ? `${row.installDays} days` : notPublished], ["Customer rating", (row) => row.rating ? `${number(row.rating, 1)}/5` : "Unavailable"],
    ["ALMM/DCR", () => "Confirm module model and cell origin"], ["DISCOM listing", (row) => row.eligible ? `Listed for ${context.discomCode}` : "Confirm current registration"],
  ];
  return <main className="wrap workspace dealers-page">
    <div className="breadcrumb"><Link href="/">Home</Link><ChevronRight size={14}/> Find dealers</div>
    <div className="workspace-heading"><div><span className="eyebrow"><span/> INSTALLER DIRECTORY</span><h1>Compare solar dealers</h1><p>Find regional installers and national providers for your planned system.</p></div><Link href="/planner" className="button button-outline">Edit solar plan <ArrowUpRight size={17}/></Link></div>
    <div className="panel filter-panel"><div className="filter-caption"><MapPin size={19}/><strong>{context.label}</strong><span>{number(context.kw, 1)} kW · {context.discomCode || "DISCOM not confirmed"}</span></div>
      <div className="fields dealer-filters">
        <label>Provider tier<select value={tier} onChange={(event) => setTier(event.target.value as typeof tier)}><option value="">All providers</option>{dealerTiers.map((name) => <option key={name} value={name}>{tierNames[name]}</option>)}</select></label>
        <label>Distance<select value={radius} onChange={(event) => setRadius(event.target.value)}><option value="25">25 km</option><option value="50">50 km</option><option value="150">150 km</option><option value="all">Pan-India</option></select></label>
        <label>Sort results<select value={sort} onChange={(event) => setSort(event.target.value as typeof sort)}><option value="distance">Closest distance</option><option value="price">Lowest net cost</option><option value="rating">Highest published rating</option><option value="speed">Fastest published installation</option></select></label>
        <label className="check"><input type="checkbox" checked={eligibleOnly} onChange={(event) => setEligibleOnly(event.target.checked)}/> Has a relevant published listing</label>
      </div>
    </div>
    <div className="dealer-summary"><span><SlidersHorizontal size={17}/>{list.length} matching {list.length === 1 ? "provider" : "providers"} · {remote?.key === key ? remote.source : "Built-in directory"}</span><button className="button button-dark" disabled={compared.length < 2} onClick={() => dialog.current?.showModal()}>Compare ({compared.length}/3)</button></div>
    <p className="compact muted">Budget figures are modelled at the selected size. Distances use approximate listing locations. Check the provider’s current DISCOM registration, quoted equipment, ALMM/DCR, coverage and terms before ordering.</p>
    <p className="compact"><a className="text-link" href="https://pmsuryaghar.gov.in/" target="_blank" rel="noreferrer">Verify PM Surya Ghar registration</a>{" · "}
      <a className="text-link" href="https://solar.delhi.gov.in/" target="_blank" rel="noreferrer">Verify on Delhi Solar Portal</a></p>
    {context.kw === 0 && <div className="panel empty-state"><h3>Your plan has no system capacity yet</h3><p>Update the site area or target size in the planner.</p><Link href="/planner" className="button button-dark">Open planner</Link></div>}
    {context.kw > 0 && !list.length && <div className="panel empty-state"><h3>No providers match those filters</h3><button className="button button-outline" onClick={() => { setRadius("all"); setTier(""); setEligibleOnly(false); }}>Show all available providers</button></div>}
    {featured && <Featured id={featured.id} surface="dealers">{featured.name} {featured.source && <a href={featured.source} onClick={() => trackFeatured(featured.id, "dealers", "click")}>View listing</a>}</Featured>}
    <div className="dealer-grid">{list.map((row) => <article className="panel dealer-card" key={row.id}>
      <div className="dealer-card-top"><span className="step-icon"><Building2 size={20}/></span><span className="source-chip">{tierNames[row.tier]}</span></div>
      <h2>{row.name}</h2><p><MapPin size={15}/> {row.city} · {number(row.km, 1)} km</p>
      <dl><div><dt>Indicative rate</dt><dd>₹{number(row.rate / 1000, 1)}/Wp</dd></div><div><dt>Est. net budget</dt><dd>{money(row.net)}</dd></div></dl>
      <small><span className="source-chip">{row.eligible ? `Published listing · ${context.discomCode}` : "Registration unverified"}</span>{" · "}Confirm ALMM/DCR from the quoted module</small>
      <div className="dealer-card-foot"><label className="check"><input type="checkbox" checked={picks.includes(row.id)} disabled={compared.length >= 3 && !picks.includes(row.id)} onChange={() => toggle(row)}/> Compare</label>{row.source && <a href={row.source} target="_blank" rel="noreferrer">Source <ArrowUpRight size={15}/></a>}</div>
    </article>)}</div>
    <dialog ref={dialog} className="compare-dialog" aria-labelledby="comparison-title" onClick={event => {
      if (event.target !== event.currentTarget) return;
      const rect = event.currentTarget.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) event.currentTarget.close();
    }}>
      <div className="dialog-heading"><h2 id="comparison-title">Compare shortlisted dealers</h2><button aria-label="Close comparison" onClick={() => dialog.current?.close()}><X size={23}/></button></div>
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Dealer comparison table"><table><thead><tr><th scope="col">Detail</th>{compared.map((row) => <th scope="col" key={row.id}>{row.name}</th>)}</tr></thead><tbody>{rows.map(([label, value]) => <tr key={label}><th scope="row">{label}</th>{compared.map((row) => <td key={row.id}>{value(row)}</td>)}</tr>)}</tbody></table></div>
    </dialog>
    <VendorCheck/>
  </main>;
}
