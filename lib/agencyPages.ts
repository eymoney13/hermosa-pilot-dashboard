// Every health agency's page the spill check reads, and the readers for the
// counties beyond LA (lib/countyNotice.ts, lib/countyStatus.ts).
//
// These counties have no beach on the live board yet (December 2026); their
// pages are read now so a closure is already on record when one goes live.
// What each agency publishes, as found in December 2026:
//   - Santa Barbara, San Luis Obispo: the ArcGIS layer behind the county's
//     beach map, a status per beach, "Closed" among them.
//   - San Francisco (Baker Beach): the SFPUC beach feed. SF does not close
//     beaches; it posts them after a combined sewer discharge (`cso`), which
//     is read as a sewage closure.
//   - San Mateo: a weekly "Beach and Creek Updates" post. Its postings are
//     bacteria warnings; the county posts a beach CLOSED after a sewage spill.
//   - Santa Cruz: an alert list that does not say which alerts are closures,
//     so it only gives an all-clear; closures and reopenings come out as
//     press releases, read like news.
//   - Alameda (Crown Beach): East Bay Regional Park District's alerts table.
//   - Monterey: its beach page refuses automated requests, so only the
//     county's news feed, for a closure press release.
// Not read: San Diego, whose beach status lives only in a web app with no
// public data feed, and Marin, whose site refuses automated requests and
// whose open data is bacteria results for April to October. Spills there
// still come in through the news feeds (lib/news.ts).
//
// Pure functions only. Fetching lives in lib/spillStore.ts.

import type { NewsItem } from "./news";
import { noticeText } from "./countyNotice";
import {
  LONG_BEACH_PAGE, ORANGE_COUNTY_PAGE, VENTURA_LOG_PAGE,
  allClear, dayStart, pacificDay, placeIdsIn, readLongBeach, readOrangeCounty, readVenturaLog,
  seenClosed, tableRows, usDate,
} from "./countyStatus";
import { classifyNewsItem, describesWaterClosure, type SpillReport } from "./spills";

type Reader = (body: string, now: Date) => SpillReport[];

