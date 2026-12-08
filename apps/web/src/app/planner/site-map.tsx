"use client";

import L from "leaflet";
import { useEffect, useRef } from "react";
import type { Point } from "@segueprosolar/shared";

export type Vertex = { ring: number; index: number };
export type GPSFix = { point: Point; accuracy: number };
export type MapProps = {
  center: Point; pin: Point; polygon: Point[]; obstacles: Point[][]; draft: Point[];
  gps: GPSFix | null; labels: boolean; editing: boolean; selectedVertex: Vertex | null;
  onSelect: (point: Point) => void; onPinMove: (point: Point) => void; onTileError: () => void; onLabelError: () => void;
  onVertexSelect: (vertex: Vertex) => void; onVertexMove: (vertex: Vertex, point: Point) => void;
};
const imageryUrl = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
const labelUrls = ["World_Boundaries_and_Places", "World_Transportation"].map(layer => `https://server.arcgisonline.com/ArcGIS/rest/services/Reference/${layer}/MapServer/tile/{z}/{y}/{x}`);
const point = (p: Point): L.LatLngTuple => [p.lat, p.lng];
const pinTitle = "Drag pin onto your exact roof or plot";
function vertexTitle({ ring, index }: Vertex) {
  return ring === 0 ? `Site vertex ${index + 1}` : `Obstacle ${ring} vertex ${index + 1}`;
}
function locations({ polygon, obstacles }: MapProps) {
  return [polygon, ...obstacles].flatMap((ring, r) => ring.map((position, index) => ({ vertex: { ring: r, index }, position })));
}
function shapeSignature({ polygon, obstacles, editing }: MapProps) {
  return editing ? [polygon, ...obstacles].map((ring) => ring.length).join(",") : "";
}
function isSelected(a: Vertex, b: Vertex | null) {
  return a.ring === b?.ring && a.index === b.index;
}

export default function SiteMap(props: MapProps) {

  const { center, pin, polygon, obstacles, draft, gps, labels, selectedVertex } = props;
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const paths = useRef<L.LayerGroup | null>(null);
  const labelLayer = useRef<L.LayerGroup | null>(null);
  const pinMarker = useRef<L.Marker | null>(null);
  const handles = useRef<L.Marker[]>([]);
  const dragVertex = useRef<L.Marker | null>(null);
  const live = useRef(props);
  const signature = shapeSignature(props);
  useEffect(() => { live.current = props; }, [props]);
  useEffect(() => {
    const instance = L.map(container.current!, { zoomControl: false, minZoom: 4, maxZoom: 21, scrollWheelZoom: false })
      .setView(point(live.current.center), 19);
    const imagery = L.tileLayer(imageryUrl, { maxNativeZoom: 19, maxZoom: 21, attribution: "Imagery &copy; Esri, Maxar, Earthstar Geographics and GIS contributors" });
    imagery.on("tileerror", () => live.current.onTileError());
    imagery.addTo(instance);
    const labelsPane = instance.createPane("reference-labels");
    labelsPane.style.zIndex = "450";
    labelsPane.style.pointerEvents = "none";
    labelLayer.current = L.layerGroup(labelUrls.map(url => L.tileLayer(url, { pane: "reference-labels", maxNativeZoom: 19, maxZoom: 21, attribution: "Reference labels &copy; Esri" })
      .on("tileerror", () => live.current.onLabelError())));
    L.control.zoom({ position: "bottomright" }).addTo(instance);
    paths.current = L.layerGroup().addTo(instance);
    const marker = L.marker(point(live.current.pin), {
      icon: L.divIcon({ className: "site-pin", iconSize: [20, 20], iconAnchor: [10, 10] }),
      draggable: true, title: pinTitle, keyboard: true, autoPan: true, zIndexOffset: 1,
    }).addTo(instance);
    marker.on("dragend", () => {
      const { lat, lng } = marker.getLatLng();
      live.current.onPinMove({ lat, lng });
      marker.setLatLng(point(live.current.pin));
    });
    pinMarker.current = marker;
    instance.on("click", (event: L.LeafletMouseEvent) => live.current.onSelect({ lat: event.latlng.lat, lng: event.latlng.lng }));
    map.current = instance;
    const frame = requestAnimationFrame(() => instance.invalidateSize({ pan: false }));
    const observer = new ResizeObserver(() => instance.invalidateSize({ pan: false }));
    observer.observe(container.current!);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      instance.remove();
      map.current = null;
      paths.current = null;
      labelLayer.current = null;
      pinMarker.current = null;
    };
  }, []);
  useEffect(() => {
    const instance = map.current;
    if (!instance) return;
    const current = instance.getCenter();
    if (current.equals(point(center)) && instance.getZoom() === 19) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) instance.setView(point(center), 19);
    else instance.flyTo(point(center), 19, { duration: .8 });
  }, [center]);
  useEffect(() => { pinMarker.current?.setLatLng(point(pin)); }, [pin.lat, pin.lng]);
  useEffect(() => {
    const instance = map.current, layer = labelLayer.current;
    if (!instance || !layer) return;
    if (labels) layer.addTo(instance);
    else layer.remove();
  }, [labels]);
  useEffect(() => {
    const group = paths.current;
    if (!group) return;
    group.clearLayers();
    if (gps) L.circle(point(gps.point), { radius: gps.accuracy, color: "#60a5fa", fillColor: "#60a5fa", fillOpacity: .17, weight: 2, interactive: false }).addTo(group);
    if (polygon.length >= 3) L.polygon(polygon.map(point), { color: "#49e5ab", weight: 3, fillOpacity: .25, interactive: false }).addTo(group);
    obstacles.forEach((ring) => L.polygon(ring.map(point), { color: "#fb923c", weight: 2, fillOpacity: .45, interactive: false }).addTo(group));
    if (draft.length > 1) L.polyline(draft.map(point), { color: "#facc15", dashArray: "5 4", interactive: false }).addTo(group);
    draft.forEach((vertex) => L.circleMarker(point(vertex), { radius: 4, color: "#facc15", fillOpacity: 1, interactive: false }).addTo(group));
  }, [polygon, obstacles, draft, gps]);
  useEffect(() => {
    const instance = map.current;
    if (!instance || !signature) return;
    handles.current = locations(live.current).map(({ vertex, position }) => {
      const marker = L.marker(point(position), {
        icon: L.divIcon({ className: "vertex-pin", iconSize: [13, 13], iconAnchor: [6.5, 6.5] }),
        draggable: true, title: vertexTitle(vertex), keyboard: true, zIndexOffset: 100,
      }).addTo(instance);
      const move = () => {
        const { lat, lng } = marker.getLatLng();
        live.current.onVertexMove(vertex, { lat, lng });
      };
      marker.on("click", () => live.current.onVertexSelect(vertex));
      marker.on("dragstart", () => { dragVertex.current = marker; live.current.onVertexSelect(vertex); });
      marker.on("drag", move);
      marker.on("dragend", () => { move(); dragVertex.current = null; });
      return marker;
    });
    return () => { handles.current.forEach((marker) => marker.remove()); handles.current = []; dragVertex.current = null; };
  }, [signature]);
  useEffect(() => {
    locations(live.current).forEach(({ vertex, position }, i) => {
      const marker = handles.current[i];
      if (!marker) return;
      if (marker !== dragVertex.current) marker.setLatLng(point(position));
      marker.getElement()?.classList.toggle("vertex-pin-selected", isSelected(vertex, selectedVertex));
    });
  }, [polygon, obstacles, selectedVertex, signature]);
  return <div ref={container} className="map-canvas" aria-label="Esri satellite map of the selected site"/>;
}
