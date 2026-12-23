"use client";

import { useId, useMemo } from "react";
import { ArrowRight, ChevronRight, Lock, LoaderCircle, MapPin } from "lucide-react";
import { isBeachInCity, type CoastalCity } from "@/lib/coastalCities";
import { STATUS_BAND, type BeachData } from "@/lib/data";
import type { BeachSite } from "@/lib/outlooks/types";
import { riskExplanation, riskIndex, riskTone } from "./riskTone";
import { formatMiles, milesBetween, useNearestBeaches, type BeachOrigin, type Origin } from "./useBeachOrigin";
import s from "./NearbyBeaches.module.css";

const COUNT = 5;
/** How far a beach named for the searched city can be and still count as in it. */
const IN_CITY_MILES = 15;

type Ranked = { beach: BeachData; miles: number };
/** An outlook-only beach in a searched city's lists: conditions only, no risk. */
/** `station` is set when a city lists each of one beach's stations on its own row. */
type RankedOutlook = { site: BeachSite; miles: number; station?: string };
type Row = Ranked | RankedOutlook;

const NO_SITES: BeachSite[] = [];

/**
 * The five forecast beaches closest to the reader, or to a searched city. For
 * a city, its own beaches (by name, see isBeachInCity) come first under
 * "Beaches in …", then the five nearest others under "Beaches near …". The
 * browser's precise location is only asked for when the reader presses the
 * button.
 */
