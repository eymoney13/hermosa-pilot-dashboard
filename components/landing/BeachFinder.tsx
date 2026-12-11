"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import posthog from "posthog-js";
import { ChevronRight, MapPin, Search } from "lucide-react";
import { isBeachInCity, matchCities, type CoastalCity } from "@/lib/coastalCities";
import type { DirectoryBeach } from "@/lib/coverage";
import s from "./LandingPage.module.css";

// A beach is "in" a city when its name says so (within 15 miles, so a Long
// Beach in the wrong county can't match), or when it sits within 2.5 miles of
// the city's waterfront: plenty of beaches are named for a park, not the town.
const NAMED_MILES = 15;
const NEAR_MILES = 2.5;
const FALLBACK_COUNT = 3;

function milesBetween(a: [number, number], b: [number, number]) {
  const rad = Math.PI / 180;
  const dLat = (b[0] - a[0]) * rad;
  const dLon = (b[1] - a[1]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLon / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.sqrt(h));
}

interface Group { key: string; name: string; kind: DirectoryBeach["kind"]; spots: number; miles: number }

/** Stations sharing a name and kind become one row ("Newport Bay · 6 monitoring spots"), nearest first, forecasts first. */
function group(beaches: { beach: DirectoryBeach; miles: number }[]): Group[] {
  const out = new Map<string, Group>();
  for (const { beach, miles } of beaches) {
    const key = `${beach.kind}:${beach.name}`;
    const g = out.get(key);
    if (g) { g.spots += 1; g.miles = Math.min(g.miles, miles); }
    else out.set(key, { key, name: beach.name, kind: beach.kind, spots: 1, miles });
  }
  return [...out.values()].sort((a, b) => (a.kind === b.kind ? a.miles - b.miles : a.kind === "forecast" ? -1 : 1));
}

/**
 * "See if we have your beach": type a city, pick it, see its beaches tagged
 * Forecast or Outlook. Names only; no readings leave the server here.
 */
/**
 * A result row takes the reader down to the plans. On a phone, where the plans
 * stack Monthly, Yearly, Free, it stops at Yearly so Yearly and Free fill the
 * screen; the 24px leaves room for Yearly's "Best value" badge.
 */
function showPlans() {
  const phone = window.matchMedia("(max-width: 900px)").matches;
  const target = document.getElementById(phone ? "plan-yearly-card" : "pricing");
  if (!target) return;
  const top = target.getBoundingClientRect().top + window.scrollY - (phone ? 24 : 0);
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  window.scrollTo({ top, behavior: reduce ? "auto" : "smooth" });
}

function resultsFor(beaches: DirectoryBeach[], city: CoastalCity) {
  const ranked = beaches.map((beach) => ({ beach, miles: milesBetween([city.latitude, city.longitude], [beach.latitude, beach.longitude]) }));
  const inCity = ranked.filter(({ beach, miles }) => miles <= NEAR_MILES || (miles <= NAMED_MILES && isBeachInCity(beach.name, city)));
  if (inCity.length) return { inCity: true, groups: group(inCity) };
  // Nothing in the city: the closest few, whatever their kind, by distance.
  const nearest = group(ranked).sort((a, b) => a.miles - b.miles).slice(0, FALLBACK_COUNT);
  return { inCity: false, groups: nearest };
}