export interface AgencyPage {
  // What is fetched; the reports name the agency's human-facing page.
  fetchUrl: string;
  read: Reader;
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/** "December 15, 2026" → "2026-12-15". */
function longDate(s: string): string | null {
  const m = /([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})/.exec(s);
  const month = m ? MONTHS.indexOf(m[1].toLowerCase()) : -1;
  return m && month >= 0 ? `${m[3]}-${String(month + 1).padStart(2, "0")}-${m[2].padStart(2, "0")}` : null;
}

/** An ArcGIS query result's rows, or null when it is not one. */
function arcgisRows(body: string): Record<string, unknown>[] | null {
  try {
    const json = JSON.parse(body) as { features?: { attributes?: Record<string, unknown> }[] };
    return Array.isArray(json.features) ? json.features.map((f) => f.attributes ?? {}) : null;
  } catch {
    return null;
  }
}

const str = (v: unknown) => (typeof v === "string" ? v : "");

/**
 * The reports for a status page: a spill per closure, and the all-clear
 * unless a closure named somewhere we can't place (it could be anywhere in
 * the county, so nothing is called clear).
 */
function statusReports(
  page: string, source: string, area: Parameters<typeof allClear>[2], day: string,
  closures: { ids: string[]; report: SpillReport | null }[],
): SpillReport[] {
  const spills = closures.flatMap((c) => (c.report ? [c.report] : []));
  if (closures.some((c) => c.ids.length === 0)) return spills;
  return [...spills, ...allClear(page, source, area, closures.flatMap((c) => c.ids), day)];
}

// ── Santa Barbara ────────────────────────────────────────────────────────

export const SANTA_BARBARA_PAGE = "https://www.countyofsb.org/ch-ocean-water-monitoring-program";
const SANTA_BARBARA_LAYER = "https://services.arcgis.com/KkJhFbLnXVqahKz2/arcgis/rest/services/Ocean_Water_Quality_Points_Public/FeatureServer/0/query?where=1%3D1&outFields=Beach_Name,Beach_status,StatusDate&returnGeometry=false&f=json";
const SB_SOURCE = "Santa Barbara County Environmental Health";

/** `Beach_status` is Open, Open *, Warning, Rain or Closed; `StatusDate` is epoch ms. */
export function readSantaBarbara(body: string, now: Date): SpillReport[] {
  const rows = arcgisRows(body);
  if (!rows || rows.length < 5) return [];
  const today = pacificDay(now);
  const closures = rows.filter((r) => /^closed/i.test(str(r.Beach_status).trim())).map((r) => {
    const name = str(r.Beach_Name);
    const ids = placeIdsIn(name, "santabarbara");
    const day = typeof r.StatusDate === "number" ? pacificDay(new Date(r.StatusDate)) : today;
    return {
      ids,
      report: ids.length === 0 ? null : {
        url: `${SANTA_BARBARA_PAGE}#closure-${day}-${ids.join("+")}`,
        title: `Beach closed: ${name}`,
        source: SB_SOURCE,
        published: dayStart(day),
        kind: "spill" as const,
        places: ids,
        gallons: null,
      },
    };
  });
  return statusReports(SANTA_BARBARA_PAGE, SB_SOURCE, "santabarbara", today, closures);
}

// ── San Luis Obispo ──────────────────────────────────────────────────────

export const SLO_PAGE = "https://www.slocounty.ca.gov/departments/slo-health/public-health/environmental-health-services/all-environmental-health-services/recreational-health/beach-water-quality-monitoring";
const SLO_LAYER = "https://services6.arcgis.com/M6e56DqzbdJf20YO/arcgis/rest/services/SurfSafeSLO_Public_View/FeatureServer/0/query?where=1%3D1&outFields=Station_Na,Descriptio,Status&returnGeometry=false&f=json";
const SLO_SOURCE = "SLO County Environmental Health";

/**
 * `Status` is Beach Open, Beach Health Advisory, Rain Advisory, Other
 * Advisory or Beach Closed, which the county uses for a confirmed sewage
 * release. No date per station.
 */
export function readSanLuisObispo(body: string, now: Date): SpillReport[] {
  const rows = arcgisRows(body);
  if (!rows || rows.length < 5) return [];
  const today = pacificDay(now);
  const closures = rows.filter((r) => /closed/i.test(str(r.Status))).map((r) => {
    const name = `${str(r.Station_Na)} ${str(r.Descriptio)}`.trim();
    const ids = placeIdsIn(name, "slo");
    return { ids, report: ids.length === 0 ? null : seenClosed(SLO_PAGE, SLO_SOURCE, `Beach closed: ${name}`, ids, today) };
  });
  return statusReports(SLO_PAGE, SLO_SOURCE, "slo", today, closures);
}

// ── San Francisco ────────────────────────────────────────────────────────

export const SAN_FRANCISCO_PAGE = "https://webapps.sfpuc.org/sapps/beachesandbay.html";
const SAN_FRANCISCO_FEED = "https://infrastructure.sfwater.org/lims.asmx/getBeaches";
const SF_SOURCE = "SF Public Utilities Commission";

/**
 * The feed is XML around one JSON array of stations. `cso` is set while a
 * combined sewer discharge (the last 24 to 72 hours) has the beach posted.
 */
export function readSanFrancisco(body: string, now: Date): SpillReport[] {
  let stations: { stationname?: string; cso?: unknown }[];
  try {
    stations = JSON.parse(/(\[[\s\S]*\])/.exec(body)?.[1] ?? "");
  } catch {
    return [];
  }
  if (!Array.isArray(stations) || stations.length < 5) return [];
  const today = pacificDay(now);
  const closures = stations.filter((s) => s.cso != null && s.cso !== "").map((s) => {
    const name = s.stationname ?? "";
    const ids = placeIdsIn(name, "sanfrancisco");
    return { ids, report: ids.length === 0 ? null : seenClosed(SAN_FRANCISCO_PAGE, SF_SOURCE, `Sewer overflow posting: ${name}`, ids, today) };
  });
  return statusReports(SAN_FRANCISCO_PAGE, SF_SOURCE, "sanfrancisco", today, closures);
}

// ── San Mateo ────────────────────────────────────────────────────────────

export const SAN_MATEO_PAGE = "https://smchealth.org/beach-and-creek-updates/";
const SAN_MATEO_POST = "https://smchealth.org/wp-json/wp/v2/posts/1964";
const SM_SOURCE = "San Mateo County Health";

/**
 * The weekly post: headed lists ("BEACH (PACIFIC-SIDE) POSTINGS:", "CREEK
 * POSTINGS:"). A beach is closed when its item, or the heading it sits
 * under, says closed; the rest are bacteria postings.
 */
export function readSanMateo(body: string, now: Date): SpillReport[] {
  let post: { modified?: string; content?: { rendered?: string } };
  try {
    post = JSON.parse(body);
  } catch {
    return [];
  }
  const html = post.content?.rendered ?? "";
  if (!/postings?/i.test(html)) return [];
  const day = /^\d{4}-\d{2}-\d{2}/.exec(post.modified ?? "")?.[0] ?? pacificDay(now);
  const closedItems: string[] = [];
  let heading = "";
  for (const m of html.matchAll(/<(p|h\d)[^>]*>([\s\S]*?)<\/\1>|<li[^>]*>([\s\S]*?)<\/li>/gi)) {
    if (m[3] == null) { heading = noticeText(m[2]); continue; }
    const item = noticeText(m[3]);
    if (/\bclos(ed|ures?)\b/i.test(item) || /\bclos(ed|ures?)\b/i.test(heading)) closedItems.push(item);
  }
  const closures = closedItems.map((item) => {
    const ids = placeIdsIn(item, "sanmateo");
    return {
      ids,
      report: ids.length === 0 ? null : {
        url: `${SAN_MATEO_PAGE}#closure-${day}-${ids.join("+")}`,
        title: `Beach closed: ${item}`,
        source: SM_SOURCE,
        published: dayStart(day),
        kind: "spill" as const,
        places: ids,
        gallons: null,
      },
    };
  });
  return statusReports(SAN_MATEO_PAGE, SM_SOURCE, "sanmateo", day, closures);
}

// ── Santa Cruz ───────────────────────────────────────────────────────────

export const SANTA_CRUZ_PAGE = "https://scceh.org/NewHome/Programs/WaterResources/SurfaceWaterStewardship/WaterQualityMonitoring/BeachWaterBodyAdvisories.aspx";
const SANTA_CRUZ_NEWS = "https://www.santacruzhealth.org/HSAHome/News.aspx";
const SC_SOURCE = "Santa Cruz County Environmental Health";

/**
 * The "Beach Water Quality Advisories" list names every beach under any
 * alert, closure or advisory alike, so only the all-clear comes from it: a
 * beach not listed is not closed. The creek mouths posted all year are in a
 * separate list and are not read.
 */
export function readSantaCruz(html: string, now: Date): SpillReport[] {
  const start = html.search(/aria-label="Beach water quality advisories"/i);
  if (start < 0) return [];
  const table = html.slice(start, html.indexOf("</table>", start));
  const day = longDate(/Updated\s+([A-Za-z]+\s+\d{1,2},\s*\d{4})/.exec(noticeText(html))?.[1] ?? "") ?? pacificDay(now);
  const alerts = [...table.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)].map((m) => noticeText(m[1]));
  const ids = alerts.map((a) => placeIdsIn(a, "santacruz"));
  // An alert we can't place could be at any of our beaches.
  if (ids.some((x) => x.length === 0)) return [];
  return allClear(SANTA_CRUZ_PAGE, SC_SOURCE, "santacruz", ids.flat(), day);
}

