import type { BeachData } from "../data";
import type {
  BeachSite,
  GrandfatherReason,
  LabResult,
  LabYear,
  OutlookHeadlineKey,
  OutlookInfluence,
  OutlookNetwork,
  Reliability,
  SiteStation,
  StationInfo,
  StationOutlook,
} from "./types";

/**
 * Pure parsing and assembly for Water Quality Outlooks: no file system, no env.
 *
 * Every object is built field by field from an allow-list. Rows are never
 * spread, so an unexpected CSV column (say a probability someone adds to the
 * pipeline later) cannot ride along into an outlook. `assertNoPredictionFields`
 * re-checks the finished outlook objects as a second line of defence.
 */

export type CsvRow = Record<string, string | undefined>;

/** How old the newest outlook may be before the UI must call it out. */
export const STALE_AFTER_HOURS = 36;
/** Recent lab results sent with the page; the full history can be fetched per beach later. */
export const LABS_PER_STATION = 12;

/**
 * Plain-language level for a lab result: Low 0–35, Moderate 36–103, High 104+
 * (104 MPN is California's single-sample Enterococcus standard).
 */
export function sampleLevel(mpn: number): "Low" | "Moderate" | "High" {
  return mpn >= 104 ? "High" : mpn > 35 ? "Moderate" : "Low";
}

/** How many of a station's samples in the year before `now` came back below 104 MPN. */
export function labYear(labs: LabResult[], now: Date): LabYear | null {
  const since = new Date(now.getTime() - 365 * 86_400_000).toISOString().slice(0, 10);
  const year = labs.filter((l) => l.sampleDate >= since);
  if (year.length === 0) return null;
  return { samples: year.length, belowLimit: year.filter((l) => l.resultMpn < 104).length, since };
}

const HEADLINE_KEYS: ReadonlySet<string> = new Set<OutlookHeadlineKey>([
  "data_unavailable", "runoff_today", "post_storm", "recent_rain", "river_discharge",
  "multiple", "large_tide", "dry", "typical",
]);
const RELIABILITY: ReadonlySet<string> = new Set<Reliability>(["strong", "fair", "grandfathered"]);
const REASONS: ReadonlySet<string> = new Set<GrandfatherReason>([
  "insufficient_exceedances", "below_requirements",
]);
const INFLUENCE_STATUS = new Set(["notable", "context", "unavailable"]);
const DATA_STATUS = new Set(["complete", "partial", "unavailable"]);

/** Keys that would mean a prediction reached an outlook object. */
const FORBIDDEN_KEY = /prob|predict|risk|neptune_?index|mpn_?label|estimated|threshold|shap|top_?factor|verdict|status_?band|accuracy|forecast/i;

function str(v: string | undefined): string {
  return (v ?? "").trim();
}

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

/** "DHS104-Santa Monica State Beach, Los Angeles" → "Santa Monica State Beach". */
export function cleanStationName(code: string, cedenName: string): string {
  let n = cedenName.trim();
  if (n.startsWith(`${code}-`)) n = n.slice(code.length + 1);
  n = n.replace(/,\s*[^,]+$/, "").trim();
  return n || code;
}

/**
 * The standard outlook variables, in display order. Every outlook shows exactly
 * these; anything else the pipeline sends (waves, water temperature, rain today,
 * older rain) is dropped. A variable that didn't arrive is shown as unavailable,
 * never left out, so every beach reads the same way.
 */
export const OUTLOOK_VARIABLES = [
  { key: "rain_prior3", label: "Rain in the past 3 days" },
  // Today's rain is mostly a weather forecast when the update runs. It backs
  // the "Elevated runoff potential" headline, so it is shown alongside it.
  { key: "rain_today", label: "Rain today (estimated)" },
  { key: "tide", label: "Tidal range today" },
] as const;

export function parseInfluences(json: string): OutlookInfluence[] {
  return standardInfluences(parseRawInfluences(json));
}

function standardInfluences(raw: OutlookInfluence[]): OutlookInfluence[] {
  const byKey = new Map(raw.map((i) => [i.key, i]));
  return OUTLOOK_VARIABLES.map(({ key, label }) => {
    const found = byKey.get(key);
    return found ? { ...found, label } : {
      key, label, value: null, unit: "", display: "", status: "unavailable", detail: "Not received today", ageDays: null,
    };
  });
}

