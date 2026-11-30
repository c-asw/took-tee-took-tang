"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Map as MapLibreMap, Marker } from "maplibre-gl";
import type { MapPoint } from "@/lib/points";
import { buildBangkokStyle, MAP_ATTRIBUTION, tilesUrl } from "./mapStyle";
import { pinSvg, PIN_KIND_LABEL, SOURCE_LABEL } from "./pins";
import "@/styles/map.css";

type MapLibre = typeof import("maplibre-gl");
export type MapStatus = "loading" | "ready" | "unsupported" | "error";

const BANGKOK: [number, number] = [100.523, 13.742];
const BOUNDS: [[number, number], [number, number]] = [
  [100.15, 13.3],
  [101.1, 14.2],
];

let loader: Promise<MapLibre> | null = null;

/** Loads MapLibre and registers the pmtiles:// protocol exactly once per page. */
function loadMapLibre(): Promise<MapLibre> {
  if (!loader) {
    loader = Promise.all([import("maplibre-gl"), import("pmtiles")]).then(([ml, pm]) => {
      const maplibregl = ((ml as unknown as { default?: MapLibre }).default ?? ml) as MapLibre;
      const protocol = new pm.Protocol();
      maplibregl.addProtocol("pmtiles", protocol.tile);
      return maplibregl;
    });
    loader.catch(() => {
      loader = null;
    });
  }
  return loader;
}

