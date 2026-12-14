"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import posthog from "posthog-js";
import { MapPin, Search } from "lucide-react";
import { matchCities, type CoastalCity } from "@/lib/coastalCities";
import type { BeachData } from "@/lib/data";
import type { BeachSite } from "@/lib/outlooks/types";
import { riskPercent, riskTone } from "./riskTone";
import s from "./BeachSearch.module.css";

type Result =
  | { kind: "city"; key: string; name: string; county?: string; city: CoastalCity }
  | { kind: "forecast"; key: string; name: string; county?: string; beach: BeachData }
  | { kind: "outlook"; key: string; name: string; county?: string; site: BeachSite };

const MAX_RESULTS = 8;

/**
 * Search across every beach on the board: forecast beaches and outlook-only
 * sites, matched on name or county. With onSelectCity, coastal cities come
 * first (lib/coastalCities.ts), and picking one opens the map there. A
 * combobox in the WAI-ARIA sense: focus stays in the input and the arrow keys
 * move the highlighted option.
 */
export default function BeachSearch({ beaches, counties, outlookSites, onSelectBeach, onSelectOutlook, onSelectCity, onGate, hero = false }: {
  beaches: BeachData[];
  /** Station code to county name, e.g. "Los Angeles County". */
  counties: ReadonlyMap<string, string>;
  outlookSites: BeachSite[];
  onSelectBeach: (code: string) => void;
  onSelectOutlook: (siteId: string) => void;
  onSelectCity?: (city: CoastalCity) => void;
  /**
   * The landing page test's sign-in gate (AccountGate.tsx). When set, Enter on
   * anything typed, or picking a result, calls this instead of opening it.
   */
  onGate?: () => void;
  /** The homepage's big search: taller, rounder, larger type. */
  hero?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const listId = useId();

  const all = useMemo<Result[]>(() => [
    ...beaches.map((beach): Result => ({ kind: "forecast", key: `f:${beach.code}`, name: beach.name, county: counties.get(beach.code), beach })),
    ...outlookSites.map((site): Result => ({ kind: "outlook", key: `o:${site.id}`, name: site.name, county: site.county ? `${site.county} County` : undefined, site })),
  ], [beaches, counties, outlookSites]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    // Name matches first, then county-only matches; alphabetical within each.
    const byName = all.filter((r) => r.name.toLowerCase().includes(q));
    const byCounty = all.filter((r) => !r.name.toLowerCase().includes(q) && r.county?.toLowerCase().includes(q));
    const sort = (list: Result[]) => list.sort((a, b) => a.name.localeCompare(b.name));
    const cities: Result[] = onSelectCity ? matchCities(q).map((city) => ({ kind: "city", key: `c:${city.name}`, name: city.name, county: city.county, city })) : [];
    return [...cities, ...sort(byName), ...sort(byCounty)].slice(0, MAX_RESULTS);
  }, [all, query, onSelectCity]);

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  const choose = (result: Result) => {
    posthog.capture("beach_searched", { board_location: "California", result_kind: result.kind });
    setQuery("");
    setOpen(false);
    if (onGate) { onGate(); return; }
    if (result.kind === "city") onSelectCity?.(result.city);
    else if (result.kind === "forecast") onSelectBeach(result.beach.code);
    else onSelectOutlook(result.site.id);
  };

  const showList = open && query.trim().length > 0;
  const activeId = showList && results[highlight] ? `${listId}-${highlight}` : undefined;

  const label = "Search by city or county name";

  return (
    <div ref={root} className={`${s.root} ${hero ? s.hero : ""}`}>
      <Search size={hero ? 20 : 16} className={s.icon} aria-hidden="true" />
      <input
        type="search"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={activeId}
        aria-label={label}
        placeholder={label}
        autoComplete="off"
        value={query}
        onChange={(event) => { setQuery(event.target.value); setHighlight(0); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") { event.preventDefault(); setOpen(true); setHighlight((h) => Math.min(h + 1, Math.max(results.length - 1, 0))); }
          else if (event.key === "ArrowUp") { event.preventDefault(); setHighlight((h) => Math.max(h - 1, 0)); }
          else if (event.key === "Enter" && showList && results[highlight]) { event.preventDefault(); choose(results[highlight]); }
          else if (event.key === "Enter" && onGate && query.trim()) { event.preventDefault(); setOpen(false); onGate(); }
          else if (event.key === "Escape") { setOpen(false); }
        }}
      />
      {/* A blinking caret in the empty hero search, so it reads as "type here" before it has focus. */}
      {hero && <span className={s.caret} aria-hidden="true" />}
      {showList && (
        <ul id={listId} role="listbox" aria-label="Matching beaches" className={s.list}>
          {results.length === 0 ? (
            <li className={s.empty} role="presentation">Nothing matches “{query.trim()}”.</li>
          ) : results.map((result, index) => (
            <li
              key={result.key}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === highlight}
              className={s.option}
              onPointerEnter={() => setHighlight(index)}
              // Choose on click, which a touch that turns into a scroll never
              // fires, so a finger can scroll the list without picking a row.
              // mousedown's default is blocked to keep focus in the input.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(result)}
            >
              {result.kind === "city" && <MapPin size={16} className={s.cityIcon} aria-hidden="true" />}
              <span className={s.text}>
                <span className={s.name}>{result.name}</span>
                {result.county && <span className={s.county}>{result.county}</span>}
              </span>
              {result.kind === "city"
                ? <span className={s.cityTag}>Map</span>
                : result.kind === "forecast"
                ? <span className={`${s.chip} ${s[riskTone(result.beach.status)]}`}>{riskPercent(result.beach.probability)}%</span>
                : <span className={s.outlook}>Outlook</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
