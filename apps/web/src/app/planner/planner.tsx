"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowRight, ChevronRight, Download, MapPin, ScanLine, Search, Shapes, Sun, Trash2, Undo2 } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { assessGeometry, defaultInputs, defaultSite, discoms, estimate, fallbackSolar, installationSegments, knownPlace, money, nearestUtility, number, panelTypes, presets, systemTypes, upPolicy } from "@segueprosolar/shared";
import type { DealerQuery, EstimateInput, Point, Site, SolarResource } from "@segueprosolar/shared";
import { SolarCharts } from "./charts";

const SiteMap = dynamic(() => import("./site-map"), { ssr: false, loading: () => <div className="map-canvas map-loading">Loading satellite map…</div> });
const segments = { residential: "Residential", rwa: "Housing society (RWA)", commercial: "Commercial", industrial: "Industrial" };
type Tool = "pin" | "boundary" | "obstacle";
type SearchResult = { results: Site[]; message?: string };

export default function Planner() {
  const params = useSearchParams();
  const presetParam = params.get("preset");
  const preset = presetParam === null ? undefined : presets[Number(presetParam)];
  const initialQuery = params.get("q") ?? preset?.city ?? "";
  const initialSite = knownPlace(initialQuery) ?? defaultSite;
  const [site, setSite] = useState<Site>(initialSite);
  const [center, setCenter] = useState<Point>(initialSite);
  const [query, setQuery] = useState(initialQuery);
  const [search, setSearch] = useState<SearchResult>({ results: [] });
  const [searching, setSearching] = useState(false);
  const [draft, setDraft] = useState<Point[]>([]);
  const [polygon, setPolygon] = useState<Point[]>([]);
  const [obstacles, setObstacles] = useState<Point[][]>([]);
  const [tool, setTool] = useState<Tool>("pin");
  const [google, setGoogle] = useState(true);
  const [mapError, setMapError] = useState(false);
  const [solar, setSolar] = useState<SolarResource>(fallbackSolar);
  const [solarBusy, setSolarBusy] = useState(true);
  const [measureError, setMeasureError] = useState("");
  const [serviceArea, setServiceArea] = useState<number | null>(null);
  const [pdf, setPdf] = useState({ busy: false, error: "" });
  const reduce = useReducedMotion();
  const [fields, setFields] = useState<EstimateInput>(() => {
    const utility = discoms.find((entry) => entry.code === initialSite.discomCode);
    return { ...defaultInputs, segment: preset?.segment ?? "residential", bill: preset?.bill ?? 3000, requestedKw: preset?.kw ?? null,
      tariff: (preset && preset.segment !== "residential" ? utility?.businessRate : utility?.homeRate) ?? 7 };
  });
  const utility = discoms.find((entry) => entry.code === site.discomCode);
  const area = useMemo(() => {
    try { return assessGeometry(polygon, obstacles); } catch { return null; }
  }, [polygon, obstacles]);
  const input = useMemo<EstimateInput>(() => ({
    ...fields, areaSqm: polygon.length >= 3 ? serviceArea ?? area?.usableSqm ?? 0 : fields.mode === "rooftop" ? solar.roof?.usableSqm ?? null : null,
    statePerKw: utility?.statePerKw ?? 0, stateCap: utility?.stateCap ?? 0,
  }), [fields, solar, utility, serviceArea, area, polygon.length]);
  const model = useMemo(() => estimate(input, solar), [input, solar]);

  function applyTariff(code: string, segment = fields.segment) {
    const found = discoms.find((entry) => entry.code === code);
    setFields((previous) => ({ ...previous, segment, confirmStateTopUp: false,
      tariff: (segment === "commercial" || segment === "industrial" ? found?.businessRate : found?.homeRate) ?? 7 }));
  }
  const chooseSite = useCallback((selected: Site) => {
    setSite(selected);
    setCenter(selected);
    setQuery(selected.name);
    setSearch({ results: [] });
    setDraft([]); setPolygon([]); setObstacles([]); setTool("pin"); setMeasureError("");
    const found = discoms.find((entry) => entry.code === selected.discomCode);
    setFields((previous) => ({ ...previous, confirmStateTopUp: false,
      tariff: (previous.segment === "commercial" || previous.segment === "industrial" ? found?.businessRate : found?.homeRate) ?? 7 }));
  }, []);
  const runSearch = useCallback(async (value: string, signal?: AbortSignal) => {
    const trimmed = value.trim();
    if (trimmed.length < 2) { setSearch({ results: [], message: "Enter a city, street address, or PIN code." }); return; }
    const known = knownPlace(trimmed);
    if (known) { chooseSite(known); return; }
    setSearching(true);
    setSearch({ results: [] });
    try {
      const response = await fetch(`/api/geocode?q=${encodeURIComponent(trimmed)}`, { signal });
      if (!response.ok) throw new Error();
      const results: Site[] = await response.json();
      if (results.length === 1) chooseSite(results[0]);
      else setSearch({ results, message: results.length ? undefined : "No Indian locations found. Try a nearby city or PIN." });
    } catch { if (!signal?.aborted) setSearch({ results: [], message: "Address search is unavailable. Search a major city or use the site pin." }); }
    finally { if (!signal?.aborted) setSearching(false); }
  }, [chooseSite]);
  useEffect(() => {
    if (!initialQuery || knownPlace(initialQuery)) return;
    const controller = new AbortController();
    void runSearch(initialQuery, controller.signal);
    return () => controller.abort();
  }, [initialQuery, runSearch]);

  useEffect(() => {
    const controller = new AbortController();
    setSolar(fallbackSolar()); setSolarBusy(true);
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch("/api/solar", { method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal, body: JSON.stringify({ point: { lat: site.lat, lng: site.lng }, mode: fields.mode }) });
        if (response.ok && !controller.signal.aborted) setSolar(await response.json());
      } catch { /* keep the labelled fallback */ }
      finally { if (!controller.signal.aborted) setSolarBusy(false); }
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [site.lat, site.lng, fields.mode]);
  useEffect(() => {
    setServiceArea(null);
    if (polygon.length < 3) return;
    const controller = new AbortController();
    fetch("/api/geometry", { method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal, body: JSON.stringify({ polygon, obstacles }) })
      .then(async (response) => { if (response.ok) { const result = await response.json(); if (!controller.signal.aborted) setServiceArea(result.usableSqm); } })
      .catch(() => {});
    return () => controller.abort();
  }, [polygon, obstacles]);
  useEffect(() => {
    const work: Pick<DealerQuery, "point" | "kw" | "segment" | "discomCode" | "central" | "state"> & { label: string } = {
      point: { lat: site.lat, lng: site.lng }, label: site.name, kw: model.kw, segment: input.segment, discomCode: site.discomCode, central: model.central, state: model.state,
    };
    try { sessionStorage.setItem("segue-site", JSON.stringify(work)); } catch { /* browser storage may be disabled */ }
  }, [site, model.kw, model.central, model.state, input.segment]);

  function selectPoint(point: Point) {
    if (point.lat < 6 || point.lat > 38 || point.lng < 67 || point.lng > 99) { setMeasureError("Choose a location inside India."); return; }
    setMeasureError("");
    if (tool !== "pin") { setDraft((vertices) => vertices.length < 200 ? [...vertices, point] : vertices); return; }
    const code = nearestUtility(point);
    setSite((previous) => ({ ...point, city: previous.city, discomCode: code, name: `Pinned site · ${point.lat.toFixed(4)}, ${point.lng.toFixed(4)}` }));
    setPolygon([]); setObstacles([]); setDraft([]);
    if (code !== site.discomCode) applyTariff(code);
  }
  function finishShape() {
    if (draft.length < 3) return;
    const next = tool === "boundary" ? draft : polygon;
    const blocked = tool === "obstacle" ? [...obstacles, draft] : [];
    try {
      if (assessGeometry(draft, []).areaSqm < .1) { setMeasureError("Add three distinct points enclosing a usable shape."); return; }
      assessGeometry(next, blocked);
      setServiceArea(null); setPolygon(next); setObstacles(blocked); setDraft([]); setTool("pin"); setMeasureError("");
    } catch { setMeasureError("The outline could not be measured. Move or undo a point and try again."); }
  }
  function setField<K extends keyof EstimateInput>(key: K, value: EstimateInput[K]) {
    setFields((previous) => ({ ...previous, [key]: value }));
  }
  async function download() {
    setPdf({ busy: true, error: "" });
    try {
      const response = await fetch("/api/proposal", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ site, input, solar, polygon }) });
      if (!response.ok) throw new Error();
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a"); link.href = url; link.download = "segueprosolar-proposal.pdf"; link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 5000);
      setPdf({ busy: false, error: "" });
    } catch { setPdf({ busy: false, error: "Could not download the proposal. Try again in a moment." }); }
  }
  const snapshot = input.areaSqm;
  const chooseTool = (next: Tool) => { setTool(next); setDraft([]); setMeasureError(""); };
  const kpis = [
    ["Recommended size", `${number(model.kw, 1)} kW`], ["Turnkey estimate", money(model.gross)],
    ["Central subsidy", money(model.central)], ["Est. net outlay", money(model.net)], ["Annual bill savings", money(model.savings)],
    ["Projected payback", model.payback === null ? "—" : `${number(model.payback, 1)} yr`],
  ];
  return <main className="wrap workspace">
    <div className="breadcrumb"><Link href="/">Home</Link><ChevronRight size={14}/> Solar planner</div>
    <div className="workspace-heading"><div><span className="eyebrow"><span/> SITE ASSESSMENT</span><h1>Solar planner</h1><p>Measure your site and see what a solar installation could deliver.</p></div><Link href="/dealers" className="button button-outline">Compare dealers <ArrowRight size={17}/></Link></div>
    <div className="planner-grid">
      <section className="map-side" aria-label="Site inspection">
        <div className="panel map-panel">
          <form className="search-bar" onSubmit={(event) => { event.preventDefault(); void runSearch(query); }}>
            <Search size={19}/><input aria-label="Indian address, city or PIN code" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search city, address or PIN code" maxLength={180}/><button className="button button-dark" disabled={searching}>{searching ? "Searching…" : "Search"}</button>
          </form>
          {search.message && <p className="compact muted" role="status">{search.message}</p>}
          {search.results.length > 0 && <ul className="results-list">{search.results.map((place) => <li key={place.name}><button onClick={() => chooseSite(place)}>{place.name}</button></li>)}</ul>}
          <div className="switch-row">
            <button aria-pressed={fields.mode === "rooftop"} onClick={() => { setField("mode", "rooftop"); chooseTool("pin"); }}><ScanLine size={16}/> Rooftop scan</button>
            <button aria-pressed={tool === "boundary"} onClick={() => chooseTool("boundary")}><Shapes size={16}/> Draw area</button>
            <button aria-pressed={fields.mode === "open_land"} onClick={() => { setField("mode", "open_land"); chooseTool(polygon.length ? "pin" : "boundary"); }}><Sun size={16}/> Open land</button>
          </div>
          <SiteMap center={center} pin={site} polygon={polygon} obstacles={obstacles} draft={draft} onSelect={selectPoint} readyGoogle={google} onTileError={() => { if (google && process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY) setGoogle(false); else setMapError(true); }}/>
          <div className="map-tools">
            <button onClick={() => chooseTool("pin")} aria-pressed={tool === "pin"}><MapPin size={16}/> Place pin</button>
            <button onClick={() => chooseTool("obstacle")} aria-pressed={tool === "obstacle"} disabled={polygon.length < 3 || obstacles.length >= 30}>Add obstacle</button>
            {tool !== "pin" && <><button onClick={() => setDraft(draft.slice(0, -1))} disabled={!draft.length}><Undo2 size={16}/> Undo point</button><button onClick={finishShape} disabled={draft.length < 3}>Finish shape</button></>}
            {polygon.length > 0 && <button onClick={() => { setPolygon([]); setObstacles([]); setDraft([]); chooseTool("pin"); }}><Trash2 size={16}/> Clear</button>}
            {obstacles.length > 0 && <button onClick={() => { setObstacles(obstacles.slice(0, -1)); setServiceArea(null); }}>Remove last obstacle</button>}
          </div>
          <p className="compact muted" role="status">{measureError || (tool === "pin" ? <><b>{site.name}</b> · Click the map to move the site pin.</> : "Click each corner, then choose Finish shape. Add at least three points.")}</p>
          {mapError && <p className="compact muted">Some satellite tiles are unavailable. Search and site planning still work.</p>}
          <p className="compact muted geo-credit">Search data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a></p>
        </div>
        <div className="panel resource-panel">
          <h3><Sun size={20}/> Site and sunlight</h3>
          <dl className="site-metrics"><div><dt>Usable area</dt><dd>{snapshot === null ? "Unmeasured" : `${number(snapshot * 10.7639, 1)} sq ft`}</dd></div><div><dt>Square metres</dt><dd>{snapshot === null ? "—" : number(snapshot, 1)}</dd></div><div><dt>Acres</dt><dd>{snapshot === null ? "—" : number(snapshot / 4046.8564, 5)}</dd></div></dl>
          <p className="compact muted" role="status">{solarBusy ? "Looking up local sunlight…" : solar.roofStatus}</p>
          {solar.roof && <><p className="compact">Imagery {solar.roof.quality} · {solar.roof.date ?? "Capture date unavailable"} · Up to {solar.roof.maxPanels} panels</p><p className="compact muted">Source: Includes solar data from Google</p><details><summary>Roof segments</summary><ul>{solar.roof.segments.map((segment, index) => <li key={index}>{number(segment.areaSqm, 1)} m² · {number(segment.tilt)}° tilt · {number(segment.azimuth)}° azimuth{segment.sunshineHours === null ? "" : ` · ~${number(segment.sunshineHours)} annual sunshine h`}</li>)}</ul></details></>}
          <p className="source-chip">{solar.source === "PVGIS" ? "PVGIS · EU Joint Research Centre" : "Illustrative sunlight assumption"}</p>
          {solar.source === "PVGIS" && <details><summary>Monthly plane-of-array irradiation (kWh/m²)</summary><dl className="irradiance">{solar.monthly.map(({ month, irradiation }) => <div key={month}><dt>{month}</dt><dd>{irradiation === null ? "—" : number(irradiation, 1)}</dd></div>)}</dl></details>}
        </div>
      </section>
      <section className="estimate-side" aria-label="Sizing and budget">
        <div className="panel settings">
          <h3>System inputs</h3>
          <div className="fields">
            <label>Customer type<select value={fields.segment} onChange={(e) => { applyTariff(site.discomCode, e.target.value as EstimateInput["segment"]); setField("requestedKw", null); }}>{installationSegments.map((item) => <option key={item} value={item}>{segments[item]}</option>)}</select></label>
            <label>DISCOM <span>(confirm from bill)</span><select value={site.discomCode} onChange={(e) => { setSite({ ...site, discomCode: e.target.value }); applyTariff(e.target.value); }}><option value="">Choose utility</option>{discoms.map((item) => <option key={item.code} value={item.code}>{item.code} · {item.state}</option>)}</select></label>
            <label>System type<select value={fields.system} onChange={(e) => setField("system", e.target.value as EstimateInput["system"])}>{systemTypes.map((item) => <option key={item}>{item}</option>)}</select></label>
            <label>Panel technology<select value={fields.panel} onChange={(e) => setField("panel", e.target.value as EstimateInput["panel"])}>{panelTypes.map((item) => <option key={item}>{item}</option>)}</select></label>
          </div>
          <label className="bill-control"><span>Monthly electricity bill <strong>{money(fields.bill)}</strong></span><input aria-label="Monthly electricity bill" type="range" min={0} max={Math.max(fields.bill, fields.segment === "residential" ? 25000 : 250000)} step={100} value={fields.bill} onChange={(e) => setField("bill", Number(e.target.value))}/></label>
          <details><summary>Tariff, load and incentive assumptions</summary>
            <div className="fields extra-fields">
              <label>Bill amount (₹)<input type="number" min={0} max={1e10} value={fields.bill} onChange={(e) => setField("bill", Math.min(1e10, Math.max(0, Number(e.target.value))))}/></label>
              <label>Energy tariff (₹/kWh)<input type="number" min={.1} max={100} step=".1" value={fields.tariff} onChange={(e) => { if (Number(e.target.value) > 0 && Number(e.target.value) <= 100) setField("tariff", Number(e.target.value)); }}/></label>
              <label>Sanctioned load (kW)<input type="number" min={0} placeholder="Optional" value={fields.sanctionedKw ?? ""} onChange={(e) => setField("sanctionedKw", e.target.value === "" ? null : Math.max(0, Number(e.target.value)))}/></label>
              <label>Requested size (kW)<input type="number" min={0} step=".1" placeholder="Based on your bill" value={fields.requestedKw ?? ""} onChange={(e) => setField("requestedKw", e.target.value === "" ? null : Math.max(0, Number(e.target.value)))}/></label>
              <label>Export or grid cap (kW)<input type="number" min={0} placeholder={utility ? `Check utility · ref. ${utility.planningKw}` : "Optional"} value={fields.gridCapKw ?? ""} onChange={(e) => setField("gridCapKw", e.target.value === "" ? null : Math.max(0, Number(e.target.value)))}/></label>
              <label>Mounting<select value={fields.mounting} onChange={(e) => setField("mounting", e.target.value as EstimateInput["mounting"])}><option value="flush">Flush tin-shed</option><option value="elevated">Elevated hot-dip GI</option></select></label>
              {fields.segment === "rwa" && <label>Households<input type="number" min={1} value={fields.households} onChange={(e) => setField("households", Math.max(1, Math.floor(Number(e.target.value))))}/></label>}
              {(fields.segment === "commercial" || fields.segment === "industrial") && <><label>Income tax (%)<input type="number" min={0} max={100} value={Math.round(fields.incomeTaxRate * 100)} onChange={(e) => setField("incomeTaxRate", Math.min(100, Math.max(0, Number(e.target.value))) / 100)}/></label><label>Effective GST (%)<input type="number" min={0} max={100} value={Math.round(fields.gstRate * 100)} onChange={(e) => setField("gstRate", Math.min(100, Math.max(0, Number(e.target.value))) / 100)}/></label><label className="check"><input type="checkbox" checked={fields.claimItc} onChange={(e) => setField("claimItc", e.target.checked)}/> Model claimable GST credit</label><label className="check"><input type="checkbox" checked={fields.halfYear} onChange={(e) => setField("halfYear", e.target.checked)}/> Apply half-year depreciation</label></>}
            </div>
            {(fields.segment === "residential" || fields.segment === "rwa") && <label className="check"><input type="checkbox" checked={fields.dcr} onChange={(e) => setField("dcr", e.target.checked)}/> Assume scheme-compliant ALMM/DCR modules</label>}
            {utility && <p className="compact muted">Replace the reference tariff with your bill’s effective energy rate. <a href={utility.source} target="_blank" rel="noreferrer">Check the regulator</a>.</p>}
            {utility?.stateCap && fields.segment === "residential" ? <><label className="check"><input type="checkbox" checked={fields.confirmStateTopUp} onChange={(e) => setField("confirmStateTopUp", e.target.checked)}/> Include confirmed UP top-up eligibility</label><p className="compact muted">{utility.stateNote} <a href={upPolicy} target="_blank" rel="noreferrer">Read the UP policy</a>.</p></> : null}
          </details>
        </div>
        <div className="kpi-grid">{kpis.map(([label, value]) => <div className="panel kpi" key={label}><small>{label}</small><AnimatePresence initial={false} mode="popLayout"><motion.strong key={value} initial={reduce ? false : { opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }}>{value}</motion.strong></AnimatePresence></div>)}</div>
        <section className="panel bom">
          <h3>What’s in the installation</h3>
          <dl>{model.bom.map(({ name, amount }) => <div key={name}><dt>{name}</dt><dd>{money(amount)}</dd></div>)}{model.state > 0 && <div><dt>State top-up</dt><dd>{money(model.state)}</dd></div>}
            {(input.segment === "commercial" || input.segment === "industrial") && <><div><dt>Potential first-year tax shield</dt><dd>{money(model.firstYearTaxShield)}</dd></div><div><dt>Potential input tax credit</dt><dd>{money(model.gstCredit)}</dd></div></>}
            <div><dt>Annual generation</dt><dd>{number(model.annualKwh)} kWh</dd></div><div><dt>Average monthly bill savings</dt><dd>{money(model.savings / 12)}</dd></div></dl>
          <button className="button button-dark proposal-button" onClick={download} disabled={pdf.busy || model.kw <= 0}><Download size={18}/>{pdf.busy ? "Preparing proposal…" : "Download solar proposal PDF"}</button>
          {pdf.error && <p className="compact" role="alert">{pdf.error}</p>}
        </section>
        <SolarCharts model={model}/>
      </section>
    </div>
  </main>;
}
