import Link from "next/link";
import { ArrowUpRight, Sun } from "lucide-react";

export function SiteHeader() {
  return <header className="site-header">
    <div className="wrap nav">
      <Link href="/" className="brand"><span className="logo"><Sun size={21} strokeWidth={2.4}/></span><span>SeguePro<span>Solar</span></span></Link>
      <nav aria-label="Main navigation">
        <Link href="/#journey">How it works</Link>
        <Link href="/dealers">Find dealers</Link>
        <Link href="/planner" className="button button-dark nav-cta">Open planner <ArrowUpRight size={16}/></Link>
      </nav>
    </div>
  </header>;
}
export function SiteFooter() {
  return <footer className="site-footer"><div className="wrap footer-inner">
    <Link href="/" className="brand"><span className="logo"><Sun size={20}/></span><span>SeguePro<span>Solar</span></span></Link>
    <p>Solar planning for homes and businesses across India.</p>
    <Link href="/planner">Plan a site <ArrowUpRight size={15}/></Link>
  </div></footer>;
}
