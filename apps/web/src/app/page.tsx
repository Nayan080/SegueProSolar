"use client";

import { VendorCheck } from "./vendor-check";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowRight, ArrowUpRight, BadgeCheck, ChevronRight, FileText, IndianRupee, MapPin, ScanLine, Search, ShieldCheck, Sun, UsersRound, Zap } from "lucide-react";
import { animate, motion, useInView, useReducedMotion, useScroll, useSpring } from "motion/react";
import { invalidPinQuery, defaultInputs, discoms, estimate, fallbackSolar, knownPlace, money, number, presets, subsidySource } from "@segueprosolar/shared";
import { LocationButton, useCurrentLocation } from "./current-location";

const steps = [
  { title: "Pin your roof or land", text: "Search by city, street address or PIN code, then drop a pin at the installation site.", icon: MapPin },
  { title: "Inspect from above", text: "Scan a supported rooftop or trace the usable perimeter yourself. Mark trees, tanks and other space you need to leave clear.", icon: ScanLine },
  { title: "Find the right system size", text: "See how much capacity fits and how many units it could generate, using local sunlight and your electricity bill.", icon: Sun },
  { title: "Work out the real cost", text: "See equipment and installation costs, estimate PM Surya Ghar support and project how long your savings take to cover the outlay.", icon: IndianRupee },
  { title: "Compare solar installers", text: "Shortlist nearby installers and national EPCs. Compare budget, distance, listing source and the terms you need to confirm.", icon: UsersRound },
  { title: "Take your plan with you", text: "Download a proposal with the measured site, system size, cost breakdown, savings forecast and your top dealer matches.", icon: FileText },
];

function StepVisual({ index }: { index: number }) {
  const values = [54, 67, 78, 90, 84, 65, 50, 55, 69, 75, 62, 52];
  if (index < 2) return <div className={`journey-visual mini-map map-example-${index}`}>
    <img src="/solar-rooftop.png" alt="" loading="lazy"/>
    {index === 0 ? <span className="sample-pin"><MapPin size={30}/></span> : <span className="sample-roof"><i/></span>}
    <span className="visual-caption">{index === 0 ? "Ghaziabad · 201001" : "Usable rooftop · 310 sq ft"}</span>
  </div>;
  if (index === 2) return <div className="journey-visual numbers-visual"><span className="visual-overline"><Sun size={17}/> Annual generation</span><strong>4,200 <small>kWh</small></strong><div className="mini-bars">{values.map((h, i) => <motion.i key={i} style={{ height: `${h}%` }} />)}</div></div>;
  if (index === 3) return <div className="journey-visual numbers-visual"><span className="visual-overline"><IndianRupee size={17}/> 3 kW rooftop example</span><div className="mini-budget"><span>Turnkey cost</span><b>₹1,80,000</b><span>Central subsidy</span><b className="green">−₹78,000</b><span>Net outlay</span><b>₹1,02,000</b></div></div>;
  if (index === 4) return <div className="journey-visual numbers-visual"><span className="visual-overline"><UsersRound size={17}/> Compare installer options</span><div className="mini-dealer"><span>Regional installer</span><b>₹60/Wp</b><small>Local service · Listing available</small></div><div className="mini-dealer"><span>National EPC</span><b>₹65/Wp</b><small>Multi-city network · Request terms</small></div></div>;
  return <div className="journey-visual numbers-visual mini-document"><FileText size={37}/><strong>Solar proposal</strong><div><i/><i/><i/></div><span>Site plan · Budget · 25-year outlook</span></div>;
}

function Stat({ icon: Icon, target, format, label }: { icon: typeof Sun; target: number; format: (amount: number) => string; label: string }) {
  const element = useRef<HTMLDivElement>(null);
  const visible = useInView(element, { once: true });
  const reduce = useReducedMotion();
  const [value, setValue] = useState<number | null>(null);
  useEffect(() => {
    if (reduce || !visible) return;
    const animation = animate(0, target, { duration: .85, onUpdate: setValue });
    return () => animation.stop();
  }, [visible, target, reduce]);
  return <div className="stat" ref={element}><span><Icon size={23}/></span><div><strong>{format(value ?? target)}</strong><small>{label}</small></div></div>;
}

