import type { BeachData, ForecastDay } from "./data";

// The beach on the landing page's Free vs Pro cards. Frozen on one day on
// purpose: showing today's real reading there would hand out Pro's 3-day
// forecast for that beach for free. Only the fields the cards draw matter.
const day = (date: string, probability: number, status: ForecastDay["status"]): ForecastDay =>
  ({ date, probability, status, threshold: 0.5, verdict: null });

export const LANDING_PREVIEW_BEACH: BeachData = {
  code: "DHS113",
  name: "Manhattan Beach - 28th st",
  proseName: "Manhattan Beach",
  latitude: 33.8886,
  longitude: -118.4146,
  predictionDate: "2026-10-20",
  probability: 0.25,
  lastResult: null,
  daysSinceSample: null,
  factors: [],
  insight: "",
  drivers: [],
  conditions: {},
  status: "Normal",
  threshold: 0.5,
  verdict: null,
  noRecentSample: false,
  excRatePct: null,
  nSamples: null,
  pastDays: [],
  forecast: [
    day("2026-10-21", 0.2, "Normal"),
    day("2026-10-22", 0.6, "Not recommended"),
    day("2026-10-23", 0.4, "Slightly elevated"),
  ],
  accuracy: { windowSize: 0, matches: 0, samples: [], totalSamples: 0, totalMatches: 0 },
};