/**
 * Explanation sentences about factors the site no longer shows. The pipeline
 * still writes them; they are cut here so the text only talks about what the
 * reader can see on the page.
 */
const RETIRED_SENTENCES = [
  /About (?:less than )?[0-9.]+ in of rain fell 4 to 7 days ago\. Runoff effects usually fade within a few days of rain but can persist near creek and drain outlets\.\s*/,
  /Waves are higher than usual for this location \([^)]*\), which can stir up sand and sediment near shore\.\s*/,
  /Sunlight was below what is usual here for this month\.(?: Sunlight helps break down bacteria[^.]*\.)?\s*/,
];

/**
 * "Recent rainfall influence" (rain 4–7 days ago) is retired. Such a day falls
 * through to the next headline the pipeline's rules would pick: a high river,
 * then a large tide, else typical. "Dry" can't apply: that rain was at least
 * 0.1 in within the week. Mirrors `outlook_rules.py` in project-neptune.
 */
function retireRecentRain(
  key: OutlookHeadlineKey, headline: string, explanation: string, raw: OutlookInfluence[],
): { key: OutlookHeadlineKey; headline: string; explanation: string } {
  const notable = (k: string) => raw.some((i) => i.key === k && i.status === "notable");
  let text = explanation;
  for (const re of RETIRED_SENTENCES) text = text.replace(re, "");
  text = text.trim();
  // "Multiple" means rain plus a high river; without the old rain it is the river alone.
  if (key !== "recent_rain" && key !== "multiple") return { key, headline, explanation: text };
  const rainDriven = raw.some((i) => (i.key === "rain_today" || i.key === "rain_prior3") && i.value !== null && i.value >= 2.54);
  if (key === "multiple" && rainDriven) return { key, headline, explanation: text };
  if (notable("river")) return { key: "river_discharge", headline: "Increased river discharge", explanation: text };
  if (key === "multiple") return { key, headline, explanation: text };
  if (notable("tide")) return { key: "large_tide", headline: "Large tidal range", explanation: text };
  const p3 = raw.find((i) => i.key === "rain_prior3");
  const light = p3 && p3.value !== null && p3.value >= 0.25 ? `; there was light rain (${p3.display}) over the past 3 days` : "";
  return {
    key: "typical",
    headline: "Typical seasonal conditions",
    explanation: `No unusual environmental conditions stand out today${light}. Sources not reflected in weather data, such as drain flow, birds or sewage spills, can still affect water quality.`,
  };
}

function parseRawInfluences(json: string): OutlookInfluence[] {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return [];
  }
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((r): OutlookInfluence[] => {
    if (!r || typeof r !== "object") return [];
    const o = r as Record<string, unknown>;
    const status = String(o.status ?? "");
    if (!INFLUENCE_STATUS.has(status)) return [];
    return [{
      key: String(o.key ?? ""),
      label: String(o.label ?? ""),
      value: num(o.value),
      unit: String(o.unit ?? ""),
      display: String(o.display ?? ""),
      status: status as OutlookInfluence["status"],
      detail: String(o.detail ?? ""),
      ageDays: num(o.age_days),
    }];
  });
}

export function parseOutlook(row: CsvRow): StationOutlook | null {
  const key = str(row.headline_key);
  const status = str(row.data_status);
  if (!HEADLINE_KEYS.has(key) || !DATA_STATUS.has(status)) return null;
  const raw = parseRawInfluences(row.influences ?? "[]");
  const h = retireRecentRain(key as OutlookHeadlineKey, str(row.headline), str(row.explanation), raw);
  return {
    inputsDate: str(row.inputs_date) || null,
    generatedAt: str(row.generated_at),
    dataStatus: status as StationOutlook["dataStatus"],
    headlineKey: h.key,
    headline: h.headline,
    explanation: h.explanation,
    influences: standardInfluences(raw),
    disclaimer: str(row.disclaimer),
  };
}

export function parseLab(row: CsvRow): LabResult | null {
  const date = str(row.sample_date);
  const mpn = num(row.result_mpn);
  const standard = num(row.standard_mpn);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || mpn === null || standard === null) return null;
  return {
    sampleDate: date,
    display: str(row.display),
    resultMpn: mpn,
    qualifier: str(row.qualifier),
    exceedsStandard: str(row.exceeds_standard) === "1",
    standardMpn: standard,
    units: str(row.units) || "MPN/100 mL",
  };
}

