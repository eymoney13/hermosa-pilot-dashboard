import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import Papa from "papaparse";
import { dataSlugFor, getLocation } from "./data";
import { OUTLOOK_DIR, loadRegistryForecasts, outlooksEnabled } from "./outlooks/load";
import { DUPLICATE_STATIONS } from "./outlooks/parse";

/** One beach the landing page's "see if we have your beach" search can find. */
export interface DirectoryBeach {
  name: string;
  kind: "forecast" | "outlook";
  latitude: number;
  longitude: number;
}

export interface Coverage {
  /** Beaches drawn on /california with a bacteria forecast today. */
  forecast: number;
  /** Beaches with a Water Quality Outlook and no forecast of their own. 0 while outlooks are off. */
  outlook: number;
  /** Every one of them, by name and place. No readings: the landing page gives none away. */
  beaches: DirectoryBeach[];
}

type Row = Record<string, string | undefined>;

async function rows(file: string): Promise<Row[]> {
  const text = await readFile(path.join(process.cwd(), file), "utf8");
  return Papa.parse<Row>(text, { header: true, skipEmptyLines: true }).data;
}

const coord = (v: string | undefined) => (v ? Number(v) : NaN);

/**
 * The California board's beaches, counted the way the board draws them: a
 * forecast beach is a roster or registry forecast station with a published
 * nowcast today; an outlook beach is a registry outlook station not also drawn
 * as a forecast. Each monitoring station counts once. null if the files can't
 * be read, so the page leaves the numbers and the search out.
 */
export async function californiaCoverage(): Promise<Coverage | null> {
  const config = getLocation("california");
  if (!config) return null;
  try {
    const nowcast = await rows(path.join("public", "data", dataSlugFor(config), "nowcast_latest.csv"));
    const published = new Map(nowcast.filter((r) => r.StationCode?.trim()).map((r) => [r.StationCode!.trim(), r]));

    // Forecast names as the board shows them: hand-picked names first, then the registry's.
    const names = new Map<string, string>(config.stations.map((code) => [code, config.beachNames[code] ?? code]));
    const outlookRows: Row[] = [];
    if (outlooksEnabled()) {
      for (const f of await loadRegistryForecasts({ displayNames: config.beachNames })) {
        if (!names.has(f.code)) names.set(f.code, f.name);
      }
      for (const r of await rows(path.join(OUTLOOK_DIR, "station_registry.csv"))) {
        const code = r.StationCode?.trim();
        // Same gate as the board: a hidden duplicate is not a beach.
        if (r.classification === "outlook" && code && !DUPLICATE_STATIONS.has(code)) outlookRows.push(r);
      }
    }

    const beaches: DirectoryBeach[] = [];
    for (const [code, name] of names) {
      const row = published.get(code);
      if (!row) continue;
      beaches.push({ name, kind: "forecast", latitude: coord(row.Latitude), longitude: coord(row.Longitude) });
    }
    const forecast = beaches.length;
    let outlook = 0;
    for (const r of outlookRows) {
      if (names.has(r.StationCode!.trim()) && published.has(r.StationCode!.trim())) continue;
      outlook += 1;
      beaches.push({ name: r.site_name || r.StationName || r.StationCode!, kind: "outlook", latitude: coord(r.Latitude), longitude: coord(r.Longitude) });
    }
    return { forecast, outlook, beaches: beaches.filter((b) => Number.isFinite(b.latitude) && Number.isFinite(b.longitude)) };
  } catch (err) {
    console.error("[coverage] could not list beaches:", err);
    return null;
  }
}
