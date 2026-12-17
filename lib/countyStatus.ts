// The other health agencies around LA, read from their own sites. Those
// further up and down the coast are in lib/agencyPages.ts, which also lists
// every page that is fetched.
//
// LA County announces each closure and each lift in a press release
// (lib/countyNotice.ts). The others keep a page that shows what is closed
// right now, or a log of signs posted and taken down:
//   - Orange County Health Care Agency: ocbeachinfo.com lists current
//     closures, each "Place – where (posted on 12/15/2026)".
//   - Long Beach's own health department: a table of sampling sites, each
//     marked open, advisory, rain advisory or closed.
//   - Ventura County Environmental Health: a log of beach postings, with the
//     date each sign went up and came down.
// Advisories and warnings for bacteria are left out: the model forecasts
// those. Only closures (sewage, or "closed" outright) are read.
//
// A status page also says where the water is NOT closed, which no news item
// ever does. So besides a "spill" for each closure, each page gives an
// all-clear: a "reopen" for every place of that agency it does not list as
// closed. That is what ends a closure the news reported and nobody wrote up
// reopening (Long Beach, Dec 2026). The all-clear is dated the start of the
// page's day, so a closure in the news today outlasts a page that has not
// caught up yet; it is kept as one row per page, rewritten on every read
// (see ALL_CLEAR in lib/spillStore.ts).
//
// Pure functions only. Fetching lives in lib/spillStore.ts.

import { distanceMiles } from "./geo";
import { noticeText } from "./countyNotice";
import { ALL_CLEAR, SPILL_PLACES, extractPlaces, type HealthArea, type SpillPlace, type SpillReport } from "./spills";

export const ORANGE_COUNTY_PAGE = "https://ocbeachinfo.com/";
export const LONG_BEACH_PAGE = "https://longbeach.gov/health/inspections-and-reporting/inspections/recreational-water-samples/";
export const VENTURA_LOG_PAGE = "https://rma.venturacounty.gov/divisions/environmental-health/log-of-beach-postings-rainfall-advisories/";

// The url suffixes of a page's all-clear rows: one for its beaches and
// towns, one for whole-county places ("Ventura County"), which only clear
// what lies inside them.
export { ALL_CLEAR };
const ALL_CLEAR_AREA = `${ALL_CLEAR}-area`;

// A closure on a page that gives no date for it is stored once for each day
// it is seen closed (`#seen-<day>-...`): dated the day it was first seen, it
// would outlast a reopening article and never show again if the same beach
// closed a second time. lib/spillStore.ts drops these rows after SEEN_DAYS.
export const SEEN = "#seen-";
export const SEEN_DAYS = 30;

/** The row for a closure a page lists without a date: seen closed on `day`. */
export function seenClosed(page: string, source: string, title: string, ids: string[], day: string): SpillReport {
  return { url: `${page}${SEEN}${day}-${[...ids].sort().join("+")}`, title, source, published: dayStart(day), kind: "spill", places: [...ids].sort(), gallons: null };
}

// ── Dates ────────────────────────────────────────────────────────────────

/** "12/15/2026" → "2026-12-15", or null for a typo ("04/24/20206"). */
export function usDate(s: string): string | null {
  const m = /^\s*(\d{1,2})\/(\d{1,2})\/(\d{4})\s*$/.exec(s);
  if (!m) return null;
  const [month, day] = [Number(m[1]), Number(m[2])];
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
}

/** The Pacific calendar day `now` falls on, as YYYY-MM-DD. */
export function pacificDay(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(now);
}

/** Midnight Pacific at the start of a YYYY-MM-DD day, as ISO 8601. */
export function dayStart(ymd: string): string {
  const offset = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", timeZoneName: "shortOffset" })
    .formatToParts(new Date(`${ymd}T12:00:00Z`))
    .find((part) => part.type === "timeZoneName")?.value ?? "GMT-8";
  const hours = Number(/GMT([+-]\d+)/.exec(offset)?.[1] ?? -8);
  const sign = hours < 0 ? "-" : "+";
  return `${ymd}T00:00:00${sign}${String(Math.abs(hours)).padStart(2, "0")}:00`;
}