/** The county's press releases ("Capitola Beach Reopens…"), each read like news. */
export function readSantaCruzNews(html: string): SpillReport[] {
  const items: NewsItem[] = [];
  for (const card of html.matchAll(/<div class="card-title">\s*([\d/]+)\s*<\/div>([\s\S]*?)<\/ul>/gi)) {
    const day = usDate(card[1]);
    // The English link: the first in each card.
    const link = /<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i.exec(card[2]);
    if (!day || !link) continue;
    const url = new URL(link[1].replace(/ /g, "%20"), SANTA_CRUZ_NEWS).toString();
    items.push({ id: url, title: noticeText(link[2]), url, source: "Santa Cruz County Health", published: dayStart(day), snippet: null });
  }
  return items.slice(0, 20).map(classifyNewsItem).filter((r): r is SpillReport => r !== null);
}

// ── Alameda ──────────────────────────────────────────────────────────────

export const EAST_BAY_PARKS_PAGE = "https://www.ebparks.org/alerts-closures";
const EBP_SOURCE = "East Bay Regional Park District";

/**
 * A row per alert: level ("Water Advisory Posted", "Area Closure Posted"),
 * the parks it concerns, and its text. A Crown Beach row counts when its
 * text closes the water or reports sewage; the standing "Water Advisory"
 * row (bacteria) and closures of lots and trails do not.
 */
