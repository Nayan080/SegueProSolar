import Link from "next/link";
import { pageMetadata } from "../seo";

export const metadata = pageMetadata("About Our Solar Planning Platform", "Learn how SegueProSolar helps households and businesses plan rooftop solar in Delhi and India.", "/about");

export default function About() {
  return <main className="wrap workspace reading-page"><h1>About SegueProSolar</h1>
    <p>We help homes, housing societies and businesses plan solar installations in Delhi and across India.</p>
    <h2>How the estimates work</h2><p>Start with a roof or plot, add your electricity bill and utility, and compare system sizes, indicative costs and local installers. Confirm site conditions, equipment and eligibility with your utility and installer before ordering.</p>
    <div className="store-tabs"><Link className="button button-dark" href="/planner">Open planner</Link><Link className="button button-outline" href="/contact">Contact us</Link></div>
  </main>;
}
