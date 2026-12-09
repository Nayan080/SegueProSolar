import Link from "next/link";

export function BrandMark({ size = 36 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
    <rect width="64" height="64" rx="14" fill="#0B3B3C"/>
    <path d="M20 29a12 12 0 0 1 24 0M32 10v4M16 16l3 3M48 16l-3 3M12 28h4m32 0h4" stroke="#F59E0B" strokeWidth="3" fill="none" strokeLinecap="round"/>
    <path d="M17 35h30l7 17H10zM25 35l-2 17m16-17 2 17M14 43h36" stroke="#E9FAEB" strokeWidth="2.8" fill="none" strokeLinejoin="round"/>
  </svg>;
}

export function BrandLogo({ href = "/" }: { href?: string }) {
  return <Link href={href} className="brand"><BrandMark/><span>SeguePro<span>Solar</span></span></Link>;
}
