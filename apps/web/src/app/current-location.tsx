"use client";

import { LocateFixed } from "lucide-react";
import { useRef, useState } from "react";
import { isIndiaPoint } from "@segueprosolar/shared";
import type { Point } from "@segueprosolar/shared";

export type LocationFix = { point: Point; accuracy: number | null };

export function useCurrentLocation(onLocated: (fix: LocationFix) => void, onError: (message: string) => void) {
  const [locating, setLocating] = useState(false);
  const pending = useRef(false);
  return {
    locating,
    locate() {
      if (pending.current) return;
      if (!window.isSecureContext) {
        onError("Current location needs HTTPS or localhost. You can search for an address or PIN instead.");
        return;
      }
      if (!navigator.geolocation) {
        onError("This browser does not provide current location. Search for an address or PIN instead.");
        return;
      }
      pending.current = true;
      setLocating(true);
      const finish = () => { pending.current = false; setLocating(false); };
      navigator.geolocation.getCurrentPosition(({ coords }) => {
        finish();
        const point = { lat: coords.latitude, lng: coords.longitude };
        if (!isIndiaPoint(point)) { onError("This planner covers India. Search for an Indian address or PIN."); return; }
        onLocated({ point, accuracy: Number.isFinite(coords.accuracy) && coords.accuracy >= 0 ? coords.accuracy : null });
      }, (error) => {
        finish();
        const messages: Record<number, string> = {
          1: "Location permission was denied. Allow location in your browser settings or search for an address or PIN.",
          2: "Your device could not determine its location. Search for an address or PIN, or try again.",
          3: "Getting your location timed out. Search for an address or PIN, or try again.",
        };
        onError(messages[error.code] ?? "Current location is unavailable. Search for an address or PIN.");
      }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 });
    },
  };
}

export function LocationButton({ locating, locate, variant = "" }: { locating: boolean; locate: () => void; variant?: string }) {
  return <button type="button" className={`location-button ${variant}`} disabled={locating} onClick={locate} aria-busy={locating}>
    <LocateFixed className={locating ? "location-pulse" : ""} size={17}/>
    {locating ? "Finding your location…" : "Use My Current Location"}
  </button>;
}