export default function Home() {
  const [query, setQuery] = useState("");
  const [locationError, setLocationError] = useState("");
  const searchInput = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const location = useCurrentLocation(({ point, accuracy }) => {
    const params = new URLSearchParams({ lat: String(point.lat), lng: String(point.lng), source: "gps" });
    if (accuracy !== null) params.set("accuracy", String(accuracy));
    router.push(`/planner?${params}`);
  }, (message) => {
    setLocationError(message);
    searchInput.current?.focus();
  });
  const [active, setActive] = useState(0);
  const target = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target, offset: ["start 80%", "end 75%"] });
  const tracing = useSpring(scrollYProgress, { stiffness: 110, damping: 28 });
  const reduce = useReducedMotion();
  const preset = presets[active];
  const rate = discoms.find((entry) => entry.code === knownPlace(preset.city)?.discomCode);
  const model = estimate({ ...defaultInputs, segment: preset.segment, requestedKw: preset.kw, bill: preset.bill, tariff: (active === 0 ? rate?.homeRate : rate?.businessRate) ?? 7 }, fallbackSolar());
  return <main>
    <section className="hero">
      <div className="hero-shade"/>
      <div className="wrap hero-content">
        <motion.div initial={reduce ? false : { y: 14 }} animate={{ y: 0 }} transition={{ duration: .55 }}>
          <span className="eyebrow light"><span/> SOLAR PLANNING FOR INDIA</span>
          <h1>See what your roof<br className="hero-break"/> can <em>give back.</em></h1>
          <p>Measure your site from above, estimate your solar savings, and compare installers before you commit.</p>
          <div className="hero-location-row"><form className="hero-search" action="/planner" onSubmit={event => {
            if (!invalidPinQuery(query)) return;
            event.preventDefault();
            setLocationError("Enter a six-digit Indian PIN code beginning with 1–9.");
            searchInput.current?.focus();
          }}>
            <Search size={21}/>
            <input ref={searchInput} aria-label="Enter your Indian city, address, or PIN code" name="q" value={query} onChange={(e) => { setQuery(e.target.value); setLocationError(""); }} placeholder="Enter your city, address or PIN code" maxLength={180}/>
            <button className="button button-amber">Start planning <ArrowRight size={18}/></button>
          </form><LocationButton variant="hero-location" locating={location.locating} locate={() => { setLocationError(""); location.locate(); }}/></div>
          {locationError && <p className="location-alert" role="alert">{locationError}</p>}
          <div className="quick-cities"><span>Try</span>{["New Delhi", "Ghaziabad", "Pune"].map((city) => <Link href={`/planner?q=${city}`} key={city}>{city}<ChevronRight size={13}/></Link>)}</div>
        </motion.div>
        <a href="#journey" className="hero-scroll" aria-label="Explore the solar planning journey"><ArrowDown size={19}/></a>
      </div>
    </section>
    <section className="stats-strip"><div className="wrap stats">
      <Stat icon={IndianRupee} target={78000} format={money} label="Maximum central home subsidy"/>
      <Stat icon={Zap} target={4} format={(value) => `~${number(Math.max(1, Math.round(value) - 1))}–${number(Math.max(2, Math.round(value)))} yr`} label="Illustrative home payback"/>
      <Stat icon={ShieldCheck} target={25} format={(value) => `${number(value)} yr`} label="Planning horizon"/>
    </div></section>
    <section className="wrap journey" id="journey">
      <div className="section-intro"><span className="eyebrow"><span/> YOUR SOLAR JOURNEY</span><h2>How your solar plant<br/> comes to life</h2><p>From the first pin on the map to a plan you can share.</p></div>
      <div className="journey-track" ref={target}>
        <svg className="sunlight" viewBox="0 0 32 600" preserveAspectRatio="none" aria-hidden="true">
          <path d="M16 0 C40 50 -8 60 16 100 S40 160 16 200 S-8 260 16 300 S40 360 16 400 S-8 460 16 500 S40 560 16 600" fill="none" stroke="#e8e8dc" strokeWidth="2"/>
          <motion.path style={reduce ? undefined : { pathLength: tracing }} d="M16 0 C40 50 -8 60 16 100 S40 160 16 200 S-8 260 16 300 S40 360 16 400 S-8 460 16 500 S40 560 16 600" fill="none" stroke="#F59E0B" strokeWidth="2.5"/>
        </svg>
        {steps.map(({ title, text, icon: Icon }, index) => <motion.article key={title} className="journey-row" initial={reduce ? false : { opacity: .75, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: .19 }} transition={{ duration: .45 }}>
          <div className="journey-copy"><span className="step-icon"><Icon size={21}/></span><h3>{title}</h3><p>{text}</p>{index === 5 && <Link href="/planner" className="text-link">Open solar planner <ArrowUpRight size={16}/></Link>}</div>
          <StepVisual index={index}/>
        </motion.article>)}
      </div>
    </section>
    <section className="preview-section"><div className="wrap preview-grid">
      <div><span className="eyebrow light"><span/> TRY A SITE</span><h2>Run the numbers.</h2><p>Start with a scenario, then adjust the site, tariff and equipment for your project.</p><div className="preset-buttons">{presets.map((item, i) => <button key={item.city} className={active === i ? "selected" : ""} onClick={() => setActive(i)} aria-pressed={active === i}>{item.label} · {item.city}</button>)}</div></div>
      <div className="preview-card"><div className="preview-title"><MapPin size={17}/>{preset.city} <span>{preset.kw} kW</span></div><dl>
        <div><dt>Installation budget</dt><dd>{money(model.gross)}</dd></div>
        <div><dt>Central subsidy</dt><dd className="green">{money(model.central)}</dd></div>
        <div><dt>Projected payback</dt><dd>{model.payback?.toFixed(1) ?? "—"} yr</dd></div>
      </dl><Link href={`/planner?preset=${active}`} className="button button-amber">Use this scenario <ArrowRight size={17}/></Link></div>
    </div></section>
    <section className="wrap trust"><BadgeCheck size={30}/><div><h2>Know what goes into the estimate</h2><p>PM Surya Ghar support depends on the household, installation and equipment. Use the official programme to confirm eligibility and approved vendors.</p></div><a href={subsidySource} target="_blank" rel="noreferrer" className="text-link">Read programme details <ArrowUpRight size={17}/></a></section>
    <div className="wrap home-vendor"><VendorCheck/></div>
  </main>;
}
