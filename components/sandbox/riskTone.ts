import type { BeachData } from "@/lib/data";

// One place for the homepage's risk number and colour key, so the nearby list,
// the search results and the ticker always agree with each other and with the
// map dots (components/OverviewMap.tsx rounds the same way).

/** Today's exceedance probability as a whole percentage, clamped to 0–100. */
export function riskPercent(probability: number) {
  return Math.round(Math.max(0, Math.min(1, probability)) * 100);
}

export type RiskTone = "low" | "moderate" | "high";

export function riskTone(status: BeachData["status"]): RiskTone {
  if (status === "Not recommended") return "high";
  if (status === "Slightly elevated") return "moderate";
  return "low";
}
