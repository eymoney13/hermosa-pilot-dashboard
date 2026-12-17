// LA County Public Health's ocean water notices, read whole from the county's
// own site rather than from a news feed excerpt.
//
// Two things went wrong when these notices only came through Google Alerts
// (Dec 2026, Malibu):
//   - The feed skipped notices: the Dec 15 and Dec 16 releases that lifted
//     the last Malibu closures never arrived, so Surfrider stayed closed.
//   - An excerpt of a mixed notice ("Ocean Water Closure Partially Lifted
//     While Some Closures Remain in Effect") cannot say which places were
//     lifted and which stay closed; the Dec 11 one was read as a new closure
//     at the very beaches it reopened.
// The county's beach page (BEACH_PAGE) always links its latest notices, and a
// whole notice is laid out in sections, so each one is read here into up to
// two reports: what it lifted, and what it says is (still) closed.
//
// Pure functions only. Fetching lives in lib/spillStore.ts.

import type { NewsItem } from "./news";
import { classifyNewsItem, extractPlaces, type SpillReport } from "./spills";

export const BEACH_PAGE = "http://publichealth.lacounty.gov/beach/";

/** The notice links on the county beach page, as absolute URLs, newest first. */
export function countyNoticeLinks(html: string): string[] {
  const out: string[] = [];
  for (const m of html.matchAll(/href="([^"]*mediapubhpdetail\.cfm\?prid=(\d+))"/gi)) {
    const url = `http://publichealth.lacounty.gov/phcommon/public/media/mediapubhpdetail.cfm?prid=${m[2]}`;
    if (!out.includes(url)) out.push(url);
  }
  return out.sort((a, b) => prid(b) - prid(a));
}

const prid = (url: string) => Number(/prid=(\d+)/.exec(url)?.[1] ?? 0);

const ENTITIES: Record<string, string> = { "&nbsp;": " ", "&amp;": "&", "&#39;": "'", "&rsquo;": "’", "&quot;": '"', "&lt;": "<", "&gt;": ">" };

/** A notice page as one line of text. */
export function noticeText(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z#0-9]+;/gi, (e) => ENTITIES[e] ?? " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Where each section of a notice ends. The headings are upper case; the
// headline above them is not, so they are matched case-sensitively. Older
// notices have no closure heading, only the sentence (Dec 7, 2026).
const SECTION_END = /OCEAN WATER CLOSURE\b|The following locations remain|BEACH AREA WARNINGS|BEACH AREAS NOW CLEARED|REASON FOR WARNING|FOR MORE INFORMATION|These ocean waters will continue|Recorded information|#####/;

function section(text: string, start: RegExp): string | null {
  const m = start.exec(text);
  if (!m) return null;
  const rest = text.slice(m.index + m[0].length);
  const end = SECTION_END.exec(rest);
  return end ? rest.slice(0, end.index) : rest;
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

// "For Immediate Release: December 16, 2026" → noon Pacific that day. The
// release time isn't given; noon keeps a notice after anything the same
// morning and before a later day's.
function releaseDate(text: string): string | null {
  const m = /For Immediate Release:\s*([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})/i.exec(text);
  if (!m) return null;
  const month = MONTHS.indexOf(m[1].toLowerCase());
  if (month < 0) return null;
  return `${m[3]}-${String(month + 1).padStart(2, "0")}-${m[2].padStart(2, "0")}T12:00:00-08:00`;
}

// The headline: everything between the release date and the first sentence.
function headline(text: string): string {
  const m = /For Immediate Release:\s*[A-Za-z]+\s+\d{1,2},\s*\d{4}\s*(.*?)\s*(The Los Angeles County Department of Public Health|Public Health (officials|reminds|advises)|OCEAN WATER CLOSURE\b)/.exec(text);
  return (m?.[1] ?? "LA County ocean water notice").slice(0, 200);
}

/**
 * One county notice → its reports. A notice laid out in sections gives a
 * "reopen" for the places it lifted (`url#lifted`) and a "spill" for those it
 * says are closed (`url#closed`); a place in both is left closed. A
 * free-form notice (a new closure: "has issued a new ocean water closure ...
 * impacts beaches from El Matador Beach to Las Tunas Beach") is read whole by
 * the same rules as a news item.
 */
export function readCountyNotice(url: string, html: string): SpillReport[] {
  const text = noticeText(html);
  const published = releaseDate(text);
  const title = headline(text);
  const lifted = section(text, /has lifted the ocean water closures? for the following[^:]*:/i);
  // The closed list follows "...remain under ocean water closure as ... ." when
  // the notice says so, else the closure heading.
  const closed = section(text, /following (locations|areas?|beach areas?) remains? under (an )?ocean water closure[^.]*\./i)
    ?? section(text, /OCEAN WATER CLOSURE\b/);
  if (lifted == null && closed == null) {
    const body = text.slice(text.indexOf(title) + title.length).split(/Recorded information|#####/)[0];
    const item: NewsItem = { id: url, title, url, source: "LA County Public Health", published, snippet: body };
    const report = classifyNewsItem(item);
    return report ? [report] : [];
  }
  const closedIds = closed ? extractPlaces(closed, "lacounty").map((p) => p.id) : [];
  const liftedIds = lifted ? extractPlaces(lifted, "lacounty").map((p) => p.id).filter((id) => !closedIds.includes(id)) : [];
  const base = { title, source: "LA County Public Health", published, gallons: null };
  const out: SpillReport[] = [];
  if (liftedIds.length > 0) out.push({ ...base, url: `${url}#lifted`, kind: "reopen", places: liftedIds });
  if (closedIds.length > 0) out.push({ ...base, url: `${url}#closed`, kind: "spill", places: closedIds });
  return out;
}
