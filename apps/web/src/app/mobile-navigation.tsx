"use client";

import { useRef } from "react";
import type { ReactNode } from "react";
import { Menu, X } from "lucide-react";
import { BrandLogo } from "./brand-logo";

export function MobileNavigation({ children }: { children: ReactNode }) {
  const drawer = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  return <div className="mobile-nav">
    <button ref={trigger} className="button button-outline" type="button" aria-label="Open navigation menu"
      aria-haspopup="dialog" onClick={() => drawer.current?.showModal()}><Menu size={20}/></button>
    <dialog ref={drawer} className="navigation-drawer" aria-label="Navigation menu"
      onClose={() => trigger.current?.focus()} onClick={event => { if (event.target === event.currentTarget) drawer.current?.close(); }}>
      <div className="navigation-drawer-content" onClick={event => {
        if (event.target instanceof Element && event.target.closest("a")) drawer.current?.close();
      }}>
        <div className="dialog-heading"><BrandLogo/><button className="button button-outline" type="button" aria-label="Close navigation menu"
          onClick={() => drawer.current?.close()}><X size={20}/></button></div>
        <nav aria-label="Mobile navigation">{children}</nav>
      </div>
    </dialog>
  </div>;
}
