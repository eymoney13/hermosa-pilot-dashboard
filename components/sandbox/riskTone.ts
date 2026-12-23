import { neptuneIndex, type BeachData } from "@/lib/data";

// One place for the homepage's risk number and colour key, so the nearby list,
// the search results and the ticker always agree with each other and with the
// map dots (components/OverviewMap.tsx rounds the same way).

/** Today's exceedance probability as a whole percentage, clamped to 0–100. */
export function riskPercent(probability: number) {
  return Math.round(Math.max(0, Math.min(1, probability)) * 100);
}

/** The Neptune Index (1–10) readers see in place of the percentage. */
export const riskIndex = neptuneIndex;

/** CSS class per band: Good, Moderate, Unhealthy for sensitive groups, Unhealthy. */
export type RiskTone = "low" | "moderate" | "sensitive" | "high";

export function riskTone(status: BeachData["status"]): RiskTone {
  if (status === "Unhealthy") return "high";
  if (status === "Sensitive") return "sensitive";
  if (status === "Moderate") return "moderate";
  return "low";
}

/** riskExplanation in a few words, for today's card on the beach page. A spill keeps its full warning. */
export function riskSummary(status: BeachData["status"], spillClosure = false) {
  if (spillClosure) return riskExplanation(status, true);
  if (status === "Good") return "Likely below the swimming limit";
  if (status === "Moderate") return "May be above the swimming limit";
  if (status === "Sensitive") return "Likely above the swimming limit";
  return "Very likely above the swimming limit";
}

/**
 * The one-line reading under a risk figure. A spill closure has already raised
 * the day's reading (lib/spills.ts), so it names the spill instead.
 */
export function riskExplanation(status: BeachData["status"], spillClosure = false) {
  if (spillClosure) return "A sewage spill has been reported at this beach. Stay out of the water until it reopens.";
  if (status === "Good") return "Bacteria levels are predicted to be below the swimming threshold.";
  if (status === "Moderate") return "Bacteria levels are elevated and may exceed the swimming threshold.";
  if (status === "Sensitive") return "Bacteria levels are predicted to exceed the swimming threshold.";
  return "Bacteria levels are predicted to be well above the swimming threshold.";
}