export function assertNoPredictionFields(value: unknown, path = "outlook"): void {
  if (Array.isArray(value)) {
    value.forEach((v, i) => assertNoPredictionFields(v, `${path}[${i}]`));
    return;
  }
  if (!value || typeof value !== "object") return;
  for (const [k, v] of Object.entries(value)) {
    if (FORBIDDEN_KEY.test(k)) throw new Error(`Prediction field "${k}" found at ${path}`);
    assertNoPredictionFields(v, `${path}.${k}`);
  }
}

/**
 * A forecast's reliability cell: "" is a forecast released with no label
 * (null); a known label is itself; anything else (a typo, a new label this
 * site doesn't know) is undefined and the station is not shown.
 */
export function parseReliability(raw: string | undefined): Reliability | null | undefined {
  const rel = str(raw);
  if (rel === "") return null;
  return RELIABILITY.has(rel) ? (rel as Reliability) : undefined;
}

type RegistryRow =
  | { kind: "outlook"; station: StationInfo }
  | { kind: "forecast"; station: StationInfo; reliability: Reliability | null };

/**
 * HIDDEN, NOT RETIRED: stations from the December 2026 release that sample the
 * same spot as a beach already on the board, so on the map and in search they
 * read as the same beach twice. Each sits within ~115 m of its original; the
 * next-closest new station is 361 m from anything existing (PB4, a separate
 * Pismo sampling point), so this list is the whole of the overlap.
 *
 *   DHS113B  56 m from DHS113   "Manhattan Beach - 28th st"
 *   DHS115B  93 m from DHS115   "Hermosa Beach - Herondo St"
 *   DHS103B  56 m from DHS103   "Will Rogers State Beach"
 *   DHS002  114 m from DPH 002B "Malibu - Surfrider Beach"
 *
 * project-neptune keeps publishing them, so dropping a code from this set
 * shows it again with no backfill. Filtered here, in the single registry gate,
 * so the map, the list, search and alert sign-up all agree.
 */
export const DUPLICATE_STATIONS: ReadonlySet<string> = new Set(["DHS113B", "DHS115B", "DHS103B", "DHS002"]);

/**
 * One registry row as the public site sees it, or null when it must not be
 * shown: unreleased, a duplicate of a station already shown, no beach site, no
 * coordinates, or a forecast whose label is not one we know. The single gate
 * for both the outlook network and the /california forecast roster, so the two
 * can't disagree about what is public.
 */
function registryRow(r: CsvRow, displayNames: Record<string, string>): RegistryRow | null {
  const code = str(r.StationCode);
  const cls = str(r.classification);
  const siteId = str(r.site_id);
  const lat = num(r.Latitude);
  const lon = num(r.Longitude);
  if (!code || !siteId || lat === null || lon === null) return null;
  if (DUPLICATE_STATIONS.has(code)) return null;
  if (cls !== "forecast" && cls !== "outlook") return null;   // unreleased never leaves the server
  const station: StationInfo = {
    code,
    name: displayNames[code] ?? cleanStationName(code, str(r.StationName)),
    latitude: lat,
    longitude: lon,
    county: str(r.county),
    siteId,
  };
  if (cls === "outlook") return { kind: "outlook", station };
  const reliability = parseReliability(r.reliability);
  if (reliability === undefined) {
    // Loud in the logs, absent from the page: a mistyped label must not
    // quietly turn into a forecast with no label.
    console.error(`[outlooks] forecast ${code} has unknown reliability "${str(r.reliability)}"; not shown`);
    return null;
  }
  return { kind: "forecast", station, reliability };
}

/** A registry forecast station, as the /california roster needs it. */
export interface RegistryForecast {
  code: string;
  name: string;
  county: string;
  siteId: string;
}

/**
 * Every forecast station the registry has released, in registry order. The
 * prediction itself still comes from the board's published nowcast: a station
 * listed here with no nowcast row today is simply not drawn.
 */
