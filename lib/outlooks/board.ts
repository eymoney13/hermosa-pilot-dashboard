import type { BeachSite, OutlookNetwork } from "./types";

/**
 * Pure helpers for laying the outlook network out on the /california board.
 * No React, so the rules can be tested on their own.
 */

/**
 * Beach sites that get an Outlook row in the list. A site whose forecast
 * station is drawn on the board is listed through that forecast's own row
 * instead. A site whose forecast stations are all missing today (released in
 * the registry, but no nowcast row yet) keeps its Outlook row: otherwise
 * releasing a forecast before its predictions are published would take the
 * beach off the list altogether.
 */
export function outlookListSites(network: OutlookNetwork | null, drawnForecastCodes: ReadonlySet<string>): BeachSite[] {
  return (network?.sites ?? []).filter((site) =>
    !site.stations.some((st) => st.kind === "forecast" && drawnForecastCodes.has(st.station.code)));
}

/** Station code → registry county ("Los Angeles", "San Diego", …), for every released station. */
export function registryCounties(network: OutlookNetwork | null): Map<string, string> {
  const out = new Map<string, string>();
  for (const site of network?.sites ?? []) {
    for (const st of site.stations) {
      const county = st.station.county || site.county;
      if (county) out.set(st.station.code, county);
    }
  }
  return out;
}

/**
 * Group forecast beaches into list sections. `fixed` (the hand-kept county
 * lists) wins and keeps its order, so the existing sections read as before;
 * a station only the registry knows goes under its registry county, those
 * sections following the fixed ones in the order the beaches are given
 * (north to south). Anything with no county lands in "Other beaches", last.
 */
export function groupByCounty<T extends { code: string }>(
  beaches: T[],
  fixed: [string, string[]][],
  registry: ReadonlyMap<string, string>,
): { county: string; beaches: T[] }[] {
  const fixedCounty = new Map(fixed.flatMap(([county, codes]) => codes.map((code) => [code, county] as const)));
  const sections = new Map<string, T[]>(fixed.map(([county]) => [county, []]));
  const other: T[] = [];
  for (const beach of beaches) {
    const fromRegistry = registry.get(beach.code);
    const county = fixedCounty.get(beach.code) ?? (fromRegistry ? `${fromRegistry} County` : undefined);
    if (!county) { other.push(beach); continue; }
    const list = sections.get(county) ?? [];
    list.push(beach);
    sections.set(county, list);
  }
  const groups = [...sections.entries()].map(([county, list]) => ({ county, beaches: list })).filter((g) => g.beaches.length > 0);
  if (other.length) groups.push({ county: "Other beaches", beaches: other });
  return groups;
}