export default function NearbyBeaches({ beaches, location, counties, onSelect, place: searched = null, forecastDate, featureFirst = false, outlookSites = NO_SITES, onSelectOutlook }: {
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
  /**
   * Outlook-only beaches. A searched city lists them beside its forecast
   * beaches, by distance, so every beach the search knows shows up.
   */
  outlookSites?: BeachSite[];
  onSelectOutlook?: (siteId: string, stationCode?: string) => void;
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
  // Outlook beaches join a searched city's lists, ranked by distance with the
  // forecast beaches. "Beaches near me" stays forecasts only.
  const outlooks = useMemo<RankedOutlook[]>(() => searched && onSelectOutlook ? outlookSites
    .filter((site) => Number.isFinite(site.latitude) && Number.isFinite(site.longitude))
    .map((site) => ({ site, miles: milesBetween([searched.latitude, searched.longitude], [site.latitude, site.longitude]) }))
    .sort((a, b) => a.miles - b.miles) : [], [outlookSites, searched, onSelectOutlook]);
  const citySites = useMemo(() => searched ? outlooks.filter((r) => r.miles <= IN_CITY_MILES && isBeachInCity(r.site.name, searched)) : [], [outlooks, searched]);
  // The city's own outlook beaches list every monitoring station on its own
  // row: Long Beach (City Beach) is one beach with a dozen stations along
  // miles of shore, and one row for all of them hid most of the city.
  const outlooksInCity = useMemo<RankedOutlook[]>(() => searched ? citySites.flatMap(({ site }) => site.stations
    .filter((st) => st.kind === "outlook" && Number.isFinite(st.station.latitude) && Number.isFinite(st.station.longitude))
    .map((st) => ({ site, station: st.station.code, miles: milesBetween([searched.latitude, searched.longitude], [st.station.latitude, st.station.longitude]) })))
    .sort((a, b) => a.miles - b.miles) : [], [citySites, searched]);
  const byMiles = (a: Row, b: Row) => a.miles - b.miles;
  const inCityRest: Row[] = [...inCity.filter((r) => r !== featured), ...outlooksInCity].sort(byMiles);
  const nearest = useMemo<Row[]>(() => [
    ...ranked.filter((r) => !inCity.includes(r) && r !== featured),
    ...outlooks.filter((r) => !citySites.includes(r)),
  ].sort(byMiles).slice(0, COUNT), [ranked, inCity, featured, outlooks, citySites]);
  const hasInCity = inCity.length + outlooksInCity.length > 0;
  const inCityId = useId();
  const nearId = useId();

  const place = origin.source === "default" ? "South Bay, Los Angeles" : ranked[0] ? `Near ${ranked[0].beach.name}` : "Near you";

  const rows = (list: Row[]) => (
    <ul className={s.list}>
      {list.map((row) => {
        if ("site" in row) {
          const { site, miles, station } = row;
          return (
            <li key={`o:${site.id}:${station ?? ""}`}>
              <button type="button" className={s.outlookRow} onClick={() => onSelectOutlook?.(site.id, station)}>
                <span className={s.outlookBadge} aria-hidden="true"><i /></span>
                <span className={s.info}>
                  <span className={s.name}>{site.name}</span>
                  <span className={s.meta}>{station && site.stations.length > 1 ? `Station ${station} · ` : ""}{formatMiles(miles)} away{site.county ? ` · ${site.county} County` : ""}</span>
                </span>
                <span className={s.outlookTag}>Outlook</span>
              </button>
            </li>
          );
        }
        const { beach, miles } = row;
        const county = counties.get(beach.code);
        return (
          <li key={beach.code}>
            <button type="button" className={s[riskTone(beach.status)]} onClick={() => onSelect(beach.code)}>
              <span className={s.badge} aria-hidden="true">{riskIndex(beach.probability)}</span>
              <span className={s.info}>
                <span className={s.name}>{beach.name}</span>
                <span className={s.meta}>{formatMiles(miles)} away{county ? ` · ${county}` : ""}{beach.spill && <> · <span className={s.spill}>{beach.spill.tier === "closure" ? "Sewage spill" : "Spill nearby"}</span></>}</span>
              </span>
              {/* The chevron says the row opens the beach. */}
              <span className={`${s.risk} ${s.rowRisk}`}>{STATUS_BAND[beach.status].short}<ChevronRight size={16} aria-hidden="true" /></span>
            </button>
          </li>
        );
      })}
    </ul>
  );

  return (
    // data-* hooks let the map view reorder the two groups around the map on a
    // phone (SandboxDashboard.module.css).
    <section className={s.root} aria-labelledby={hasInCity ? inCityId : nearId} data-searched={searched ? "" : undefined}>
      {hasInCity && searched && (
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
  sensitive: "See what’s behind today’s elevated risk",
  high: "See what’s behind today’s high risk",
};

/** The ISO date `days` either side of `iso`. */
function shiftDate(iso: string, days: number) {
  const date = new Date(`${iso}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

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
  // The Pro days, as on the beach page: yesterday, then the next three.
  // Yesterday comes from pastDays, which the paywall locks like the forecast.
  const yesterdayDate = shiftDate(beach.predictionDate, -1);
  const yesterday = beach.pastDays.find((day) => day.date === yesterdayDate);
  const next = [...(yesterday ? [yesterday] : []), ...beach.forecast.filter((day) => day.date > beach.predictionDate).slice(0, 3)];
  return (
    <article className={`${s.featured} ${s[tone]}`} aria-label={`${beach.name}: today’s forecast`}>
      <div className={s.featuredTop}>
        <span className={s.featuredBadge}>{riskIndex(beach.probability)}</span>
        <div className={s.info}>
          <h3 className={s.featuredName}>{beach.name}</h3>
          <span className={s.meta}>{formatMiles(miles)} away{county ? ` · ${county}` : ""}</span>
        </div>
        <span className={s.risk}>{STATUS_BAND[beach.status].short}</span>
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
        <ul className={s.featuredDays} aria-label={yesterday ? "Yesterday and the next days" : "Next days"} style={{ gridTemplateColumns: `repeat(${next.length}, minmax(0, 1fr))` }}>
          {next.map((day) => (
            <li key={day.date} className={day.locked ? s.dayLocked : s[riskTone(day.status)]}>
              <span>{day.date === yesterdayDate ? <><span className={s.dayFull}>Yesterday</span><span className={s.dayShort} aria-hidden="true">Yest.</span></> : weekday(day.date)}</span>
              {day.locked ? <strong><Lock size={12} aria-hidden="true" /> Pro</strong> : <strong>{STATUS_BAND[day.status].short}</strong>}
            </li>
          ))}
        </ul>
      )}
      <button type="button" className={s.featuredButton} onClick={() => onSelect(beach.code)}>Full forecast <ArrowRight size={16} aria-hidden="true" /></button>
    </article>
  );
}
