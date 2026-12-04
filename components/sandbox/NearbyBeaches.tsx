"use client";

import { useEffect, useMemo, useState } from "react";
import posthog from "posthog-js";
import { LoaderCircle, MapPin } from "lucide-react";
import { STATUS_BAND, type BeachData } from "@/lib/data";
import s from "./NearbyBeaches.module.css";

type Origin = { latitude: number; longitude: number; source: "default" | "approximate" | "device" };

const COUNT = 5;

// Great-circle distance in miles.
function milesBetween(a: [number, number], b: [number, number]) {
  const rad = Math.PI / 180;
  const dLat = (b[0] - a[0]) * rad;
  const dLon = (b[1] - a[1]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLon / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.sqrt(h));
}

function formatMiles(miles: number) {
  return miles < 10 ? `${miles.toFixed(1)} mi away` : `${Math.round(miles)} mi away`;
}

// The same rounding as the map dots and the beach page, so the three agree.
function percent(probability: number) {
  return Math.round(Math.max(0, Math.min(1, probability)) * 100);
}

function toneClass(status: BeachData["status"]) {
  if (status === "Not recommended") return s.high;
  if (status === "Slightly elevated") return s.moderate;
  return s.low;
}

/**
 * The five forecast beaches closest to the reader. Starts from the visitor's
 * approximate (IP) location when the platform supplies one, otherwise the
 * board's default centre; the browser's precise location is only asked for
 * when the reader presses the button.
 */
export default function NearbyBeaches({ beaches, fallbackCenter, counties, onSelect }: {
  beaches: BeachData[];
  fallbackCenter: [number, number];
  /** Station code to county name, e.g. "Los Angeles County". */
  counties: ReadonlyMap<string, string>;
  onSelect: (code: string) => void;
}) {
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

  const nearest = useMemo(() => beaches
    .filter((b) => Number.isFinite(b.latitude) && Number.isFinite(b.longitude))
    .map((beach) => ({ beach, miles: milesBetween([origin.latitude, origin.longitude], [beach.latitude, beach.longitude]) }))
    .sort((a, b) => a.miles - b.miles)
    .slice(0, COUNT), [beaches, origin]);

  const locate = () => {
    posthog.capture("nearby_beaches_locate_clicked", { board_location: "California" });
    if (!navigator.geolocation) { setError("Location is unavailable in this browser."); return; }
    setBusy(true);
    setError("");
    navigator.geolocation.getCurrentPosition(
      (position) => { setBusy(false); setOrigin({ latitude: position.coords.latitude, longitude: position.coords.longitude, source: "device" }); },
      () => { setBusy(false); setError("Couldn’t access your location."); },
      { timeout: 10000, maximumAge: 300000 },
    );
  };

  const place = origin.source === "default" ? "South Bay, Los Angeles" : nearest[0] ? `Near ${nearest[0].beach.name}` : "Near you";

  return (
    <section className={s.root} aria-labelledby="nearby-heading">
      <div className={s.heading}>
        <h2 id="nearby-heading">Beaches near me</h2>
        {origin.source === "device" ? (
          <span className={s.place}><MapPin size={13} aria-hidden="true" />{place}</span>
        ) : (
          <button type="button" className={s.locate} onClick={locate} disabled={busy} title="Use my precise location">
            {busy ? <LoaderCircle size={13} className={s.spin} aria-hidden="true" /> : <MapPin size={13} aria-hidden="true" />}
            {busy ? "Locating…" : place}
          </button>
        )}
      </div>
      {error && <p className={s.error} role="status">{error}</p>}
      <ul className={s.list}>
        {nearest.map(({ beach, miles }) => {
          const county = counties.get(beach.code);
          return (
            <li key={beach.code}>
              <button type="button" className={toneClass(beach.status)} onClick={() => onSelect(beach.code)}>
                <span className={s.badge} aria-hidden="true">{percent(beach.probability)}%</span>
                <span className={s.info}>
                  <span className={s.name}>{beach.name}</span>
                  <span className={s.meta}>{formatMiles(miles)}{county ? ` · ${county}` : ""}</span>
                </span>
                <span className={s.risk}>{STATUS_BAND[beach.status].short} risk</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