export function registryForecasts(registry: CsvRow[], displayNames: Record<string, string>): RegistryForecast[] {
  const out: RegistryForecast[] = [];
  for (const r of registry) {
    const row = registryRow(r, displayNames);
    if (row?.kind !== "forecast") continue;
    const { code, name, county, siteId } = row.station;
    out.push({ code, name, county, siteId });
  }
  return out;
}

export interface AssembleInput {
  registry: CsvRow[];
  outlooks: CsvRow[];
  labs: CsvRow[];
  forecastBeaches: BeachData[];
  displayNames: Record<string, string>;
  now: Date;
}

export function assembleNetwork(input: AssembleInput): OutlookNetwork {
  const outlookBy = new Map<string, StationOutlook>();
  for (const r of input.outlooks) {
    const o = parseOutlook(r);
    if (o) outlookBy.set(str(r.StationCode), o);
  }
  const labsBy = new Map<string, LabResult[]>();
  for (const r of input.labs) {
    const l = parseLab(r);
    if (!l) continue;
    const code = str(r.StationCode);
    const list = labsBy.get(code) ?? [];
    list.push(l);
    labsBy.set(code, list);
  }
  for (const list of labsBy.values()) list.sort((a, b) => b.sampleDate.localeCompare(a.sampleDate));
  const beachBy = new Map(input.forecastBeaches.map((b) => [b.code, b]));

  const sites = new Map<string, { name: string; county: string; verified: boolean; stations: SiteStation[] }>();
  for (const r of input.registry) {
    const row = registryRow(r, input.displayNames);
    if (!row) continue;
    const { station } = row;
    const code = station.code;
    const siteId = station.siteId;
    const outlook = outlookBy.get(code) ?? null;
    const allLabs = labsBy.get(code) ?? [];
    const labs = allLabs.slice(0, LABS_PER_STATION);
    const year = labYear(allLabs, input.now);
    let entry: SiteStation;
    if (row.kind === "forecast") {
      const why = str(r.reliability_reason);
      entry = {
        kind: "forecast",
        station,
        reliability: row.reliability,
        reliabilityReason: row.reliability === "grandfathered" && REASONS.has(why) ? (why as GrandfatherReason) : null,
        beach: beachBy.get(code) ?? null,
        outlook,
        labs,
        labYear: year,
      };
    } else {
      entry = { kind: "outlook", station, outlook, labs, labYear: year };
      assertNoPredictionFields(entry, `station ${code}`);
    }
    const site = sites.get(siteId) ?? {
      name: str(r.site_name) || station.name,
      county: station.county,
      verified: str(r.site_verified) === "true",
      stations: [],
    };
    site.stations.push(entry);
    site.verified = site.verified && str(r.site_verified) === "true";
    sites.set(siteId, site);
  }

  const out: BeachSite[] = [...sites.entries()].map(([id, s]) => {
    const stations = [...s.stations].sort((a, b) =>
      a.kind === b.kind ? b.station.latitude - a.station.latitude : a.kind === "forecast" ? -1 : 1);
    const lat = stations.reduce((t, x) => t + x.station.latitude, 0) / stations.length;
    const lon = stations.reduce((t, x) => t + x.station.longitude, 0) / stations.length;
    return {
      id,
      name: s.name,
      county: s.county,
      latitude: lat,
      longitude: lon,
      stations,
      hasForecast: stations.some((x) => x.kind === "forecast"),
      leadStationCode: stations[0].station.code,
      multiStation: stations.length > 1,
      verified: s.verified,
    };
  }).sort((a, b) => b.latitude - a.latitude);

  const all = out.flatMap((s) => s.stations);
  const generated = [...outlookBy.values()].map((o) => o.generatedAt).filter(Boolean).sort();
  const inputs = [...outlookBy.values()].map((o) => o.inputsDate).filter((d): d is string => !!d).sort();
  const newest = generated.at(-1) ?? null;
  const ageHours = newest ? (input.now.getTime() - Date.parse(newest)) / 3_600_000 : Infinity;
  return {
    sites: out,
    generatedAt: newest,
    inputsDate: inputs.at(-1) ?? null,
    stale: !(ageHours <= STALE_AFTER_HOURS),
    counts: {
      stations: all.length,
      forecastStations: all.filter((x) => x.kind === "forecast").length,
      outlookStations: all.filter((x) => x.kind === "outlook").length,
      beaches: out.length,
    },
  };
}