const addDays = (ymd: string, days: number) =>
  new Date(Date.parse(`${ymd}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

// ── Shared ───────────────────────────────────────────────────────────────

const placesIn = (area: HealthArea) => SPILL_PLACES.filter((place) => place.area === area);

// Is `place` under a closure at one of `closed`? A closed whole-county place
// covers everything of that county inside its radius.
function underClosure(place: SpillPlace, closed: SpillPlace[]): boolean {
  return closed.some((c) => c.id === place.id
    || (!c.specific && c.radiusMi != null && distanceMiles(c, place) <= c.radiusMi)
    || (!place.specific && place.radiusMi != null && distanceMiles(place, c) <= place.radiusMi));
}

/**
 * The all-clear rows for one agency's page: a reopening, dated the start of
 * `day`, for each of its places not under a closure the page lists. Both
 * rows are always returned, even with no places, so a stored all-clear never
 * outlives the page saying otherwise.
 */
export function allClear(page: string, source: string, area: HealthArea, closedIds: string[], day: string): SpillReport[] {
  const closed = closedIds.map((id) => SPILL_PLACES.find((place) => place.id === id)).filter((x): x is SpillPlace => x != null);
  const open = placesIn(area).filter((place) => !underClosure(place, closed));
  const base = { source, published: dayStart(day), kind: "reopen" as const, gallons: null };
  const title = `${source}: no ocean water closure posted`;
  return [
    { ...base, url: `${page}${ALL_CLEAR}`, title, places: open.filter((p) => p.specific).map((p) => p.id) },
    { ...base, url: `${page}${ALL_CLEAR_AREA}`, title, places: open.filter((p) => !p.specific).map((p) => p.id) },
  ];
}

const cellText = (html: string) => noticeText(html);

/** Every table row as its cells' text. */
export function tableRows(html: string): string[][] {
  return [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map((row) =>
    [...row[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((cell) => cellText(cell[1])));
}

export const placeIdsIn = (text: string, area: HealthArea) =>
  extractPlaces(text, area).filter((place) => place.area === area).map((place) => place.id);

// ── Orange County ────────────────────────────────────────────────────────

const OC_SOURCE = "OC Health Care Agency";

/**
 * ocbeachinfo.com → a spill for each listed closure, and the all-clear. A
 * page whose closures section can't be found or read gives nothing; one
 * listing a closure that names nowhere we know gives that nothing to clear.
 */
export function readOrangeCounty(html: string, now: Date): SpillReport[] {
  const start = html.search(/id="closures"/i);
  if (start < 0) return [];
  const rest = html.slice(start);
  const end = rest.search(/id="warnings?(column)?"/i);
  const text = noticeText(end > 0 ? rest.slice(0, end) : rest);
  const body = text.replace(/^[\s\S]*?CLOSURES:/, "").replace(/^[\s\S]*?to see the location\.?/i, "");
  const none = /no ocean, harbor,? or bay water closures? (is|are) currently in effect/i.test(body);
  const entries = [...body.matchAll(/([^()]+?)\s*\(posted\s+(?:on\s+)?(\d{1,2}\/\d{1,2}\/\d{4})\)/gi)];
  if (!none && entries.length === 0) return [];
  const today = pacificDay(now);
  const out: SpillReport[] = [];
  let unplaced = false;
  const closedIds: string[] = [];
  for (const [, where, posted] of entries) {
    const ids = placeIdsIn(where, "orange");
    if (ids.length === 0) { unplaced = true; continue; }
    const day = usDate(posted) ?? today;
    closedIds.push(...ids);
    out.push({
      url: `${ORANGE_COUNTY_PAGE}#closure-${day}-${ids.join("+")}`,
      title: `Ocean water closure: ${where.trim()}`,
      source: OC_SOURCE,
      published: dayStart(day),
      kind: "spill",
      places: ids,
      gallons: null,
    });
  }
  // A closure we can't place could be anywhere in the county: say nothing
  // is clear rather than clear the wrong beach.
  return unplaced ? out : [...out, ...allClear(ORANGE_COUNTY_PAGE, OC_SOURCE, "orange", closedIds, today)];
}

// ── Long Beach ───────────────────────────────────────────────────────────

const LB_SOURCE = "Long Beach Health Department";

