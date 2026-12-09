"use client";

import { LeadActions, shareReport } from "../lead-actions";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, ChevronRight, Download, MapPin, ScanLine, Search, Shapes, Sun, Trash2, Undo2 } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { invalidPinQuery, assessGeometry, defaultInputs, defaultSite, cities, discoms, detectUtilityLocally, delhiPolicy, estimate, monthlyEmi, fallbackSolar, installationSegments, isIndiaPoint, knownPlace, money, number, panelTypes, presets, systemTypes, upPolicy } from "@segueprosolar/shared";
import type { DealerQuery, EstimateInput, Point, Site, SolarResource, UtilityDetection } from "@segueprosolar/shared";
import { SolarCharts } from "./charts";
import { LocationButton, useCurrentLocation } from "../current-location";
import type { LocationFix } from "../current-location";
import type { GPSFix, Vertex } from "./site-map";

const SiteMap = dynamic(() => import("./site-map"), { ssr: false, loading: () => <div className="map-canvas map-loading">Loading satellite map…</div> });
const segments = { residential: "Residential", rwa: "Housing society (RWA)", commercial: "Commercial", industrial: "Industrial" };
type Tool = "auto" | "pin" | "boundary" | "obstacle" | "edit";
type SearchResult = { results: Site[]; message?: string };

function gpsFromQuery(params: { get(name: string): string | null }): LocationFix | null {
  if (params.get("source") !== "gps") return null;
  const value = (name: string) => {
    const raw = params.get(name);
    return raw?.trim() ? Number(raw) : NaN;
  };
  const point = { lat: value("lat"), lng: value("lng") };
  const accuracy = value("accuracy");
  return isIndiaPoint(point) ? { point, accuracy: Number.isFinite(accuracy) && accuracy >= 0 ? accuracy : null } : null;
}
function pinnedSite(point: Point): Site {
  return { ...point, city: "India", discomCode: "", name: `Pinned site · ${point.lat.toFixed(6)}, ${point.lng.toFixed(6)}` };
}
function withTariff(previous: EstimateInput, code: string, segment = previous.segment): EstimateInput {
  const utility = discoms.find((entry) => entry.code === code);
  return { ...previous, segment, confirmStateTopUp: false, legacyGbi: false,
    tariff: (segment === "commercial" || segment === "industrial" ? utility?.businessRate : utility?.homeRate) ?? 7 };
}

