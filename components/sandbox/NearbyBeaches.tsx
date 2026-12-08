"use client";

import { useId, useMemo } from "react";
import { ArrowRight, Lock, LoaderCircle, MapPin } from "lucide-react";
import { isBeachInCity, type CoastalCity } from "@/lib/coastalCities";
import { STATUS_BAND, type BeachData } from "@/lib/data";
import { riskExplanation, riskPercent, riskTone } from "./riskTone";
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
export default function NearbyBeaches({ beaches, location, counties, onSelect, place: searched = null, forecastDate, featureFirst = false }: {
  beaches: BeachData[];
  /** Shared with the phone map's nearest-beach card; see useBeachOrigin. */
  location: BeachOrigin;
  /** Station code to county name, e.g. "Los Angeles County". */
  counties: ReadonlyMap<string, string>;
  onSelect: (code: string) => void;
  /** A searched city: distances are measured from it instead of the reader. */
  place?: CoastalCity | null;
  /** The day the figures are for (YYYY-MM-DD), shown small under the heading. */
  forecastDate?: string;
  /** Open the closest beach's forecast up top even without a searched city (the map view). */
  featureFirst?: boolean;
}) {
  const { busy, error, locate } = location;
  const searchedOrigin = useMemo<Origin | null>(() => searched ? { latitude: searched.latitude, longitude: searched.longitude, source: "approximate" } : null, [searched]);
  const origin = searchedOrigin ?? location.origin;
  const ranked = useNearestBeaches(beaches, origin, Infinity);
  const inCity = useMemo(() => searched ? ranked.filter((r) => r.miles <= IN_CITY_MILES && isBeachInCity(r.beach.name, searched)) : [], [ranked, searched]);
  // A searched city (or the map view) opens with one beach's forecast already
  // on screen (the city's own closest beach, else the closest one), so the
  // reading is there without a tap.
  const featured = searched || featureFirst ? inCity[0] ?? ranked[0] ?? null : null;
  const inCityRest = inCity.filter((r) => r !== featured);
  const nearest = useMemo(() => ranked.filter((r) => !inCity.includes(r) && r !== featured).slice(0, COUNT), [ranked, inCity, featured]);
  const inCityId = useId();
  const nearId = useId();

  const place = origin.source === "default" ? "South Bay, Los Angeles" : ranked[0] ? `Near ${ranked[0].beach.name}` : "Near you";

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
    // data-* hooks let the map view reorder the two groups around the map on a
    // phone (SandboxDashboard.module.css).
    <section className={s.root} aria-labelledby={inCity.length ? inCityId : nearId} data-searched={searched ? "" : undefined}>
      {inCity.length > 0 && searched && (
        <div className={s.group} role="group" aria-labelledby={inCityId} data-group="in-city">
          <div className={s.heading}><h2 id={inCityId}>Beaches in {searched.name}</h2></div>
          {featured && inCity.includes(featured) && <FeaturedBeach item={featured} county={counties.get(featured.beach.code)} onSelect={onSelect} />}
          {inCityRest.length > 0 && rows(inCityRest)}
        </div>
      )}
      <div className={s.group} role="group" aria-labelledby={nearId} data-group="near">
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
        {forecastDate && <p className={s.asOf}>Today’s forecast · <time dateTime={forecastDate}>{new Date(`${forecastDate}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" })}</time></p>}
        {error && <p className={s.error} role="status">{error}</p>}
        {featured && !inCity.includes(featured) && <FeaturedBeach item={featured} county={counties.get(featured.beach.code)} onSelect={onSelect} />}
        {rows(nearest)}
      </div>
    </section>
  );
}

const TEASE: Record<ReturnType<typeof riskTone>, string> = {
  low: "Find out why the water looks clean today",
  moderate: "See what’s pushing risk up today",
  high: "See what’s behind today’s high risk",
};

function weekday(iso: string) {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short" });
}

/**
 * One beach opened up: today's risk, what it means, a pointer to what is driving it
 * and the next days, with a clear way into the full forecast.
 */
function FeaturedBeach({ item: { beach, miles }, county, onSelect }: { item: Ranked; county?: string; onSelect: (code: string) => void }) {
  const tone = riskTone(beach.status);
  const drivers = beach.drivers ?? [];
  const spillClosure = beach.spill?.tier === "closure" && drivers[0]?.factor === "Sewage spill";
  const next = beach.forecast.filter((day) => day.date > beach.predictionDate).slice(0, 3);
  return (
    <article className={`${s.featured} ${s[tone]}`} aria-label={`${beach.name}: today’s forecast`}>
      <div className={s.featuredTop}>
        <span className={s.featuredBadge}>{riskPercent(beach.probability)}%</span>
        <div className={s.info}>
          <h3 className={s.featuredName}>{beach.name}</h3>
          <span className={s.meta}>{formatMiles(miles)} away{county ? ` · ${county}` : ""}</span>
        </div>
        <span className={s.risk}>{STATUS_BAND[beach.status].short} risk</span>
      </div>
      <p className={s.featuredText}>{riskExplanation(beach.status, spillClosure)}</p>
      {/* What is driving the reading is held back for the beach page: a line
          that fits today's risk, never the factors themselves, so the reader
          taps through to find out. A spill closure already says why. */}
      {!spillClosure && (
        <button type="button" className={s.featuredTease} onClick={() => onSelect(beach.code)}>
          <span>{TEASE[tone]} <ArrowRight size={14} aria-hidden="true" /></span>
        </button>
      )}
      {next.length > 0 && (
        <ul className={s.featuredDays} aria-label="Next days">
          {next.map((day) => (
            <li key={day.date} className={day.locked ? s.dayLocked : s[riskTone(day.status)]}>
              <span>{weekday(day.date)}</span>
              {day.locked ? <strong><Lock size={12} aria-hidden="true" /> Pro</strong> : <strong>{STATUS_BAND[day.status].short}</strong>}
            </li>
          ))}
        </ul>
      )}
      <button type="button" className={s.featuredButton} onClick={() => onSelect(beach.code)}>Full forecast <ArrowRight size={16} aria-hidden="true" /></button>
    </article>
  );
}
