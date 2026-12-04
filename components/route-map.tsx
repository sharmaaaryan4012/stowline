"use client";

import "maplibre-gl/dist/maplibre-gl.css";

import maplibregl from "maplibre-gl";
import { memo, useEffect, useRef, useState } from "react";

import type { Model } from "@/lib/model";
import { ACCENT, INK, stopColor } from "@/lib/palette";

const STYLE_URL = "https://tiles.openfreemap.org/styles/positron";

function markerEl(text: string, bg: string, selected: boolean, label: string, onClick?: () => void) {
  const el = document.createElement(onClick ? "button" : "div");
  el.setAttribute("aria-label", label);
  el.title = label;
  if (onClick) {
    (el as HTMLButtonElement).type = "button";
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      onClick();
    });
  }
  // A 44 px transparent hit area around the 26 px marker, so it is easy to tap.
  Object.assign(el.style, {
    width: "44px",
    height: "44px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    background: "transparent",
    border: "0",
    padding: "0",
    cursor: onClick ? "pointer" : "default",
  });
  const face = document.createElement("span");
  face.textContent = text;
  face.setAttribute("aria-hidden", "true");
  Object.assign(face.style, {
    width: "26px",
    height: "26px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    background: bg,
    color: "#f1eee7",
    font: "500 11px var(--font-plex-mono), ui-monospace, monospace",
    border: selected ? `2px solid ${ACCENT}` : "1px solid #f1eee7",
    outline: selected ? `2px solid #f1eee7` : "none",
    borderRadius: "2px",
  });
  el.appendChild(face);
  return el;
}

export const RouteMap = memo(function RouteMap({
  model,
  selectedStop,
  onSelect,
}: {
  model: Model;
  selectedStop: string | null;
  onSelect: (id: string | null) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const markers = useRef<maplibregl.Marker[]>([]);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  // Create the map once.
  useEffect(() => {
    if (!container.current) return;
    const m = new maplibregl.Map({
      container: container.current,
      style: STYLE_URL,
      center: [model.day.depot.lng, model.day.depot.lat],
      zoom: 8.5,
      attributionControl: { compact: true },
      cooperativeGestures: true,
    });
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    m.on("load", () => setReady(true));
    m.on("error", () => {
      if (!m.isStyleLoaded()) setFailed(true);
    });
    map.current = m;

    // One-finger panning when the map fills the screen; two-finger (cooperative) when the page scrolls.
    const mq = window.matchMedia("(min-width: 1024px)");
    const setGestures = () => (mq.matches ? m.cooperativeGestures.enable() : m.cooperativeGestures.disable());
    setGestures();
    mq.addEventListener("change", setGestures);

    // The map lives in a tab under 1024 px: resize and re-fit when its panel appears or changes size.
    let lastW = container.current.clientWidth;
    const ro = new ResizeObserver(([entry]) => {
      const w = entry.contentRect.width;
      m.resize();
      if (lastW === 0 && w > 0) m.fire("stowline:refit");
      lastW = w;
    });
    ro.observe(container.current);

    return () => {
      mq.removeEventListener("change", setGestures);
      ro.disconnect();
      m.remove();
      map.current = null;
      setReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Route line and bounds for this day.
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const data: GeoJSON.Feature<GeoJSON.LineString> = {
      type: "Feature",
      properties: {},
      geometry: { type: "LineString", coordinates: model.route.geometry },
    };
    const src = m.getSource("route") as maplibregl.GeoJSONSource | undefined;
    if (src) src.setData(data);
    else {
      m.addSource("route", { type: "geojson", data });
      m.addLayer({
        id: "route-line",
        type: "line",
        source: "route",
        layout: { "line-join": "round", "line-cap": "round" },
        paint: { "line-color": INK, "line-width": 2.5, "line-opacity": 0.85 },
      });
    }
    m.setPaintProperty("route-line", "line-dasharray", model.route.source === "approximate" ? [2, 2] : [1, 0]);
    const b = new maplibregl.LngLatBounds();
    for (const c of model.route.geometry) b.extend(c);
    b.extend([model.day.depot.lng, model.day.depot.lat]);
    const fit = () => m.getContainer().clientWidth > 0 && m.fitBounds(b, { padding: 36, duration: 0, maxZoom: 11 });
    fit();
    m.on("stowline:refit", fit);
    return () => {
      m.off("stowline:refit", fit);
    };
  }, [model, ready]);

  // Markers (rebuilt when selection changes; there are at most 11).
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    for (const mk of markers.current) mk.remove();
    markers.current = [];
    const d = model.day.depot;
    markers.current.push(new maplibregl.Marker({ element: markerEl("DC", INK, false, d.label) }).setLngLat([d.lng, d.lat]).addTo(m));
    model.stops.forEach((s, i) => {
      const el = markerEl(String(i + 1), stopColor(i), selectedStop === s.id, `Stop ${i + 1}: ${s.label}`, () => onSelect(s.id));
      markers.current.push(new maplibregl.Marker({ element: el }).setLngLat([s.lng, s.lat]).addTo(m));
    });
  }, [model, ready, selectedStop, onSelect]);

  return (
    <div className="relative h-full w-full">
      <div ref={container} className="h-full w-full" />
      {!ready && !failed ? <div className="skeleton absolute inset-0" role="status" aria-label="Loading map tiles" /> : null}
      {failed ? (
        <p className="absolute inset-0 flex items-center justify-center bg-paper-2 p-4 text-center text-sm text-ink-2" role="alert">
          Map tiles could not be loaded. The route order and load plan are unaffected.
        </p>
      ) : null}
    </div>
  );
});
