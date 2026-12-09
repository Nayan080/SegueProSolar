"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight } from "lucide-react";

const links = [
  { href: "/", label: "Home" },
  { href: "/dealers", label: "Dealers" },
  { href: "/store", label: "Solar Store" },
  { href: "/ai", label: "Solar AI" },
  { href: "/contact", label: "Contact" },
  { href: "/planner", label: "Planner" },
];

export function MainLinks() {
  const pathname = usePathname();
  const visible = links.filter(({ href }) => pathname !== href && (href === "/" || !pathname?.startsWith(href + "/")));

  return <>{visible.map(({ href, label }) => href === "/planner"
    ? <Link key={href} href={href} className="button button-dark">{label} <ArrowUpRight size={16}/></Link>
    : <Link key={href} href={href}>{label}</Link>)}</>;
}
