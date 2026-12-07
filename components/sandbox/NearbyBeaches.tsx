"use client";

import { useId, useMemo } from "react";
import { LoaderCircle, MapPin } from "lucide-react";
import { isBeachInCity, type CoastalCity } from "@/lib/coastalCities";
import { STATUS_BAND, type BeachData } from "@/lib/data";
import { riskPercent, riskTone } from "./riskTone";
import { formatMiles, useNearestBeaches, type BeachOrigin, type Origin } from "./useBeachOrigin";
import s from "./NearbyBeaches.module.css";

const COUNT = 5;
/** How far a beach named for the searched city can be and still count as in it. */
const IN_CITY_MILES = 15;

type Ranked = { beach: BeachData; miles: number };

/**
 * The five forecast beaches closest to the reader, or to a searched city. For
 * a city, its own beaches (by name, see isBeachInCity) come first under
 * "Beaches in …", then the five nearest others under "Beaches near …". The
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
  place?: CoastalCity | null;
}) {
  const { busy, error, locate } = location;
  const searchedOrigin = useMemo<Origin | null>(() => searched ? { latitude: searched.latitude, longitude: searched.longitude, source: "approximate" } : null, [searched]);
  const origin = searchedOrigin ?? location.origin;
  const ranked = useNearestBeaches(beaches, origin, Infinity);
  const inCity = useMemo(() => searched ? ranked.filter((r) => r.miles <= IN_CITY_MILES && isBeachInCity(r.beach.name, searched)) : [], [ranked, searched]);
  const nearest = useMemo(() => ranked.filter((r) => !inCity.includes(r)).slice(0, COUNT), [ranked, inCity]);
  const inCityId = useId();
  const nearId = useId();

  const place = origin.source === "default" ? "South Bay, Los Angeles" : nearest[0] ? `Near ${nearest[0].beach.name}` : "Near you";

  const rows = (list: Ranked[]) => (
    <ul className={s.list}>
      {list.map(({ beach, miles }) => {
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
  );

  return (
    <section className={s.root} aria-labelledby={inCity.length ? inCityId : nearId}>
      {inCity.length > 0 && searched && (
        <div className={s.group} role="group" aria-labelledby={inCityId}>
          <div className={s.heading}><h2 id={inCityId}>Beaches in {searched.name}</h2></div>
          {rows(inCity)}
        </div>
      )}
      <div className={s.group} role="group" aria-labelledby={nearId}>
        <div className={s.heading}>
          <h2 id={nearId}>{searched ? `Beaches near ${searched.name}` : "Beaches near me"}</h2>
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
        {rows(nearest)}
      </div>
    </section>
  );
}
