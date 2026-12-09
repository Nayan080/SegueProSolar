"use client";

import { useRef } from "react";
import type { ReactNode } from "react";

export function MobileNavigation({ children }: { children: ReactNode }) {
  const details = useRef<HTMLDetailsElement>(null);
  const summary = useRef<HTMLElement>(null);
  function close(restoreFocus = false) {
    if (details.current) details.current.open = false;
    if (restoreFocus) summary.current?.focus();
  }

  return <details ref={details} className="mobile-nav" onKeyDown={event => {
    if (event.key === "Escape" && details.current?.open) {
      event.preventDefault();
      close(true);
    }
  }}>
    <summary ref={summary}>Menu</summary>
    <nav aria-label="Mobile navigation" onClick={event => {
      if (event.target instanceof Element && event.target.closest("a")) close();
    }}>{children}</nav>
  </details>;
}
