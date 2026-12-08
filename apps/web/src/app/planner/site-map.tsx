"use client";

import { APIProvider, Map as GoogleMap } from "@vis.gl/react-google-maps";
import L from "leaflet";
import { useEffect, useId, useRef } from "react";
import type { Point } from "@segueprosolar/shared";

export type MapProps = {
  center: Point; pin: Point; polygon: Point[]; obstacles: Point[][]; draft: Point[];
  onSelect: (point: Point) => void; onTileError: () => void; readyGoogle: boolean;
};
const esri = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
const point = (p: Point): L.LatLngTuple => [p.lat, p.lng];
export default function SiteMap(props: MapProps) {
  const { readyGoogle, ...mapProps } = props;
  const key = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
  return key && readyGoogle ? <APIProvider apiKey={key} onError={props.onTileError}><GoogleSatellite {...mapProps}/></APIProvider> : <LeafletSatellite {...mapProps}/>;
}
function LeafletSatellite({ center, pin, polygon, obstacles, draft, onSelect, onTileError }: Omit<MapProps, "readyGoogle">) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const select = useRef(onSelect);
  const tileError = useRef(onTileError);
  const initial = useRef(center);
  useEffect(() => { select.current = onSelect; tileError.current = onTileError; }, [onSelect, onTileError]);
  useEffect(() => {
    const instance = L.map(container.current!, { zoomControl: false, minZoom: 4, scrollWheelZoom: false }).setView(point(initial.current), 17);
    const imagery = L.tileLayer(esri, { maxNativeZoom: 19, maxZoom: 21, attribution: "Tiles &copy; Esri, Maxar, Earthstar Geographics and GIS contributors" });
    imagery.on("tileerror", () => tileError.current());
    imagery.addTo(instance);
    L.control.zoom({ position: "bottomright" }).addTo(instance);
    layer.current = L.layerGroup().addTo(instance);
    instance.on("click", (event: L.LeafletMouseEvent) => select.current({ lat: event.latlng.lat, lng: event.latlng.lng }));
    map.current = instance;
    const observer = new ResizeObserver(() => instance.invalidateSize());
    observer.observe(container.current!);
    return () => { observer.disconnect(); instance.remove(); map.current = null; layer.current = null; };
  }, []);
  useEffect(() => { map.current?.setView([center.lat, center.lng], 17); }, [center.lat, center.lng]);
  useEffect(() => {
    const group = layer.current;
    if (!group) return;
    group.clearLayers();
    L.circleMarker(point(pin), { radius: 8, color: "white", weight: 3, fillColor: "#F59E0B", fillOpacity: 1, interactive: false }).addTo(group);
    if (polygon.length >= 3) L.polygon(polygon.map(point), { color: "#49e5ab", weight: 3, fillOpacity: .25, interactive: false }).addTo(group);
    obstacles.forEach((ring) => L.polygon(ring.map(point), { color: "#fb923c", weight: 2, fillOpacity: .45, interactive: false }).addTo(group));
    if (draft.length > 1) L.polyline(draft.map(point), { color: "#facc15", dashArray: "5 4", interactive: false }).addTo(group);
    draft.forEach((vertex) => L.circleMarker(point(vertex), { radius: 4, color: "#facc15", fillOpacity: 1, interactive: false }).addTo(group));
  }, [pin, polygon, obstacles, draft]);
  return <div ref={container} className="map-canvas" aria-label="Esri satellite map of the selected site"/>;
}
import { useMap } from "@vis.gl/react-google-maps";
function GoogleSatellite({ center, pin, polygon, obstacles, draft, onSelect }: Omit<MapProps, "readyGoogle">) {
  const id = useId();
  return <div className="map-canvas"><GoogleMap id={id} defaultCenter={center} defaultZoom={17} mapTypeId="satellite" gestureHandling="cooperative" clickableIcons={false} streetViewControl={false} fullscreenControl={false}
    onClick={(event) => { if (event.detail.latLng) onSelect(event.detail.latLng); }}>
    <GoogleOverlays id={id} center={center} pin={pin} polygon={polygon} obstacles={obstacles} draft={draft}/>
  </GoogleMap></div>;
}
function GoogleOverlays({ id, center, pin, polygon, obstacles, draft }: Pick<MapProps, "center" | "pin" | "polygon" | "obstacles" | "draft"> & { id: string }) {
  const map = useMap(id);
  useEffect(() => { map?.setCenter({ lat: center.lat, lng: center.lng }); map?.setZoom(17); }, [map, center.lat, center.lng]);
  useEffect(() => {
    if (!map) return;
    const layers: { setMap(map: null): void }[] = [
      new google.maps.Circle({ map, center: pin, radius: 2.4, fillColor: "#F59E0B", fillOpacity: 1, strokeColor: "white", strokeWeight: 2, clickable: false }),
      ...[polygon, ...obstacles].filter((ring) => ring.length > 2).map((ring) => new google.maps.Polygon({ map, paths: ring, fillColor: ring === polygon ? "#14b884" : "#fb923c", fillOpacity: .36, strokeColor: ring === polygon ? "#49e5ab" : "#fb923c", strokeWeight: 3, clickable: false })),
      new google.maps.Polyline({ map, path: draft, strokeColor: "#facc15", strokeWeight: 3, clickable: false }),
      ...draft.map((vertex) => new google.maps.Circle({ map, center: vertex, radius: .8, strokeColor: "#facc15", fillColor: "#facc15", fillOpacity: 1, clickable: false })),
    ];
    return () => layers.forEach((item) => item.setMap(null));
  }, [map, pin, polygon, obstacles, draft]);
  return null;
}