export function readEastBayParks(html: string, now: Date): SpillReport[] {
  const rows = tableRows(html).filter((cells) => cells.length >= 3);
  if (rows.length < 5) return [];
  const today = pacificDay(now);
  const closed = rows.filter(([level, parks, text]) => /crown/i.test(parks) && describesWaterClosure(`${level} ${text}`));
  const closures = closed.map(([, , text]) => ({
    ids: ["crown-beach"],
    report: seenClosed(EAST_BAY_PARKS_PAGE, EBP_SOURCE, `Crown Beach: ${text.slice(0, 150)}`, ["crown-beach"], today),
  }));
  return statusReports(EAST_BAY_PARKS_PAGE, EBP_SOURCE, "alameda", today, closures);
}

// ── Monterey ─────────────────────────────────────────────────────────────

const MONTEREY_NEWS = "https://www.countyofmonterey.gov/Home/Components/RssFeeds/RssFeed/View?ctID=5&cateIDs=1";

/** The county's news feed: every item read like news (most are about other things). */
export function readRssNews(xml: string, source: string): SpillReport[] {
  const items: NewsItem[] = [];
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)) {
    const field = (name: string) => {
      const raw = new RegExp(`<${name}>([\\s\\S]*?)</${name}>`, "i").exec(m[1])?.[1] ?? "";
      return noticeText(raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1"));
    };
    const url = field("link");
    const date = new Date(field("pubDate"));
    if (!url) continue;
    items.push({ id: url, title: field("title"), url, source, published: Number.isNaN(date.getTime()) ? null : date.toISOString(), snippet: field("description") });
  }
  return items.map(classifyNewsItem).filter((r): r is SpillReport => r !== null);
}

// ── The list ─────────────────────────────────────────────────────────────

export const AGENCY_PAGES: AgencyPage[] = [
  { fetchUrl: ORANGE_COUNTY_PAGE, read: readOrangeCounty },
  { fetchUrl: LONG_BEACH_PAGE, read: readLongBeach },
  { fetchUrl: VENTURA_LOG_PAGE, read: readVenturaLog },
  { fetchUrl: SANTA_BARBARA_LAYER, read: readSantaBarbara },
  { fetchUrl: SLO_LAYER, read: readSanLuisObispo },
  { fetchUrl: SANTA_CRUZ_PAGE, read: readSantaCruz },
  { fetchUrl: SANTA_CRUZ_NEWS, read: (html) => readSantaCruzNews(html) },
  { fetchUrl: MONTEREY_NEWS, read: (xml) => readRssNews(xml, "County of Monterey") },
  { fetchUrl: SAN_MATEO_POST, read: readSanMateo },
  { fetchUrl: SAN_FRANCISCO_FEED, read: readSanFrancisco },
  { fetchUrl: EAST_BAY_PARKS_PAGE, read: readEastBayParks },
];
