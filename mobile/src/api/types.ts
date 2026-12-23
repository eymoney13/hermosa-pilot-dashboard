// What /api/v1 returns. Hand-copied from the web app's lib/mobileApi.ts and
// lib/data.ts (the server is the source of truth): change both together.

// The four Neptune Index bands (lib/data.ts): 1–3 Good, 4–5 Moderate,
// 6–7 Unhealthy for sensitive groups, 8–10 Unhealthy.
export type Status = 'Good' | 'Moderate' | 'Sensitive' | 'Unhealthy';
export type Verdict = 'Good' | 'Moderate' | 'Poor';
export type FactorDirection = 'increasing risk' | 'decreasing risk';

export interface Driver {
  factor: string;
  direction: FactorDirection;
  note?: string;
}

export interface AccuracySample {
  date: string;
  predictedExceedance: number; // percent, 0-100
  predictedUnsafe: boolean;
  labMpn: number;
  match: boolean;
}

export interface Accuracy {
  windowSize: number;
  matches: number;
  samples: AccuracySample[]; // oldest first
  totalSamples: number;
  totalMatches: number;
}

export interface OpenDay {
  date: string;
  probability: number; // 0-1
  status: Status;
  verdict?: Verdict | null;
  factors?: string[];
  drivers?: Driver[];
  locked?: false;
}

/** A day the reader's plan does not include: only its date is sent. */
export interface LockedDay {
  date: string;
  locked: true;
}

export type Day = OpenDay | LockedDay;

export interface BeachSummary {
  code: string;
  slug: string;
  name: string;
  latitude: number;
  longitude: number;
  predictionDate: string;
  probability: number; // 0-1
  status: Status;
  verdict: Verdict | null;
  spill: 'closure' | 'nearby' | null;
}

export interface BeachDetail {
  code: string;
  slug: string;
  name: string;
  latitude: number;
  longitude: number;
  predictionDate: string;
  probability: number;
  status: Status;
  verdict: Verdict | null;
  noRecentSample: boolean;
  factors: string[];
  drivers: Driver[];
  lastResult: number | string | null;
  daysSinceSample: number | null;
  pastDays: Day[];
  forecast: Day[];
  accuracy: Accuracy;
  summary: string[];
  locked?: boolean;
  spill?: { tier: 'closure' | 'nearby'; place: string };
}

export interface BeachListResponse {
  version: number;
  entitled: boolean;
  predictionDate: string;
  generatedAt: string | null;
  beaches: BeachSummary[];
}

export interface BeachDetailResponse {
  version: number;
  entitled: boolean;
  generatedAt: string | null;
  beach: BeachDetail;
  neighbors: { north: BeachSummary | null; south: BeachSummary | null };
}

export interface MeResponse {
  version: number;
  signedIn: boolean;
  entitled: boolean;
  plan: 'free' | 'pro' | 'promo' | 'lapsed';
}
