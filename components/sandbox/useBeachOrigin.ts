"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import posthog from "posthog-js";
import type { BeachData } from "@/lib/data";

export type Origin = { latitude: number; longitude: number; source: "default" | "approximate" | "device" };

export type BeachOrigin = {
  origin: Origin;
  busy: boolean;
  error: string;
  /** Ask the browser for the precise location. Only ever from a click. */
  locate: () => void;
  /** Record a precise location found elsewhere (the map's locate button). */
  setDevice: (latitude: number, longitude: number) => void;
};

/**
 * Where "near you" is measured from, shared by the nearby list and the
 * phone map's nearest-beach card so the two always agree. Starts from the
 * visitor's approximate (IP) location when the platform supplies one,
 * otherwise the board's default centre.
 */
export function useBeachOrigin(fallbackCenter: [number, number]): BeachOrigin {
  const [origin, setOrigin] = useState<Origin>({ latitude: fallbackCenter[0], longitude: fallbackCenter[1], source: "default" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/map-location", { cache: "no-store", signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((location) => {
        if (location && Number.isFinite(location.latitude) && Number.isFinite(location.longitude)) {
          // Never replace a precise location the reader already shared.
          setOrigin((current) => current.source === "device" ? current : { latitude: location.latitude, longitude: location.longitude, source: "approximate" });
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  // A reader who has already let this site use their location gets the blue
  // dot and the nearby list straight away, without pressing anything. Only
  // when permission is already "granted": asking on page load would throw a
  // permission prompt at every first-time visitor, which browsers discourage
  // and some block outright. Everyone else still has the Center on me button.
  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation || !navigator.permissions?.query) return;
    let cancelled = false;
    navigator.permissions.query({ name: "geolocation" as PermissionName })
      .then((status) => {
        if (cancelled || status.state !== "granted") return;
        navigator.geolocation.getCurrentPosition(
          (position) => { if (!cancelled) setOrigin({ latitude: position.coords.latitude, longitude: position.coords.longitude, source: "device" }); },
          () => {},
          { timeout: 10000, maximumAge: 300000 },
        );
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const locate = useCallback(() => {
    posthog.capture("nearby_beaches_locate_clicked", { board_location: "California" });
    if (!navigator.geolocation) { setError("Location is unavailable in this browser."); return; }
    setBusy(true);
    setError("");
    navigator.geolocation.getCurrentPosition(
      (position) => { setBusy(false); setOrigin({ latitude: position.coords.latitude, longitude: position.coords.longitude, source: "device" }); },
      () => { setBusy(false); setError("Couldn’t access your location."); },
      { timeout: 10000, maximumAge: 300000 },
    );
  }, []);

  const setDevice = useCallback((latitude: number, longitude: number) => {
    setError("");
    setOrigin({ latitude, longitude, source: "device" });
  }, []);

  return { origin, busy, error, locate, setDevice };
}

// Great-circle distance in miles.
export function milesBetween(a: [number, number], b: [number, number]) {
  const rad = Math.PI / 180;
  const dLat = (b[0] - a[0]) * rad;
  const dLon = (b[1] - a[1]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLon / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.sqrt(h));
}

export function formatMiles(miles: number) {
  return miles < 10 ? `${miles.toFixed(1)} mi` : `${Math.round(miles)} mi`;
}

/** The `count` forecast beaches closest to `origin`, nearest first. */
export function useNearestBeaches(beaches: BeachData[], origin: Origin, count: number) {
  return useMemo(() => beaches
    .filter((b) => Number.isFinite(b.latitude) && Number.isFinite(b.longitude))
    .map((beach) => ({ beach, miles: milesBetween([origin.latitude, origin.longitude], [beach.latitude, beach.longitude]) }))
    .sort((a, b) => a.miles - b.miles)
    .slice(0, count), [beaches, origin, count]);
}
