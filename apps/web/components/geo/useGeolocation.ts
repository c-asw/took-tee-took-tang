"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type GeoStatus = "idle" | "asking" | "granted" | "denied" | "unavailable" | "insecure";

export interface GeoFix {
  lat: number;
  lng: number;
  /** Radius of uncertainty in metres, as reported by the browser. */
  accuracy: number;
  at: number;
}

/** "user" = the person tapped a location button; "auto" = permission was already granted. */
export type GeoSource = "user" | "auto" | "cache";

// One fix per tab, so moving between / and /map does not ask again. Memory only: never persisted.
let lastFix: GeoFix | null = null;
const FRESH_MS = 5 * 60_000;

function freshFix(): GeoFix | null {
  return lastFix && Date.now() - lastFix.at < FRESH_MS ? lastFix : null;
}

/**
 * Real position from the browser. Never prompts on its own: with `auto`, it only reads the position when
 * the permission is already "granted". `locate()` is for an explicit tap and may show the browser prompt.
 * Geolocation needs a secure context (HTTPS or localhost); plain-HTTP IPs report "insecure".
 */
export function useGeolocation({ auto = true }: { auto?: boolean } = {}) {
  const [fix, setFix] = useState<GeoFix | null>(() => freshFix());
  const [status, setStatus] = useState<GeoStatus>(() => (freshFix() ? "granted" : "idle"));
  const [source, setSource] = useState<GeoSource | null>(() => (freshFix() ? "cache" : null));
  const busy = useRef(false);

  const locate = useCallback((origin: "user" | "auto" = "user") => {
    return new Promise<GeoFix | null>((resolve) => {
      if (!window.isSecureContext) {
        if (origin === "user") setStatus("insecure");
        resolve(null);
        return;
      }
      if (!("geolocation" in navigator)) {
        if (origin === "user") setStatus("unavailable");
        resolve(null);
        return;
      }
      if (busy.current) {
        resolve(null);
        return;
      }
      busy.current = true;
      setStatus("asking");
      navigator.geolocation.getCurrentPosition(
        (position) => {
          busy.current = false;
          const next: GeoFix = {
            lat: position.coords.latitude,
            lng: position.coords.longitude,
            accuracy: position.coords.accuracy,
            at: Date.now(),
          };
          lastFix = next;
          setFix(next);
          setSource(origin);
          setStatus("granted");
          resolve(next);
        },
        (error) => {
          busy.current = false;
          setStatus(error.code === error.PERMISSION_DENIED ? "denied" : "unavailable");
          resolve(null);
        },
        { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
      );
    });
  }, []);

  useEffect(() => {
    if (!auto || freshFix() || !window.isSecureContext || !navigator.permissions?.query) return;
    let cancelled = false;
    navigator.permissions
      .query({ name: "geolocation" as PermissionName })
      .then((permission) => {
        if (!cancelled && permission.state === "granted") void locate("auto");
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [auto, locate]);

  return { fix, status, source, locate };
}

/** "±40 ม." / "±1.2 กม." */
export function formatAccuracy(metres: number): string {
  if (metres < 1000) return `±${Math.max(5, Math.round(metres / 5) * 5)} ม.`;
  return `±${(metres / 1000).toFixed(1)} กม.`;
}

/** Above this, the fix is probably network-based and the district guess can be wrong. */
export const COARSE_ACCURACY_M = 1500;