/** Long Beach's sampling-site table → a spill if any site is closed, and the all-clear. */
export function readLongBeach(html: string, now: Date): SpillReport[] {
  const rows = tableRows(html);
  const header = rows.find((cells) => cells.some((c) => /^LOCATIONS$/i.test(c)));
  if (!header || !/OPEN\s+ADVISORY\s+RAIN\s+ADVISORY\s+CLOSED/i.test(header.join(" "))) return [];
  const closedColumn = header.findIndex((c) => /^CLOSED$/i.test(c));
  const sites = rows.filter((cells) => /^B-\d+/i.test(cells[0] ?? "") && cells.length >= closedColumn + 1);
  if (sites.length < 5) return [];
  const closed = sites.filter((cells) => cells[closedColumn].includes("●")).map((cells) => cells[1]);
  const day = usDate(/Website Updated:\s*([\d/]+)/i.exec(noticeText(html))?.[1] ?? "") ?? pacificDay(now);
  const out: SpillReport[] = [];
  if (closed.length > 0) out.push(seenClosed(LONG_BEACH_PAGE, LB_SOURCE, `Long Beach water closed: ${closed.join(", ")}`, ["long-beach"], day));
  return [...out, ...allClear(LONG_BEACH_PAGE, LB_SOURCE, "longbeach", closed.length > 0 ? ["long-beach"] : [], day)];
}

// ── Ventura County ───────────────────────────────────────────────────────

const VC_SOURCE = "Ventura County Environmental Health";
// The log goes back two years; older postings have long since come down.
const VENTURA_RECENT_DAYS = 60;

/**
 * Ventura County's log of beach postings → for each day signs went up for
 * sewage or a closure, a spill; for each day they came down, a reopening;
 * and the all-clear for everything no open posting covers.
 */
export function readVenturaLog(html: string, now: Date): SpillReport[] {
  const rows = tableRows(html);
  const header = rows.findIndex((cells) => /sign posted/i.test(cells[0] ?? "") && /sign removed/i.test(cells[1] ?? ""));
  if (header < 0) return [];
  const today = pacificDay(now);
  const since = addDays(today, -VENTURA_RECENT_DAYS);
  const posted = new Map<string, Set<string>>();
  const removed = new Map<string, Set<string>>();
  const openIds = new Set<string>();
  const add = (map: Map<string, Set<string>>, day: string, ids: string[]) => {
    const set = map.get(day) ?? new Set<string>();
    ids.forEach((id) => set.add(id));
    map.set(day, set);
  };
  for (const [up, down = "", days = "", name = "", indicator = ""] of rows.slice(header + 1)) {
    if (/rainfall/i.test(name) || !(/closure|closed/i.test(name) || /sewage/i.test(indicator))) continue;
    const upDay = usDate(up ?? "");
    if (!upDay || upDay > today) continue;
    const isOpen = /^\*?$/.test(down.trim());
    // A typo in the removal date ("04/24/20206"): count the days posted instead.
    const downDay = isOpen ? null : usDate(down) ?? (/^\d+$/.test(days.trim()) ? addDays(upDay, Number(days)) : null);
    if (!isOpen && !downDay) continue;
    if (!isOpen && downDay! < since) continue;
    const found = placeIdsIn(name, "ventura");
    const ids = found.length > 0 ? found : ["ventura-county"];
    add(posted, upDay, ids);
    if (isOpen) ids.forEach((id) => openIds.add(id));
    else add(removed, downDay!, ids);
  }
  const report = (kind: SpillReport["kind"], tag: string, day: string, ids: Set<string>): SpillReport => ({
    url: `${VENTURA_LOG_PAGE}#${tag}-${day}-${[...ids].sort().join("+")}`,
    title: `${kind === "spill" ? "Beach closure posted" : "Beach closure signs removed"}: ${[...ids].map((id) => SPILL_PLACES.find((p) => p.id === id)?.name ?? id).join(", ")}`,
    source: VC_SOURCE,
    published: dayStart(day),
    kind,
    places: [...ids].sort(),
    gallons: null,
  });
  return [
    ...[...posted].map(([day, ids]) => report("spill", "posted", day, ids)),
    ...[...removed].map(([day, ids]) => report("reopen", "removed", day, ids)),
    ...allClear(VENTURA_LOG_PAGE, VC_SOURCE, "ventura", [...openIds], today),
  ];
}
