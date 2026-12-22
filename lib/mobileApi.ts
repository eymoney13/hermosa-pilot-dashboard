import "server-only";
import type { BeachData, ForecastDay } from "./data";
import { loadCaliforniaBoard } from "./californiaBoard";
import { accountStatus } from "./entitlement";
import { featuresFor } from "./features";
import { redactForEntitlement } from "./paywall";
import { beachForSlug, beachSlugs } from "./beachSlug";
import { nearestBeachNeighbors } from "./beachNeighbors";
import { buildSummary } from "./summary";

// The JSON API the iOS app reads (/api/v1/*).
//
// Same readings, same paywall as the web: the board comes from
// loadCaliforniaBoard and is redacted by redactForEntitlement before anything
// is shaped for the wire, so a free reader gets exactly what the web page
// would serialise for them and nothing more. Signed-out readers are treated
// as free, as on the shared beach pages.
//
// Auth is Clerk's: the app sends its session token as
// `Authorization: Bearer <token>`, which clerkMiddleware (proxy.ts) reads for
// /api routes just as it reads the cookie on the web.

export const API_VERSION = 1;

/** Every response depends on who is asking, so none may be shared by a cache. */
export const NO_STORE = { "Cache-Control": "private, no-store" } as const;

export function apiError(status: number, error: string) {
  return Response.json({ error }, { status, headers: NO_STORE });
}

/** A redacted day: placeholders on a locked day are dropped, not sent. */
export type ApiDay = ForecastDay | { date: string; locked: true };

function apiDay(day: ForecastDay): ApiDay {
  // lockDay (lib/paywall.ts) leaves required-field placeholders that the web
  // never renders. A client in another codebase can't be trusted to know
  // that, so they never reach it.
  return day.locked ? { date: day.date, locked: true } : day;
}

export interface BeachSummary {
  code: string;
  slug: string;
  name: string;
  latitude: number;
  longitude: number;
  predictionDate: string;
  probability: number;
  status: BeachData["status"];
  verdict: BeachData["verdict"];
  spill: "closure" | "nearby" | null;
}

function summarize(beach: BeachData, slug: string): BeachSummary {
  return {
    code: beach.code,
    slug,
    name: beach.name,
    latitude: beach.latitude,
    longitude: beach.longitude,
    predictionDate: beach.predictionDate,
    probability: beach.probability,
    status: beach.status,
    verdict: beach.verdict,
    spill: beach.spill?.tier ?? null,
  };
}

export type BeachDetail = Omit<BeachData, "pastDays" | "forecast" | "summary"> & {
  slug: string;
  pastDays: ApiDay[];
  forecast: ApiDay[];
  /** "What we're seeing" for today, as paragraphs. Always set. */
  summary: string[];
};

/**
 * Today's written summary. A locked beach already carries the free version
 * (lib/paywall.ts); for an entitled reader the web builds it in the browser
 * from the drivers (BeachCard), which a native client cannot, so it is built
 * here with the same inputs, outlook sentence included.
 */
function todaySummary(beach: BeachData): string[] {
  if (beach.summary) return beach.summary;
  const features = featuresFor("california");
  if (!features.predictionSummary) return [];
  return buildSummary({
    name: beach.proseName,
    verdict: features.binaryVerdict ? beach.verdict : null,
    date: beach.predictionDate,
    timeframe: "today",
    noRecentSample: beach.noRecentSample,
    drivers: beach.drivers,
    conditions: beach.conditions,
    forecast: beach.forecast,
    status: features.binaryVerdict ? null : beach.status,
    spillPlace: beach.spill?.tier === "closure" ? beach.spill.place : null,
  });
}

function detail(beach: BeachData, slug: string): BeachDetail {
  return {
    ...beach,
    slug,
    summary: todaySummary(beach),
    pastDays: beach.pastDays.map(apiDay),
    forecast: beach.forecast.map(apiDay),
  };
}

/** The reader's access, and the board already redacted for it. */
async function readerBoard() {
  const [board, access] = await Promise.all([loadCaliforniaBoard(), accountStatus()]);
  const beaches = redactForEntitlement(board.beaches, {
    entitled: access.entitled,
    features: featuresFor("california"),
    publicTodayInsights: true,
  });
  return { board, beaches, slugs: beachSlugs(beaches), access };
}

export async function beachList() {
  const { board, beaches, slugs, access } = await readerBoard();
  return {
    version: API_VERSION,
    entitled: access.entitled,
    predictionDate: board.predictionDate,
    generatedAt: board.generatedAt,
    beaches: beaches.map((b) => summarize(b, slugs.get(b.code)!)),
  };
}

/** One beach by slug (or station code), with its nearest neighbours; null if unknown. */
export async function beachDetail(slug: string) {
  const { board, beaches, slugs, access } = await readerBoard();
  const beach = beachForSlug(beaches, slug);
  if (!beach) return null;
  const { north, south } = nearestBeachNeighbors(beach, beaches);
  const near = (b: BeachData | undefined) => (b ? summarize(b, slugs.get(b.code)!) : null);
  return {
    version: API_VERSION,
    entitled: access.entitled,
    generatedAt: board.generatedAt,
    beach: detail(beach, slugs.get(beach.code)!),
    neighbors: { north: near(north), south: near(south) },
  };
}

export async function me() {
  const { signedIn, entitled, state } = await accountStatus();
  return { version: API_VERSION, signedIn, entitled, plan: state.kind };
}
