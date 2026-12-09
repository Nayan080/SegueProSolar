import Link from "next/link";
import { MobileNavigation } from "./mobile-navigation";
import { ArrowUpRight, Sun } from "lucide-react";

function MainLinks() {
  return <><Link href="/#journey">How it works</Link><Link href="/dealers">Find dealers</Link><Link href="/store">Solar Store</Link><Link href="/planner" className="button button-dark">Open planner <ArrowUpRight size={16}/></Link></>;
}

export function SiteHeader() {
  return <header className="site-header">
    <div className="wrap nav">
      <Link href="/" className="brand"><span className="logo"><Sun size={21} strokeWidth={2.4}/></span><span>SeguePro<span>Solar</span></span></Link>
      <nav className="desktop-nav" aria-label="Main navigation"><MainLinks/></nav>
      <MobileNavigation><MainLinks/></MobileNavigation>
    </div>
  </header>;
}
export function SiteFooter() {
  return <footer className="site-footer"><div className="wrap footer-inner">
    <Link href="/" className="brand"><span className="logo"><Sun size={20}/></span><span>SeguePro<span>Solar</span></span></Link>
    <p>Solar planning for homes and businesses across India.</p>
    <nav className="footer-nav" aria-label="Footer navigation">
      <div><Link href="/#journey">How it works</Link><Link href="/dealers">Find dealers</Link><Link href="/store">Solar Store</Link><Link href="/planner">Open planner</Link></div>
      <div><Link href="/privacy">Privacy Policy</Link><Link href="/terms">Terms of Service</Link><Link href="/subsidy-disclaimer">Subsidy Disclaimer</Link>{process.env.WHATSAPP_SUPPORT_NUMBER && /^\d{10,15}$/.test(process.env.WHATSAPP_SUPPORT_NUMBER) && <a href={`https://wa.me/${process.env.WHATSAPP_SUPPORT_NUMBER}`}>WhatsApp Support</a>}</div>
    </nav>
  </div></footer>;
}
