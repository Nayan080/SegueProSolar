import Link from "next/link";
import { BrandLogo } from "./brand-logo";

export default function NotFound() {
  return <main className="wrap workspace reading-page"><BrandLogo/><h1>Page not found</h1>
    <p>The address may have changed. Continue planning, shopping, or comparing installers.</p>
    <div className="store-tabs"><Link href="/planner" className="button button-dark">Open planner</Link><Link href="/store" className="button button-outline">Solar Store</Link><Link href="/dealers" className="button button-outline">Find dealers</Link></div>
  </main>;
}
