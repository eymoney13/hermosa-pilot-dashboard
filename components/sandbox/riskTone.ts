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

/**
 * The one-line reading under a risk figure. A spill closure has already raised
 * the day's reading (lib/spills.ts), so it names the spill instead.
 */
/** riskExplanation in a few words, for today's card on the beach page. A spill keeps its full warning. */
export function riskSummary(status: BeachData["status"], spillClosure = false) {
  if (spillClosure) return riskExplanation(status, true);
  if (status === "Normal") return "Likely below the swimming limit";
  if (status === "Slightly elevated") return "May be elevated, likely still below the limit";
  return "Likely above the swimming limit";
}

export function riskExplanation(status: BeachData["status"], spillClosure = false) {
  if (spillClosure) return "A sewage spill has been reported at this beach. Stay out of the water until it reopens.";
  if (status === "Normal") return "Bacteria levels are predicted to be below the swimming threshold.";
  if (status === "Slightly elevated") return "Bacteria levels may be elevated, but are predicted to remain below the swimming threshold.";
  return "Bacteria levels are predicted to exceed the swimming threshold.";
}
