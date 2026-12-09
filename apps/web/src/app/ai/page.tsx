import { pageMetadata } from "../seo";
import Studio from "./studio";

export const metadata = pageMetadata("Solar AI Studio", "Scan an Indian electricity bill, audit a rooftop solar quote, compare options, or look up sourced solar policy.", "/ai");

export default function AiPage() {
  return <main className="wrap workspace ai-workspace">
    <header className="ai-intro"><p className="eyebrow">SEGUEPROSOLAR</p><h1>Solar AI Studio</h1>
      <p>Read a bill, check a quote or ask about your solar options. Estimates use the same calculator as the GIS planner.</p>
    </header>
    <Studio/>
  </main>;
}
