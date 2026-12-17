import "server-only";
import { neon } from "@neondatabase/serverless";
import type { NewsItem } from "./news";
import { classifyNewsItem, combineByUrl, isTrustedReport, type SpillReport } from "./spills";
import { BEACH_PAGE, countyNoticeLinks, readCountyNotice } from "./countyNotice";
import { ALL_CLEAR, SEEN, SEEN_DAYS } from "./countyStatus";
import { AGENCY_PAGES } from "./agencyPages";

// Storage for spill reports (scripts/spill-reports-schema.sql). Every function
// here degrades to the live feed alone when the database is missing or down:
// a spill notice is worth showing even if it cannot be remembered, and the
// page must never fail because of it.

function db() {
  const url = process.env.DATABASE_URL;
  return url ? neon(url) : null;
}

// Old enough that no closure we would still be showing is older; the table
// stays tiny either way.
const MAX_ROWS = 500;

function mergeByUrl(stored: SpillReport[], live: SpillReport[]): SpillReport[] {
  const byUrl = new Map(stored.map((r) => [r.url, r]));
  for (const r of live) if (!byUrl.has(r.url)) byUrl.set(r.url, r);
  return [...byUrl.values()];
}

/**
 * `news` is every feed item (fetchAllNewsItems), not the capped panel list.
 * Classify the feed, remember any new spill/reopen reports, and return every
 * report on record (stored plus live).
 */
export async function loadSpillReports(news: NewsItem[]): Promise<SpillReport[]> {
  const reports = await storedAndLiveReports(news);
  return [...reports, ...demoReports()];
}

// Local preview only: SPILL_DEMO=hermosa-beach (comma-separated SpillPlace ids
// from lib/spills.ts) in .env.local fakes a spill at those places so the
// closure UI can be seen. Ignored outside `next dev`, and never written to the
// database, which may be the one production reads.
function demoReports(): SpillReport[] {
  if (process.env.NODE_ENV !== "development") return [];
  const places = (process.env.SPILL_DEMO ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (places.length === 0) return [];
  return [{
    url: "https://example.com/spill-demo",
    title: "DEMO: sewage spill (SPILL_DEMO in .env.local)",
    source: "Demo",
    published: new Date().toISOString(),
    kind: "spill",
    places,
    gallons: "about 25,000 gallons",
  }];
}

// The health agencies' own pages. LA County's beach page links its latest
// ocean water notices (usually the last two); the other agencies keep a page,
// map layer or feed of current closures (lib/agencyPages.ts lists them).
// Re-checked every 30 minutes, like the news feeds; an LA County notice never
// changes once out, so each is kept for a day. Any failure contributes nothing.
const COUNTY_PAGE_REVALIDATE = 1800;
const COUNTY_NOTICE_REVALIDATE = 86_400;
const COUNTY_TIMEOUT_MS = 8000;

async function fetchText(url: string, revalidate: number): Promise<string | null> {
  try {
    const res = await fetch(url, { next: { revalidate }, signal: AbortSignal.timeout(COUNTY_TIMEOUT_MS) });
    return res.ok ? await res.text() : null;
  } catch {
    return null;
  }
}

async function countyReports(): Promise<SpillReport[]> {
  const page = await fetchText(BEACH_PAGE, COUNTY_PAGE_REVALIDATE);
  if (!page) return [];
  const notices = await Promise.all(countyNoticeLinks(page).slice(0, 5).map(async (url) => {
    const html = await fetchText(url, COUNTY_NOTICE_REVALIDATE);
    return html ? readCountyNotice(url, html) : [];
  }));
  return notices.flat();
}

async function officialReports(): Promise<SpillReport[]> {
  const now = new Date();
  const results = await Promise.all([
    countyReports(),
    ...AGENCY_PAGES.map(async ({ fetchUrl, read }) => {
      const body = await fetchText(fetchUrl, COUNTY_PAGE_REVALIDATE);
      try {
        return body ? read(body, now) : [];
      } catch (err) {
        console.error("[spills] could not read", fetchUrl, err);
        return [];
      }
    }),
  ]);
  return results.flat();
}

async function storedAndLiveReports(news: NewsItem[]): Promise<SpillReport[]> {
  const fromFeed = combineByUrl(news).map(classifyNewsItem).filter((r): r is SpillReport => r !== null);
  const live = [...fromFeed, ...(await officialReports())];
  const sql = db();
  if (!sql) return live;
  try {
    if (live.length > 0) {
      await sql.query(
        `INSERT INTO spill_reports (url, title, source, published, kind, places, gallons)
         SELECT * FROM jsonb_to_recordset($1::jsonb)
           AS x(url text, title text, source text, published timestamptz, kind text, places jsonb, gallons text)
         ON CONFLICT (url) DO UPDATE SET
           gallons = COALESCE(spill_reports.gallons, EXCLUDED.gallons),
           -- An agency's all-clear is one row, rewritten to match its page
           -- on every read; every other report is kept as first seen.
           title = CASE WHEN spill_reports.url LIKE $2 THEN EXCLUDED.title ELSE spill_reports.title END,
           published = CASE WHEN spill_reports.url LIKE $2 THEN EXCLUDED.published ELSE spill_reports.published END,
           places = CASE WHEN spill_reports.url LIKE $2 THEN EXCLUDED.places ELSE spill_reports.places END`,
        [JSON.stringify(live), `%${ALL_CLEAR}%`]
      );
      // A closure seen on a page with no dates is a row per day it is seen
      // (lib/countyStatus.ts SEEN); once it has been gone a while, the
      // page's all-clear has ended it and the old days only take up room.
      await sql.query(
        `DELETE FROM spill_reports WHERE url LIKE $1 AND published < now() - make_interval(days => $2)`,
        [`%${SEEN}%`, SEEN_DAYS]
      );
    }
    const rows = (await sql.query(
      `SELECT url, title, source, published, kind, places, gallons
         FROM spill_reports ORDER BY COALESCE(published, first_seen) DESC LIMIT $1`,
      [MAX_ROWS]
    )) as Array<{ url: string; title: string; source: string | null; published: string | Date | null; kind: SpillReport["kind"]; places: string[]; gallons: string | null }>;
    // Rows saved before the trusted-sources rule may be other news sites;
    // they are skipped here rather than deleted. Hand-cleared rows are kept.
    const stored = rows.filter((row) => row.url.startsWith("manual-clear:") || isTrustedReport(row.url, row.title)).map((row) => ({
      url: row.url,
      title: row.title,
      source: row.source,
      published: row.published == null ? null : new Date(row.published).toISOString(),
      kind: row.kind,
      places: Array.isArray(row.places) ? row.places : [],
      gallons: row.gallons,
    }));
    return mergeByUrl(stored, live);
  } catch (err) {
    console.error("[spills] database unavailable, using the live feed only:", err);
    return live;
  }
}
