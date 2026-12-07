"use client";

import { useMemo } from "react";
import { LoaderCircle, MapPin } from "lucide-react";
import { STATUS_BAND, type BeachData } from "@/lib/data";
import { riskPercent, riskTone } from "./riskTone";
import { formatMiles, useNearestBeaches, type BeachOrigin, type Origin } from "./useBeachOrigin";
import s from "./NearbyBeaches.module.css";

const COUNT = 5;

/**
 * The five forecast beaches closest to the reader, or to a searched place. The
 * browser's precise location is only asked for when the reader presses the
 * button.
 */
export default function NearbyBeaches({ beaches, location, counties, onSelect, place: searched = null }: {
  beaches: BeachData[];
  /** Shared with the phone map's nearest-beach card; see useBeachOrigin. */
  location: BeachOrigin;
  /** Station code to county name, e.g. "Los Angeles County". */
  counties: ReadonlyMap<string, string>;
  onSelect: (code: string) => void;
  /** A searched city: distances are measured from it instead of the reader. */
  place?: { name: string; latitude: number; longitude: number } | null;
}) {
  const { busy, error, locate } = location;
  const searchedOrigin = useMemo<Origin | null>(() => searched ? { latitude: searched.latitude, longitude: searched.longitude, source: "approximate" } : null, [searched]);
  const origin = searchedOrigin ?? location.origin;
  const nearest = useNearestBeaches(beaches, origin, COUNT);

  const place = origin.source === "default" ? "South Bay, Los Angeles" : nearest[0] ? `Near ${nearest[0].beach.name}` : "Near you";

  return (
    <section className={s.root} aria-labelledby="nearby-heading">
      <div className={s.heading}>
        <h2 id="nearby-heading">{searched ? `Beaches near ${searched.name}` : "Beaches near me"}</h2>
        {searched ? null : origin.source === "device" ? (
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
              <button type="button" className={s[riskTone(beach.status)]} onClick={() => onSelect(beach.code)}>
                <span className={s.badge} aria-hidden="true">{riskPercent(beach.probability)}%</span>
                <span className={s.info}>
                  <span className={s.name}>{beach.name}</span>
                  <span className={s.meta}>{formatMiles(miles)} away{county ? ` · ${county}` : ""}{beach.spill && <> · <span className={s.spill}>{beach.spill.tier === "closure" ? "Sewage spill" : "Spill nearby"}</span></>}</span>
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
