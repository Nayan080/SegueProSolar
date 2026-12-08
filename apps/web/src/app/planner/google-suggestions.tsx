"use client";

import { useMapsLibrary } from "@vis.gl/react-google-maps";
import { useEffect, useRef, useState } from "react";
import { inferIndianDiscom, isIndiaPoint } from "@segueprosolar/shared";
import type { IndiaAddress, Site } from "@segueprosolar/shared";

export function GoogleSuggestions({ query, onSelect, onError }: { query: string; onSelect: (site: Site) => void; onError: () => void }) {
  const places = useMapsLibrary("places");
  const token = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const selecting = useRef(false);
  const [suggestions, setSuggestions] = useState<google.maps.places.PlacePrediction[]>([]);
  useEffect(() => {
    setSuggestions([]);
    if (!places || !places.AutocompleteSuggestion || query.trim().length < 3) return;
    let active = true;
    const wait = window.setTimeout(async () => {
      try {
        token.current ??= new places.AutocompleteSessionToken();
        const result = await places.AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: query.trim(), includedRegionCodes: ["in"], sessionToken: token.current,
        });
        if (active && !selecting.current) setSuggestions(result.suggestions.flatMap((suggestion) => suggestion.placePrediction ? [suggestion.placePrediction] : []).slice(0, 5));
      } catch { /* Submitted address search remains available. */ }
    }, 320);
    return () => { active = false; window.clearTimeout(wait); };
  }, [places, query]);

  async function choose(prediction: google.maps.places.PlacePrediction) {
    selecting.current = true;
    setSuggestions([]);
    const place = prediction.toPlace();
    try {
      await place.fetchFields({ fields: ["location", "formattedAddress", "displayName", "addressComponents"] });
      const point = place.location?.toJSON();
      const part = (type: string) => place.addressComponents?.find(({ types }) => types.includes(type));
      if (!point || !isIndiaPoint(point) || (part("country") && part("country")?.shortText !== "IN")) throw new Error();
      const component = (type: string) => part(type)?.longText ?? undefined;
      const address: IndiaAddress = {
        locality: component("sublocality_level_1") ?? component("sublocality"),
        city: component("locality"),
        district: component("administrative_area_level_3") ?? component("administrative_area_level_2"),
        state: component("administrative_area_level_1"), pin: component("postal_code"),
      };
      onSelect({ ...address, ...point, name: place.formattedAddress ?? prediction.text.toString(),
        city: address.city ?? address.district ?? place.displayName ?? "India", discomCode: inferIndianDiscom(address) });
    } catch { onError(); }
    finally { selecting.current = false; token.current = null; }
  }

  if (!suggestions.length) return null;
  return <div className="location-results">
    <ul className="results-list" aria-label="Google Places suggestions">
      {suggestions.map((suggestion) => <li key={suggestion.placeId}><button type="button" onClick={() => { void choose(suggestion); }}>
        <strong>{suggestion.mainText?.toString() ?? suggestion.text.toString()}</strong>
        {suggestion.secondaryText && <small>{suggestion.secondaryText.toString()}</small>}
      </button></li>)}
    </ul>
    <p className="geo-credit compact muted">Suggestions from Google Maps</p>
  </div>;
}
