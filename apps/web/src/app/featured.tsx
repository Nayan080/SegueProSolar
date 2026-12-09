"use client";
import { useEffect } from "react";

export function trackFeatured(id: string, surface: "store" | "dealers", event: "impression" | "click") {
  void fetch("/api/analytics/sponsored-event", { method: "POST", keepalive: true,
    headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, surface, event }) }).catch(() => {});
}

export function Featured({ id, surface, children }: { id: string; surface: "store" | "dealers"; children: React.ReactNode }) {
  useEffect(() => { trackFeatured(id, surface, "impression"); }, [id, surface]);
  return <aside className="panel"><strong>Featured · Sponsored</strong><div>{children}</div></aside>;
}