function webglAvailable(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") || canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

function reducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function pinLabel(point: MapPoint): string {
  return `${SOURCE_LABEL[point.source]} · ${PIN_KIND_LABEL[point.pinKind]}: ${point.name}`;
}

function markerElement(point: MapPoint): HTMLButtonElement {
  const el = document.createElement("button");
  el.type = "button";
  el.className = `map-pin map-pin--${point.pinKind}${point.isDemo ? " map-pin--demo" : ""}`;
  el.dataset.pointId = point.id;
  el.setAttribute("aria-label", pinLabel(point));
  el.setAttribute("aria-pressed", "false");
  el.innerHTML = `<span class="map-pin__head">${pinSvg(point.pinKind)}</span>${
    point.isDemo ? '<span class="map-pin__tag">สาธิต</span>' : ""
  }`;
  return el;
}

interface MarkerEntry {
  marker: Marker;
  el: HTMLButtonElement;
  key: string;
}

export interface BangkokMapProps {
  mode: "preview" | "interactive";
  points?: MapPoint[];
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  /** [lng, lat] used when there are no points to frame. */
  center?: [number, number];
  zoom?: number;
  userLocation?: { lat: number; lng: number } | null;
  /** Change this to re-frame the map around the current points. */
  fitKey?: string;
  onStatus?: (status: MapStatus) => void;
  /** Rendered over the map frame when WebGL or the tiles are unavailable. */
  fallback?: ReactNode;
  ariaLabel?: string;
  className?: string;
  showAttribution?: boolean;
}

export function BangkokMap({
  mode,
  points = [],
  selectedId = null,
  onSelect,
  center = BANGKOK,
  zoom = 11,
  userLocation = null,
  fitKey,
  onStatus,
  fallback,
  ariaLabel = "แผนที่กรุงเทพฯ",
  className,
  showAttribution = mode === "interactive",
}: BangkokMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const libRef = useRef<MapLibre | null>(null);
  const markersRef = useRef(new Map<string, MarkerEntry>());
  const userMarkerRef = useRef<Marker | null>(null);
  const onSelectRef = useRef(onSelect);
  const onStatusRef = useRef(onStatus);
  const [status, setStatus] = useState<MapStatus>("loading");
  const initialView = useRef({ center, zoom });

  onSelectRef.current = onSelect;
  onStatusRef.current = onStatus;

  useEffect(() => {
    onStatusRef.current?.(status);
  }, [status]);

  // Create the map once.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    if (!webglAvailable()) {
      setStatus("unsupported");
      return;
    }
    let cancelled = false;
    let loaded = false;
    const timeout = window.setTimeout(() => {
      if (!loaded && !cancelled) setStatus("error");
    }, 20_000);

    loadMapLibre()
      .then((maplibregl) => {
        if (cancelled) return;
        libRef.current = maplibregl;
        const interactive = mode === "interactive";
        let map: MapLibreMap;
        try {
          map = new maplibregl.Map({
            container,
            style: buildBangkokStyle(tilesUrl(window.location.origin)),
            center: initialView.current.center,
            zoom: initialView.current.zoom,
            interactive,
            attributionControl: false,
            dragRotate: false,
            pitchWithRotate: false,
            touchPitch: false,
            maxBounds: BOUNDS,
            minZoom: 8,
            maxZoom: 18,
            fadeDuration: 0,
          });
        } catch {
          setStatus("unsupported");
          return;
        }
        mapRef.current = map;
        if (interactive) {
          map.touchZoomRotate.disableRotation();
          map.keyboard.disableRotation();
          map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
        }
        map.getCanvas().setAttribute("aria-label", ariaLabel);
        if (!interactive) map.getCanvas().setAttribute("tabindex", "-1");
        map.on("load", () => {
          loaded = true;
          window.clearTimeout(timeout);
          if (!cancelled) setStatus("ready");
        });
        map.on("error", () => {
          if (!loaded && !cancelled) setStatus("error");
        });
      })
      .catch(() => {
        if (!cancelled) setStatus("error");
      });

    const markers = markersRef.current;
    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
      markers.forEach((entry) => entry.marker.remove());
      markers.clear();
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
      mapRef.current?.remove();
      mapRef.current = null;
    };
    // The map instance is created once; later prop changes are applied by the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync DOM markers with points and the selected id.
  useEffect(() => {
    const map = mapRef.current;
    const maplibregl = libRef.current;
    if (!map || !maplibregl || status !== "ready") return;
    const markers = markersRef.current;
    const nextIds = new Set(points.map((point) => point.id));
    markers.forEach((entry, id) => {
      if (!nextIds.has(id)) {
        entry.marker.remove();
        markers.delete(id);
      }
    });
    for (const point of points) {
      const key = `${point.lat},${point.lng},${point.pinKind},${point.isDemo},${point.name}`;
      let entry = markers.get(point.id);
      if (entry && entry.key !== key) {
        entry.marker.remove();
        markers.delete(point.id);
        entry = undefined;
      }
      if (!entry) {
        const el = markerElement(point);
        el.addEventListener("click", (event) => {
          event.stopPropagation();
          onSelectRef.current?.(point.id);
        });
        const marker = new maplibregl.Marker({ element: el, anchor: "center" })
          .setLngLat([point.lng, point.lat])
          .addTo(map);
        entry = { marker, el, key };
        markers.set(point.id, entry);
      }
      const selected = point.id === selectedId;
      entry.el.classList.toggle("is-selected", selected);
      entry.el.setAttribute("aria-pressed", selected ? "true" : "false");
      const wrapper = entry.marker.getElement();
      wrapper.style.zIndex = selected ? "3" : point.isDemo ? "1" : "2";
    }
  }, [points, selectedId, status]);

  // User location dot.
  useEffect(() => {
    const map = mapRef.current;
    const maplibregl = libRef.current;
    if (!map || !maplibregl || status !== "ready") return;
    userMarkerRef.current?.remove();
    userMarkerRef.current = null;
    if (!userLocation) return;
    const el = document.createElement("span");
    el.className = "map-user";
    el.setAttribute("role", "img");
    el.setAttribute("aria-label", "ตำแหน่งของคุณ");
    userMarkerRef.current = new maplibregl.Marker({ element: el })
      .setLngLat([userLocation.lng, userLocation.lat])
      .addTo(map);
    // Above every pin, but never steals a tap meant for the pin underneath.
    const wrapper = userMarkerRef.current.getElement();
    wrapper.style.zIndex = "5";
    wrapper.style.pointerEvents = "none";
  }, [userLocation, status]);

  // Frame the current points whenever fitKey changes.
  useEffect(() => {
    const map = mapRef.current;
    const maplibregl = libRef.current;
    if (!map || !maplibregl || status !== "ready") return;
    const duration = reducedMotion() ? 0 : 500;
    const coords: [number, number][] = points.map((point) => [point.lng, point.lat]);
    if (userLocation) coords.push([userLocation.lng, userLocation.lat]);
    if (coords.length === 0) {
      map.jumpTo({ center, zoom });
    } else if (coords.length === 1) {
      map.easeTo({ center: coords[0], zoom: 14.5, duration });
    } else {
      const bounds = new maplibregl.LngLatBounds(coords[0], coords[0]);
      coords.forEach((coord) => bounds.extend(coord));
      // Extra room on the right for the zoom buttons and at the bottom for the credit line.
      map.fitBounds(bounds, { padding: { top: 48, left: 40, right: 72, bottom: 64 }, maxZoom: 15, duration });
    }
    // Only re-frame on explicit fitKey changes, not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey, status]);

  // Keep the selected pin in view.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || status !== "ready" || !selectedId) return;
    const point = points.find((entry) => entry.id === selectedId);
    if (!point) return;
    if (!map.getBounds().contains([point.lng, point.lat])) {
      map.easeTo({ center: [point.lng, point.lat], duration: reducedMotion() ? 0 : 400 });
    }
  }, [selectedId, points, status]);

  const failed = status === "unsupported" || status === "error";

  return (
    <div
      className={["bkk-map", `bkk-map--${mode}`, className].filter(Boolean).join(" ")}
      data-map-state={status}
      role={mode === "interactive" ? "region" : undefined}
      aria-label={mode === "interactive" ? ariaLabel : undefined}
    >
      <div ref={containerRef} className="bkk-map__canvas" aria-hidden={mode === "preview" ? true : undefined} />
      {showAttribution && !failed && <p className="bkk-map__credit">{MAP_ATTRIBUTION}</p>}
      {failed && fallback}
    </div>
  );
}