export default function BeachFinder({ beaches }: { beaches: DirectoryBeach[] }) {
  const [query, setQuery] = useState("");
  const [city, setCity] = useState<CoastalCity | null>(null);
  const [open, setOpen] = useState(false);
  const listId = useId();
  const suggestions = useMemo(() => matchCities(query, 6), [query]);

  const results = useMemo(() => (city ? resultsFor(beaches, city) : null), [beaches, city]);

  const pick = (c: CoastalCity) => {
    setCity(c);
    setQuery(c.name);
    setOpen(false);
    const r = resultsFor(beaches, c);
    posthog.capture("landing_beach_search", {
      city: c.name,
      county: c.county,
      // false: the city is on our list but has no beaches yet (the reader saw "the closest").
      has_beaches: r.inCity,
      forecast_beaches: r.inCity ? r.groups.filter((g) => g.kind === "forecast").length : 0,
      outlook_beaches: r.inCity ? r.groups.filter((g) => g.kind === "outlook").length : 0,
    });
  };

  // Typed something that matches no city we know: where people want coverage.
  // Sent once the reader pauses, once per distinct text, so "san ta" on the way
  // to "Santa Monica" never counts.
  const unmatchedSent = useRef(new Set<string>());
  useEffect(() => {
    const text = query.trim().toLowerCase().slice(0, 60);
    if (city || suggestions.length || text.length < 3 || unmatchedSent.current.has(text)) return;
    const t = setTimeout(() => {
      unmatchedSent.current.add(text);
      posthog.capture("landing_beach_search_unmatched", { query: text });
    }, 1500);
    return () => clearTimeout(t);
  }, [query, city, suggestions.length]);

  return (
    <div className={s.finder}>
      <form className={s.finderForm} role="search" onSubmit={(e) => { e.preventDefault(); if (suggestions[0]) pick(suggestions[0]); }}>
        <label htmlFor={`${listId}-input`} className={s.srOnly}>Search city</label>
        <Search size={20} className={s.finderIcon} aria-hidden="true" />
        <input
          id={`${listId}-input`}
          className={s.finderInput}
          data-track="Search box"
          type="search"
          placeholder="Search city"
          autoComplete="off"
          value={query}
          role="combobox"
          aria-expanded={open && suggestions.length > 0}
          aria-controls={listId}
          onChange={(e) => { setQuery(e.target.value); setOpen(true); setCity(null); }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
        />
        {open && suggestions.length > 0 && (
          <ul id={listId} role="listbox" className={s.finderSuggestions}>
            {suggestions.map((c) => (
              <li key={c.name} role="option" aria-selected={false}>
                <button type="button" data-track="City suggestion" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(c)}>
                  <MapPin size={16} aria-hidden="true" /><span><strong>{c.name}</strong><small>{c.county}</small></span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </form>
      {query.trim() && !city && !suggestions.length && (
        <p className={s.finderEmpty}>We don&apos;t know that city yet. Try a nearby coastal town.</p>
      )}

      {city && results && (
        <div className={s.finderResults} aria-live="polite">
          <p className={s.finderHeading}>
            {results.inCity
              ? `Beaches in and near ${city.name}`
              : `No beaches in ${city.name} yet. The closest:`}
          </p>
          <ul>
            {results.groups.map((g, i) => (
              <li key={g.key}>
                <a
                  className={s.finderRow}
                  href="#pricing"
                  data-track="Beach result"
                  onClick={(e) => {
                    e.preventDefault();
                    posthog.capture("landing_beach_clicked", { city: city.name, beach: g.name, kind: g.kind, position: i + 1, in_city: results.inCity });
                    showPlans();
                  }}
                >
                  <span className={s.finderRowText}>
                    <strong>{g.name}</strong>
                    <small>{g.spots > 1 ? `${g.spots} monitoring spots · ` : ""}{g.miles < 10 ? g.miles.toFixed(1) : Math.round(g.miles)} mi away</small>
                  </span>
                  <span className={s.finderRowEnd}>
                    <span className={g.kind === "forecast" ? s.tagForecast : s.tagOutlook}>{g.kind === "forecast" ? "Forecast" : "Outlook"}</span>
                    <ChevronRight size={20} aria-hidden="true" />
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}

      <dl className={s.finderKey}>
        <div><dt><span className={s.tagForecast}>Forecast</span></dt><dd>Our daily bacteria prediction: the chance of unsafe water today and for the next 3 days.</dd></div>
        <div><dt><span className={s.tagOutlook}>Outlook</span></dt><dd>For beaches we don&apos;t forecast yet: still get a daily outlook that measures what could be affecting the water quality and the latest lab results. Not a bacteria prediction.</dd></div>
      </dl>
    </div>
  );
}