export default function Planner() {
  const params = useSearchParams();
  const presetParam = params.get("preset");
  const preset = presetParam === null ? undefined : presets[Number(presetParam)];
  const initialQuery = params.get("q") ?? "";
  const initialGps = gpsFromQuery(params);
  const fromAi = params.get("source") === "ai";
  function importedNumber(key: string, min: number, max: number) {
    const raw = fromAi ? params.get(key) : null;
    if (!raw?.trim()) return null;
    const value = Number(raw);
    return Number.isFinite(value) && value >= min && value <= max ? value : null;
  }
  const importedUtility = fromAi ? discoms.find(row => row.code === params.get("discom")) : undefined;
  const importedPoint = { lat: importedNumber("lat", 6, 38) ?? NaN, lng: importedNumber("lng", 67, 99) ?? NaN };
  const manualSite = isIndiaPoint(importedPoint) ? pinnedSite(importedPoint)
    : (importedUtility && cities.find(city => city.discomCode === importedUtility.code)) || defaultSite;
  const initialSite = fromAi ? { ...manualSite, discomCode: importedUtility?.code ?? manualSite.discomCode }
    : initialGps ? pinnedSite(initialGps.point) : (preset && knownPlace(preset.city)) || defaultSite;
  const [site, setSite] = useState<Site>(initialSite);
  const [center, setCenter] = useState<Point>(initialSite);
  const [query, setQuery] = useState(initialQuery || preset?.city || "");
  const [search, setSearch] = useState<SearchResult>({ results: [] });
  const [searching, setSearching] = useState(false);
  const [draft, setDraft] = useState<Point[]>([]);
  const [polygon, setPolygon] = useState<Point[]>([]);
  const [obstacles, setObstacles] = useState<Point[][]>([]);
  const [tool, setTool] = useState<Tool>("pin");
  const [selectedVertex, setSelectedVertex] = useState<Vertex | null>(null);
  const [labels, setLabels] = useState(true);
  const [mapError, setMapError] = useState(false);
  const [labelError, setLabelError] = useState(false);
  const [footprintStatus, setFootprintStatus] = useState("Click a mapped building or draw a roof or plot.");
  const [osmFootprint, setOsmFootprint] = useState(false);
  const activeFootprint = useRef<AbortController | null>(null);
  const [solar, setSolar] = useState<SolarResource>(() => fallbackSolar(initialSite));
  const [loanYears, setLoanYears] = useState(5);
  const [interest, setInterest] = useState(9);
  const [utilityMatch, setUtilityMatch] = useState<UtilityDetection | null>(null);
  const [solarBusy, setSolarBusy] = useState(true);
  const [measureError, setMeasureError] = useState("");
  const [locationError, setLocationError] = useState("");
  const [gps, setGps] = useState<GPSFix | null>(initialGps?.accuracy != null ? { point: initialGps.point, accuracy: initialGps.accuracy } : null);
  const [reverseTarget, setReverseTarget] = useState<Point | null>(initialGps?.point ?? null);
  const [reverseMessage, setReverseMessage] = useState(initialGps ? "Looking up the address for this pin…" : "");
  const mapSide = useRef<HTMLElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const panel = mapSide.current;
    if (!panel) return;
    const update = () => {
      panel.dataset.sticky = String(window.innerWidth >= 1024 && panel.offsetHeight + 32 <= window.innerHeight);
    };
    const observer = new ResizeObserver(update);
    observer.observe(panel);
    window.addEventListener("resize", update);
    update();
    return () => { observer.disconnect(); window.removeEventListener("resize", update); };
  }, []);
  const activeSearch = useRef<AbortController | null>(null);
  const activeReverse = useRef<AbortController | null>(null);
  const manualUtility = useRef<string | null>(importedUtility?.code ?? null);
  const [pdf, setPdf] = useState({ busy: false, error: "" });
  const reduce = useReducedMotion();
  const [fields, setFields] = useState<EstimateInput>(() => {
    const utility = discoms.find((entry) => entry.code === initialSite.discomCode);
    const initialSegment = (fromAi && installationSegments.find(value => value === params.get("segment"))) || preset?.segment || "residential";
    const billing = importedNumber("bill", 0, 1e8);
    const households = importedNumber("households", 1, 100000);
    return { ...defaultInputs, segment: initialSegment, bill: billing ?? preset?.bill ?? 3000,
      requestedKw: importedNumber("kw", .1, 100000) ?? preset?.kw ?? null,
      sanctionedKw: importedNumber("load", .1, 100000),
      households: households ? Math.floor(households) : defaultInputs.households,
      system: fromAi && params.get("system") === "hybrid" ? "hybrid" : defaultInputs.system,
      tariff: (fromAi ? (initialSegment === "commercial" || initialSegment === "industrial" ? utility?.businessRate : utility?.homeRate)
        : preset && preset.segment !== "residential" ? utility?.businessRate : utility?.homeRate) ?? 7 };
  });
  const utility = discoms.find((entry) => entry.code === site.discomCode);
  const rules = utilityMatch?.utilityCode === site.discomCode ? utilityMatch.localSubsidyRules : null;
  const area = useMemo(() => {
    try { return assessGeometry(polygon, obstacles); } catch { return null; }
  }, [polygon, obstacles]);
  const input = useMemo<EstimateInput>(() => ({
    ...fields, delhi: utility?.state === "Delhi", areaSqm: polygon.length >= 3 ? area?.usableSqm ?? 0 : null,
    statePerKw: rules?.residentialRate ?? utility?.statePerKw ?? 0,
    stateCap: rules?.residentialCap ?? utility?.stateCap ?? 0, localRwaRate: rules?.rwaRate,
  }), [fields, utility, rules, area, polygon.length]);
  const model = useMemo(() => estimate(input, solar), [input, solar]);
  const [storeStatus, setStoreStatus] = useState("");
  const [openingStore, setOpeningStore] = useState(false);
  async function openStore() {
    setStoreStatus("");
    setOpeningStore(true);
    try {
      const response = await fetch("/api/store/gis-to-cart", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recommendedKw: model.kw, segment: input.segment, systemType: input.system.replace("-", "_"),
          discomCode: site.discomCode, lat: site.lat, lng: site.lng, sanctionedLoadKw: input.sanctionedKw, bill: input.bill, isDcr: input.dcr,
          confirmStateTopUp: input.confirmStateTopUp, legacyGbi: input.legacyGbi, households: input.households,
          usableAreaSqft: area ? area.usableSqm * 10.7639 : null,
        }),
      });
      if (!response.ok) throw new Error("Could not match a cart for this site. Try again or browse the store.");
      const referral = params.get("ref");
      if (referral && /^SPS-[A-Z0-9]{8,32}$/.test(referral)) sessionStorage.setItem("solar-inbound-ref", referral);
      sessionStorage.setItem("solar-store-cart", JSON.stringify(await response.json()));
      window.location.assign("/store");
    } catch (error) {
      setStoreStatus(error instanceof Error ? error.message : "Could not open the store.");
      setOpeningStore(false);
    }
  }
  const emi = monthlyEmi(model.net, interest / 100, loanYears);
  const annualCo2 = model.annualKwh * .7;
  const report = `SegueProSolar estimate: ${number(model.kw, 1)} kW. Subsidy ${money(model.central + model.state)}, estimated outlay ${money(model.net)}, payback ${model.payback === null ? "pending" : `${number(model.payback, 1)} years`}, avoided CO₂ ${number(annualCo2)} kg/year.`;

  function applyTariff(code: string, segment = fields.segment) {
    setFields((previous) => withTariff(previous, code, segment));
  }
  const chooseSite = useCallback((selected: Site) => {
    activeSearch.current?.abort();
    activeReverse.current?.abort();
    manualUtility.current = null;
    setSite(selected);
    setCenter(selected);
    setQuery(selected.name);
    setGps(null); setReverseTarget(null); setReverseMessage(""); setSearching(false);
    setLocationError(""); setSelectedVertex(null);
    setSearch({ results: [] });
    setDraft([]); setPolygon([]); setObstacles([]); setTool("pin"); setMeasureError("");
    activeFootprint.current?.abort(); setOsmFootprint(false); setFootprintStatus("Click a mapped building or draw a roof or plot.");
    setFields((previous) => withTariff(previous, selected.discomCode));
  }, []);
  const runSearch = useCallback(async (value: string) => {
    activeSearch.current?.abort();
    const trimmed = value.trim();
    if (invalidPinQuery(trimmed)) { setSearching(false); setSearch({ results: [], message: "Enter a six-digit Indian PIN code beginning with 1–9." }); searchInput.current?.focus(); return; }
    if (trimmed.length < 2) { setSearching(false); setSearch({ results: [], message: "Enter a city, street address, or PIN code." }); return; }
    const controller = new AbortController();
    activeSearch.current = controller;
    const { signal } = controller;
    setSearching(true);
    setSearch({ results: [] });
    try {
      const response = await fetch(`/api/gis/geocode?q=${encodeURIComponent(trimmed)}`, { signal });
      if (!response.ok) throw new Error();
      const results: Site[] = await response.json();
      if (!signal.aborted) {
        if (results.length === 1) chooseSite(results[0]);
        else setSearch({ results: results.slice(0, 5), message: results.length ? "Choose a search result to move the map." : "No Indian locations found. Try a nearby city or PIN." });
      }
    } catch {
      if (!signal.aborted) {
        const known = knownPlace(trimmed);
        if (known) chooseSite(known);
        setSearch(known ? { results: [], message: "Showing the approximate city or PIN centre. Drag the pin to your site." } : { results: [], message: "Address search is unavailable. Search a major city or use the site pin." });
      }
    }
    finally { if (!signal.aborted) setSearching(false); }
  }, [chooseSite]);
  useEffect(() => {
    if (initialQuery) void runSearch(initialQuery);
    return () => activeSearch.current?.abort();
  }, [initialQuery, runSearch]);

  const location = useCurrentLocation(({ point, accuracy }) => {
    chooseSite(pinnedSite(point));
    setReverseTarget(point);
    setReverseMessage("Looking up the address for this pin…");
    if (accuracy !== null) setGps({ point, accuracy });
  }, (message) => {
    chooseSite(defaultSite);
    setLocationError(message + " The map has returned to New Delhi.");
    searchInput.current?.focus();
  });
  useEffect(() => {
    if (!reverseTarget) return;
    const controller = new AbortController();
    activeReverse.current = controller;
    const { signal } = controller;
    const query = new URLSearchParams({ lat: String(reverseTarget.lat), lng: String(reverseTarget.lng) });
    void (async () => {
      try {
        const response = await fetch(`/api/gis/reverse-geocode?${query}`, { signal });
        if (!response.ok) {
          if (response.status === 404) {
            if (!signal.aborted) setReverseMessage("No Indian address was found for this pin. Check the map or search manually.");
            return;
          }
          throw new Error();
        }
        const found: Site = await response.json();
        if (signal.aborted) return;
        const suggested = detectUtilityLocally(found)?.utilityCode ?? found.discomCode;
        setSite((previous) => ({ ...found, discomCode: manualUtility.current ?? (previous.discomCode || suggested) }));
        if (manualUtility.current === null && !detectUtilityLocally(found) && found.discomCode) setFields((previous) => withTariff(previous, found.discomCode));
        setReverseMessage("");
      } catch {
        if (!signal.aborted) setReverseMessage("Address lookup is unavailable. Your pin coordinates are still set.");
      }
    })();
    return () => controller.abort();
  }, [reverseTarget]);

  useEffect(() => {
    const controller = new AbortController();
    setSolar(fallbackSolar(site)); setSolarBusy(true);
    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({ lat: String(site.lat), lng: String(site.lng), mode: fields.mode });
        const response = await fetch(`/api/gis/irradiance?${params}`, { signal: controller.signal });
        if (response.ok) {
          const found: SolarResource = await response.json();
          if (!controller.signal.aborted) setSolar(found);
        }
      } catch { /* keep the labelled fallback */ }
      finally { if (!controller.signal.aborted) setSolarBusy(false); }
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [site.lat, site.lng, fields.mode]);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setUtilityMatch(null);
    const query = new URLSearchParams({ lat: String(site.lat), lng: String(site.lng) });
    fetch(`/api/gis/detect-utility?${query}`, { signal })
      .then(async (response) => {
        if (!response.ok) return;
        const { utility } = await response.json() as { utility: UtilityDetection | null };
        if (!utility || utility.countryCode !== "IN" || signal.aborted || manualUtility.current !== null) return;
        setUtilityMatch(utility);
        setSite((previous) => ({ ...previous, discomCode: utility.utilityCode }));
        setFields((previous) => {
          const settings = withTariff(previous, utility.utilityCode);
          return previous.segment === "residential" || previous.segment === "rwa" ? { ...settings, tariff: utility.avgTariffLocal } : settings;
        });
      }).catch(() => {});
    return () => controller.abort();
  }, [site.lat, site.lng]);
  useEffect(() => {
    const work: Pick<DealerQuery, "point" | "kw" | "segment" | "discomCode" | "central" | "state"> & { label: string } = {
      point: { lat: site.lat, lng: site.lng }, label: site.name, kw: model.kw, segment: input.segment, discomCode: site.discomCode, central: model.central, state: model.state,
    };
    try { sessionStorage.setItem("segue-site", JSON.stringify(work)); } catch { /* browser storage may be disabled */ }
  }, [site, model.kw, model.central, model.state, input.segment]);

  function selectPoint(point: Point) {
    setSearch({ results: [] });
    if (!isIndiaPoint(point)) { setMeasureError("Choose a location inside India."); return; }
    setMeasureError("");
    if (tool === "boundary" || tool === "obstacle") { setDraft((vertices) => vertices.length < 200 ? [...vertices, point] : vertices); return; }
    if (tool === "auto") {
      movePin(point);
      void findFootprint(point);
    } else if (tool === "pin") movePin(point);
  }
  async function findFootprint(point: Point) {
    activeFootprint.current?.abort();
    const controller = new AbortController();
    activeFootprint.current = controller;
    const { signal } = controller;
    setFootprintStatus("Looking up the mapped building footprint…");
    try {
      const params = new URLSearchParams({ lat: String(point.lat), lng: String(point.lng) });
      const response = await fetch(`/api/gis/building-footprint?${params}`, { signal });
      if (!response.ok) throw new Error();
      const result = await response.json() as { found: false; reason: string } | { found: true; polygon: { coordinates: number[][][] } };
      if (signal.aborted) return;
      if (result.found) {
        setPolygon(result.polygon.coordinates[0].slice(0, -1).map(([lng, lat]) => ({ lat, lng })));
        setObstacles([]); setOsmFootprint(true);
        setFootprintStatus("OpenStreetMap footprint loaded. Use Edit vertices to align it with the roof.");
      } else {
        setFootprintStatus(result.reason === "unavailable"
          ? "Building lookup is temporarily unavailable. You can draw the roof or plot manually."
          : "No mapped roof footprint here. Click Draw roof / land and trace your roof or plot.");
      }
    } catch {
      if (!signal.aborted) setFootprintStatus("Building lookup is temporarily unavailable. You can draw the roof or plot manually.");
    }
  }
  function movePin(point: Point) {
    if (!isIndiaPoint(point)) { setMeasureError("Choose a location inside India."); return; }
    activeReverse.current?.abort();
    activeFootprint.current?.abort();
    if (tool === "auto") {
      setOsmFootprint(false); setPolygon([]); setObstacles([]);
    }
    manualUtility.current = null;
    setGps(null); setLocationError(""); setMeasureError("");
    setSite(pinnedSite(point));
    setFields((previous) => withTariff(previous, ""));
    setReverseTarget(point);
    setReverseMessage("Looking up the address for this pin…");
  }
  function moveVertex(vertex: Vertex, point: Point) {
    if (!isIndiaPoint(point)) return;
    const update = (ring: Point[]) => ring.map((position, index) => index === vertex.index ? point : position);
    if (vertex.ring === 0) setPolygon(update);
    else setObstacles((rings) => rings.map((ring, index) => index === vertex.ring - 1 ? update(ring) : ring));
  }
  function deleteVertex(vertex: Vertex) {
    const remove = (ring: Point[]) => ring.length > 3 ? ring.filter((_, index) => index !== vertex.index) : ring;
    if (vertex.ring === 0) setPolygon(remove);
    else setObstacles((rings) => rings.map((ring, index) => index === vertex.ring - 1 ? remove(ring) : ring));
    setSelectedVertex({ ring: vertex.ring, index: Math.max(0, vertex.index - 1) });
  }
  function finishShape() {
    if (draft.length < 3) return;
    const next = tool === "boundary" ? draft : polygon;
    const blocked = tool === "obstacle" ? [...obstacles, draft] : [];
    try {
      if (assessGeometry(draft, []).areaSqm < .1) { setMeasureError("Add three distinct points enclosing a usable shape."); return; }
      assessGeometry(next, blocked);
      if (tool === "boundary") setOsmFootprint(false);
      setPolygon(next); setObstacles(blocked); setDraft([]); setTool("pin"); setMeasureError("");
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
  const chooseTool = (next: Tool) => {
    if (next !== tool) setDraft([]);
    if (next !== "auto") activeFootprint.current?.abort();
    setTool(next); setMeasureError(""); setSelectedVertex(next === "edit" ? { ring: 0, index: 0 } : null);
  };
  const editableRings = [polygon, ...obstacles];
  const activeRing = selectedVertex ? editableRings[selectedVertex.ring] : undefined;
  const mapProps = { center, pin: site, polygon, obstacles, draft, gps, labels, editing: tool === "edit", selectedVertex,
    onSelect: selectPoint, onPinMove: (point: Point) => { movePin(point); if (tool === "auto" && isIndiaPoint(point)) void findFootprint(point); }, onVertexMove: moveVertex, onVertexSelect: setSelectedVertex,
    onTileError: () => setMapError(true), onLabelError: () => setLabelError(true) };
  const kpis = [
    ["Recommended size", `${number(model.kw, 1)} kW`], ["Turnkey estimate", money(model.gross)],
    ["Central subsidy", money(model.central)], ["State capital incentive", money(model.state)], ["Est. net outlay", money(model.net)], ["Annual bill savings", money(model.savings)],
    ["Projected payback", model.payback === null ? "—" : `${number(model.payback, 1)} yr`],
  ];
  const content = <main className="wrap workspace">
    <div className="breadcrumb"><Link href="/">Home</Link><ChevronRight size={14}/> Solar planner</div>
    <div className="workspace-heading"><div><span className="eyebrow"><span/> SITE ASSESSMENT</span><h1>Solar planner</h1><p>Measure your site and see what a solar installation could deliver.</p></div><Link href="/dealers" className="button button-outline">Compare dealers <ArrowRight size={17}/></Link></div>
    <div className="planner-grid">
      <section ref={mapSide} className="map-side" aria-label="Site inspection">
        <div className="panel map-panel">
          <div className="map-search" onKeyDown={(event) => { if (event.key === "Escape") { setSearch({ results: [] }); } }}>
            <form className="search-bar" onSubmit={(event) => { event.preventDefault(); void runSearch(query); }}>
              <Search size={19}/><input ref={searchInput} aria-label="Indian address, city or PIN code" value={query} onChange={(event) => {
                activeSearch.current?.abort(); setSearching(false); setSearch({ results: [] });
                setQuery(event.target.value);
              }} placeholder="Search city, address or PIN code" maxLength={180}/><button className="button button-dark" disabled={searching}>{searching ? "Searching…" : "Search"}</button>
            </form>
            {search.results.length > 0 && <div className="location-results"><ul className="results-list" aria-label="Address matches">{search.results.map((place) => {
              const details = [...new Set([place.locality, place.city, place.district, place.state, place.pin].filter(Boolean))].join(" · ");
              return <li key={`${place.name}-${place.lat}-${place.lng}`}><button type="button" onClick={() => chooseSite(place)}>
                <strong>{place.name}</strong><small>{place.approximate ? `Approximate centre · ${details}` : details}</small>
              </button></li>;
            })}</ul></div>}
          </div>
          {search.message && <p className="compact muted" role="status">{search.message}</p>}
          {locationError && <p className="location-alert" role="alert">{locationError}</p>}
          <div className="switch-row">
            <button aria-pressed={tool === "auto"} onClick={() => { setField("mode", "rooftop"); chooseTool("auto"); void findFootprint(site); }}><ScanLine size={16}/> Click roof (auto-snap)</button>
            <button aria-pressed={tool === "boundary"} onClick={() => chooseTool("boundary")}><Shapes size={16}/> Draw roof / land</button>
            <button aria-pressed={fields.mode === "open_land"} onClick={() => { setField("mode", "open_land"); chooseTool(polygon.length ? "pin" : "boundary"); }}><Sun size={16}/> Open land</button>
            <button aria-pressed={labels} onClick={() => { setLabelError(false); setLabels((value) => !value); }}>Road labels</button>
            <LocationButton locating={location.locating} locate={() => { setLocationError(""); location.locate(); }}/>
          </div>
          <div className="map-action-status">
            <p role="status">{measureError || (tool === "boundary" || tool === "obstacle"
              ? `${tool === "boundary" ? "Trace the site boundary" : "Trace the obstacle"} · ${draft.length} of 3 minimum points. Click the map to add a corner.`
              : tool === "edit" ? "Drag a vertex to reshape the boundary." : footprintStatus)}</p>
            {(tool === "boundary" || tool === "obstacle") ? <button type="button" className="button button-dark" disabled={draft.length < 3} onClick={finishShape}>Finish shape</button>
              : null}
          </div>
          <SiteMap {...mapProps}/>
          <div className="map-tools">
            <button onClick={() => chooseTool("pin")} aria-pressed={tool === "pin"}><MapPin size={16}/> Place pin</button>
            <button onClick={() => chooseTool("obstacle")} aria-pressed={tool === "obstacle"} disabled={polygon.length < 3 || obstacles.length >= 30}>Add obstacle</button>
            <button aria-pressed={tool === "edit"} disabled={polygon.length < 3} onClick={() => chooseTool(tool === "edit" ? "pin" : "edit")}>Edit vertices</button>
            {(tool === "boundary" || tool === "obstacle") && <button onClick={() => setDraft(draft.slice(0, -1))} disabled={!draft.length}><Undo2 size={16}/> Undo point</button>}
            {polygon.length > 0 && <button onClick={() => { setPolygon([]); setObstacles([]); setDraft([]); setOsmFootprint(false); chooseTool("pin"); }}><Trash2 size={16}/> Clear</button>}
          </div>
          {tool === "edit" && selectedVertex && activeRing && <div className="vertex-options fields" aria-label="Polygon editor">
            <label>Boundary<select value={selectedVertex.ring} onChange={(event) => setSelectedVertex({ ring: Number(event.target.value), index: 0 })}>
              {editableRings.map((_, i) => <option key={i} value={i}>{i === 0 ? "Site boundary" : `Obstacle ${i}`}</option>)}
            </select></label>
            <label>Vertex<select value={selectedVertex.index} onChange={(event) => setSelectedVertex({ ...selectedVertex, index: Number(event.target.value) })}>
              {activeRing.map((_, i) => <option key={i} value={i}>Vertex {i + 1}</option>)}
            </select></label>
            <div className="map-tools">
              <button disabled={activeRing.length <= 3} onClick={() => deleteVertex(selectedVertex)}>Delete vertex</button>
              {selectedVertex.ring > 0 && <button onClick={() => {
                setObstacles((rings) => rings.filter((_, i) => i !== selectedVertex.ring - 1)); setSelectedVertex({ ring: 0, index: 0 });
              }}>Delete obstacle</button>}
            </div>
          </div>}
          {tool === "pin" && <p className="compact muted">Drag the pin onto your roof or plot, or click the map to place it.</p>}
          {tool === "auto" && <p className="compact muted">Click a building on the map to highlight its footprint.</p>}
          {osmFootprint && <p className="compact muted">Footprint from © OpenStreetMap contributors. Check the outline against the imagery.</p>}
          {gps && <div className="gps-summary" role="status"><strong>GPS accurate to ±{number(Math.ceil(gps.accuracy))} m</strong>
            <span>{gps.accuracy > 100 ? "Desktop or Wi-Fi location may be approximate. Drag the pin onto your exact roof or plot." : "Drag the pin to fine-tune your rooftop location."}</span>
          </div>}
          <p className="compact"><b>{site.name}</b>{site.approximate ? " · Approximate centre" : ""}</p>
          {(site.state || site.pin) && <p className="compact muted">{[site.state, site.pin && `PIN ${site.pin}`].filter(Boolean).join(" · ")}</p>}
          {reverseMessage && <p className="compact muted" role="status">{reverseMessage}</p>}
          {mapError && <p className="compact muted">Some satellite tiles are unavailable. Search and site planning still work.</p>}
          {labels && labelError && <p className="compact muted" role="status">Some road labels are unavailable at this zoom. Try zooming out or toggling Road labels to retry.</p>}
          <p className="compact muted geo-credit">Search and footprint data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a></p>
        </div>
        <div className="panel resource-panel">
          <h3><Sun size={20}/> Site and sunlight</h3>
          <dl className="site-metrics"><div><dt>Usable area</dt><dd>{snapshot === null ? "Unmeasured" : `${number(snapshot * 10.7639, 1)} sq ft`}</dd></div><div><dt>Square metres</dt><dd>{snapshot === null ? "—" : number(snapshot, 1)}</dd></div><div><dt>Acres</dt><dd>{snapshot === null ? "—" : number(snapshot / 4046.86, 5)}</dd></div></dl>
          <p className="compact muted" role="status">{solarBusy ? "Looking up local sunlight…" : solar.source === "PVGIS" ? "Monthly sunlight and output from PVGIS." : "PVGIS unavailable. Showing an illustrative regional profile."}</p>
          <p className="source-chip">{solar.source === "PVGIS" ? "PVGIS · EU Joint Research Centre" : "Illustrative regional sunlight"}</p>
          <details><summary>{solar.source === "PVGIS" ? "Monthly plane-of-array irradiation (kWh/m²)" : "Illustrative monthly horizontal irradiation (kWh/m²)"}</summary><dl className="irradiance">{solar.monthly.map(({ month, irradiation }) => <div key={month}><dt>{month}</dt><dd>{irradiation === null ? "—" : number(irradiation, 1)}</dd></div>)}</dl></details>
        </div>
      </section>
      <section className="estimate-side" aria-label="Sizing and budget">
        <div className="panel settings">
          <h3>System inputs</h3>
          {utilityMatch?.source === "planning" && <p className="compact muted">DISCOM suggested from a planning boundary. Confirm it from your electricity bill.</p>}
          <div className="fields">
            <label>Customer type<select value={fields.segment} onChange={(e) => { applyTariff(site.discomCode, e.target.value as EstimateInput["segment"]); setField("requestedKw", null); }}>{installationSegments.map((item) => <option key={item} value={item}>{segments[item]}</option>)}</select></label>
            <label>DISCOM <span>(confirm from bill)</span><select value={site.discomCode} onChange={(e) => { manualUtility.current = e.target.value; setSite({ ...site, discomCode: e.target.value }); applyTariff(e.target.value); }}><option value="">Choose utility</option>{discoms.map((item) => <option key={item.code} value={item.code}>{item.code} · {item.state}</option>)}</select></label>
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
            {input.delhi && (fields.segment === "residential" || fields.segment === "rwa") && <><label className="check"><input type="checkbox" checked={fields.confirmStateTopUp} onChange={(e) => setField("confirmStateTopUp", e.target.checked)}/> Include eligible Delhi capital subsidy</label>
              {fields.segment === "residential" && <label className="check"><input type="checkbox" checked={Boolean(fields.legacyGbi)} onChange={(e) => setField("legacyGbi", e.target.checked)}/> Model legacy GBI for an existing eligible installation</label>}
              <p className="compact muted"><a href={delhiPolicy} target="_blank" rel="noreferrer">Confirm Delhi policy eligibility</a>. Legacy GBI is separate from the new domestic capital subsidy.</p></>}
            {utility?.stateCap && fields.segment === "residential" ? <><label className="check"><input type="checkbox" checked={fields.confirmStateTopUp} onChange={(e) => setField("confirmStateTopUp", e.target.checked)}/> Include confirmed UP top-up eligibility</label><p className="compact muted">{utility.stateNote} <a href={upPolicy} target="_blank" rel="noreferrer">Read the UP policy</a>.</p></> : null}
          </details>
        </div>
        <div className="kpi-grid">{kpis.map(([label, value]) => <div className="panel kpi" key={label}><small>{label}</small><AnimatePresence initial={false} mode="popLayout"><motion.strong key={value} initial={reduce ? false : { opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }}>{value}</motion.strong></AnimatePresence></div>)}</div>
        <section className="panel bom">
          <h3>Financing and impact</h3>
          <div className="fields">
            <label>Loan years<input type="number" min={1} max={30} value={loanYears} onChange={(event) => setLoanYears(Math.max(1, Math.min(30, Number(event.target.value))))}/></label>
            <label>Annual interest (%)<input type="number" min={0} max={50} value={interest} onChange={(event) => setInterest(Math.max(0, Math.min(50, Number(event.target.value))))}/></label>
          </div>
          <dl>
            <div><dt>Monthly loan payment / current bill</dt><dd>{money(emi)} / {money(fields.bill)}</dd></div>
            <div><dt>Loan payment plus estimated remaining bill</dt><dd>{money(emi + fields.bill - model.savings / 12)}</dd></div>
            {model.firstYearGbi > 0 && <div><dt>Estimated first-year legacy GBI</dt><dd>{money(model.firstYearGbi)}</dd></div>}
            <div><dt>Estimated CO₂ avoided per year</dt><dd>{number(annualCo2, 1)} kg</dd></div>
            <div><dt>Illustrative tree-year equivalent</dt><dd>{number(annualCo2 / 22)}</dd></div>
          </dl>
          <p className="compact muted">Planning assumptions: 0.7 kg CO₂ per kWh displaced and 22 kg absorbed per tree per year. Loan fees are excluded.</p>
          <button className="button button-outline" onClick={() => shareReport(report)}>Share report on WhatsApp</button>
          <LeadActions site={{ ...site, recommendedKw: model.kw, segment: input.segment, bill: input.bill, usableAreaSqft: area ? area.usableSqm * 10.7639 : null }} budget={model.gross} monthlySavings={model.savings / 12}/>
        </section>
        <section className="panel bom">
          <h3>What’s in the installation</h3>
          <dl>{model.bom.map(({ name, amount }) => <div key={name}><dt>{name}</dt><dd>{money(amount)}</dd></div>)}{model.state > 0 && <div><dt>State top-up</dt><dd>{money(model.state)}</dd></div>}
            {(input.segment === "commercial" || input.segment === "industrial") && <><div><dt>Potential first-year tax shield</dt><dd>{money(model.firstYearTaxShield)}</dd></div><div><dt>Potential input tax credit</dt><dd>{money(model.gstCredit)}</dd></div></>}
            <div><dt>Annual generation</dt><dd>{number(model.annualKwh)} kWh</dd></div><div><dt>Average monthly bill savings</dt><dd>{money(model.savings / 12)}</dd></div></dl>
          <button className="button button-dark proposal-button" onClick={openStore} disabled={openingStore || model.kw <= 0}>{openingStore ? "Matching solar cart…" : "Build My Auto-Matched Solar Cart (GIS → Store)"}</button>
          {storeStatus && <p role="alert">{storeStatus} <Link href="/store">Browse store</Link></p>}
          <button className="button button-outline proposal-button" onClick={download} disabled={pdf.busy || model.kw <= 0}><Download size={18}/>{pdf.busy ? "Preparing proposal…" : "Download solar proposal PDF"}</button>
          {pdf.error && <p className="compact" role="alert">{pdf.error}</p>}
        </section>
        <SolarCharts model={model}/>
      </section>
    </div>
  </main>;
  return content;
}
