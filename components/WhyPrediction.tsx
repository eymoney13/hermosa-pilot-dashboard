"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Activity, ArrowDown, ArrowUp, CalendarDays, ChevronDown, CloudRain, Droplets, Factory, FlaskConical, Lock, MapPin, Moon, Sun, Thermometer, Waves, Wind, type LucideIcon } from "lucide-react";
import {
  formatRunTime,
  subtractDays,
  type Accuracy,
  type Conditions,
  type Driver,
  type FactorDirection,
} from "@/lib/data";
import {
  DIRECTION_STYLE,
  directionsByFactor,
  factorEffect,
} from "@/lib/factorEffects";
import { labSampleResult } from "@/lib/insight";
import ForecastAccuracy from "./ForecastAccuracy";

// What fills the panel on a locked beach.
//
// A SKELETON, not this beach's explanation blurred over. lib/paywall.ts strips
// the drivers, the conditions, the lab sample and the accuracy record on the
// server, so none of it is in the page to cover up — blurring in CSS would hide
// nothing from anyone who opens devtools, which is the whole reason the
// withholding happens upstream. These are grey bars shaped like the real
// sections so the panel keeps its proportions, and nothing is invented: no
// numbers, no factor names, no readings.
//
// Two blocks, not three: the forecast-confidence card renders for real below
// this, unblurred, because its headline percentage is free. A third grey block
// shaped like it would read as a second, locked copy of the panel underneath.
function LockedBody() {
  return (
    <div className="relative">
      <div
        aria-hidden="true"
        className="pointer-events-none select-none space-y-5 blur-[3px]"
      >
        <div className="space-y-2">
          <div className="h-2.5 w-24 rounded bg-gray-200" />
          <div className="h-8 w-full rounded bg-gray-100" />
        </div>
        <div className="space-y-2.5">
          <div className="h-2.5 w-40 rounded bg-gray-200" />
          {["w-5/6", "w-3/4", "w-4/5", "w-2/3"].map((w) => (
            <div key={w} className="flex gap-3">
              <div className="h-3 w-3 shrink-0 rounded bg-gray-200" />
              <div className={`h-3 rounded bg-gray-200 ${w}`} />
            </div>
          ))}
        </div>
      </div>

      {/* Small and centred, not a panel of its own. Without something saying
          so, a blurred block reads as a page that failed to load rather than
          one with more behind it. */}
      <div className="absolute inset-0 flex items-center justify-center">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/90 px-3 py-1.5 text-xs font-medium text-gray-600 shadow-sm ring-1 ring-gray-200">
          <Lock className="h-3.5 w-3.5 text-[#2563EB]" aria-hidden="true" />
          Available with Neptune Pro
        </span>
      </div>
    </div>
  );
}

// "10/26/2026", the way the Latest Sample table reads.
function formatSampleDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "2-digit",
    day: "2-digit",
    year: "numeric",
  });
}

// The day the sample was taken, relative to the day being viewed.
// predictionDate is the selected day's date, so a past day shows the sample
// that was latest as of that date, not a future one.
function sampleDateFor(
  daysSinceSample: number | null,
  predictionDate: string,
): string | null {
  if (daysSinceSample == null) return null;
  return formatSampleDate(subtractDays(predictionDate, daysSinceSample));
}

// The latest lab sample, laid out like the outlook pages' Latest Samples
// (components/outlooks/OutlookParts.tsx): a level key, then a Date /
// Enterococcus / Result table, with the result in words.
const SAMPLE_LEVELS = [
  { name: "Low", range: "0–35", text: "text-[#2d8a4e]", dot: "bg-[#2d8a4e]" },
  { name: "Moderate", range: "36–103", text: "text-[#8a6d0b]", dot: "bg-[#d5c82e]" },
  { name: "High", range: "≥104", text: "text-[#e8502e]", dot: "bg-[#e8502e]" },
] as const;

function sampleLevel(mpn: number) {
  return SAMPLE_LEVELS[mpn >= 104 ? 2 : mpn > 35 ? 1 : 0];
}

function LatestSample({ rows }: { rows: { date: string | null; mpn: number }[] }) {
  return (
    <div>
      <h3 className="text-[15px] font-bold text-gray-900">Latest Sample</h3>
      <table className="mt-2 w-full border-collapse text-[13px]">
        <thead>
          <tr>
            <th scope="col" className="border-b-2 border-[#d9dee3] pb-1.5 pr-2 text-left font-semibold text-gray-900">Date</th>
            <th scope="col" className="border-b-2 border-[#d9dee3] pb-1.5 pr-2 text-center font-semibold text-gray-900">Enterococcus</th>
            <th scope="col" className="border-b-2 border-[#d9dee3] pb-1.5 text-right font-semibold text-gray-900">Result</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ date, mpn }, i) => {
            const level = sampleLevel(mpn);
            return (
              <tr key={`${date}-${i}`}>
                <td className="border-b border-[#e3e7eb] py-2 pr-2 text-left tabular-nums text-gray-700">{date ?? "—"}</td>
                <td className="border-b border-[#e3e7eb] py-2 pr-2 text-center tabular-nums text-gray-700">
                  {Math.round(mpn).toLocaleString("en-US")}
                </td>
                <td className={`border-b border-[#e3e7eb] py-2 text-right font-medium ${level.text}`}>
                  {level.name} Bacteria
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <ul
        className="mt-2 flex flex-wrap gap-x-3.5 gap-y-1 text-xs text-gray-500"
        aria-label="Enterococcus levels"
      >
        {SAMPLE_LEVELS.map((l) => (
          <li key={l.name} className="inline-flex items-center gap-1">
            <i className={`inline-block h-1.5 w-1.5 rounded-full ${l.dot}`} aria-hidden="true" />
            <b className={`font-semibold ${l.text}`}>{l.name}</b> {l.range}
          </li>
        ))}
      </ul>
    </div>
  );
}

// The arrow beside a factor, pointing the way that factor is taking water
// quality: red up for worse, green down for cleaner. Nothing renders for a
// factor whose direction the backend did not publish, since the same factor
// reads both ways on different days and a guessed arrow would be a coin flip
// drawn as a fact.
// Factor icons for the contributing-factors list: a small tinted tile per
// factor, picked by what the factor is about. Unknown labels get a neutral one.
const FACTOR_ICONS: { test: RegExp; Icon: LucideIcon; color: string; bg: string }[] = [
  { test: /rain|wet weather/i, Icon: CloudRain, color: "#3b6fb6", bg: "#e7effa" },
  { test: /river|discharge/i, Icon: Droplets, color: "#3b6fb6", bg: "#e7effa" },
  { test: /sewer|outfall/i, Icon: Factory, color: "#7a5a3a", bg: "#f3ece4" },
  { test: /lunar/i, Icon: Moon, color: "#5b6bb0", bg: "#eceffa" },
  { test: /tide|tidal|wave/i, Icon: Waves, color: "#246f72", bg: "#e3f1f0" },
  { test: /wind/i, Icon: Wind, color: "#4d6a6c", bg: "#e8eeee" },
  { test: /solar|sun/i, Icon: Sun, color: "#9a6a12", bg: "#fbf0dc" },
  { test: /temperature/i, Icon: Thermometer, color: "#b4532f", bg: "#fbebe4" },
  { test: /bacteria|sample|exceedance/i, Icon: FlaskConical, color: "#6b4fa0", bg: "#f0ebf8" },
  { test: /season|time of year|weekend/i, Icon: CalendarDays, color: "#4d6a6c", bg: "#e8eeee" },
  { test: /beach|location|orientation/i, Icon: MapPin, color: "#4d6a6c", bg: "#e8eeee" },
];
function factorIcon(factor: string) {
  return FACTOR_ICONS.find((f) => f.test.test(factor)) ?? { Icon: Activity, color: "#4d6a6c", bg: "#e8eeee" };
}

// How far a factor's bar reaches from the centre line. The model publishes a
// ranked list with a direction for each factor, not a size, so the length
// follows the rank: the top factor reaches the end, each one after a little
// less. It shows order and direction, never a measured strength.
const RANK_REACH = [100, 78, 60, 46, 36, 28];

function ImpactBar({ direction, rank }: { direction: FactorDirection; rank: number }) {
  const reach = RANK_REACH[Math.min(rank, RANK_REACH.length - 1)] / 2;
  const up = direction === "increasing risk";
  const { color } = DIRECTION_STYLE[direction];
  return (
    <span className="relative block h-2 rounded-full bg-[#eceeec]" aria-hidden="true">
      <span
        className="absolute inset-y-0"
        style={{
          background: color,
          width: `${reach}%`,
          ...(up ? { left: "50%", borderRadius: "0 999px 999px 0" } : { right: "50%", borderRadius: "999px 0 0 999px" }),
        }}
      />
      <span className="absolute -inset-y-[3px] left-1/2 -ml-px w-0.5 bg-[#173a3c]" />
    </span>
  );
}

// "↑ Raises" / "↓ Lowers" as a small tinted pill. The words carry the meaning
// for screen readers and anyone who can't tell the red from the green.
function DirectionTag({ direction }: { direction: FactorDirection | undefined }) {
  if (!direction) return null;
  const up = direction === "increasing risk";
  const { color } = DIRECTION_STYLE[direction];
  const Icon = up ? ArrowUp : ArrowDown;
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold"
      style={{ color, background: up ? "#fbe9e5" : "#e5f3ea" }}
    >
      <Icon className="h-3 w-3" strokeWidth={2.6} aria-hidden="true" />
      {up ? "Raises risk" : "Lowers risk"}
    </span>
  );
}

// Matches the duration-[250ms] on the panel below. Tailwind needs that as a
// literal class, so the two cannot share one constant; keep them in step.
const PANEL_TRANSITION_MS = 250;

export default function WhyPrediction({
  figures,
  factors,
  drivers,
  conditions,
  lastResult,
  daysSinceSample,
  predictionDate,
  accuracy,
  hidePercent,
  hideContributingFactors = false,
  showAccuracyPercent = false,
  locked = false,
  prominentToggle = false,
  alwaysExpanded = false,
  title,
  showAccuracy = true,
  updatedAt = null,
  factorsLock,
}: {
  /**
   * A visitor without an account: the numbered factors are drawn blurred and
   * out of reach, with this (the way to a free account) on top. The heading
   * and its explanation stay readable.
   */
  factorsLock?: ReactNode;
  // Everything that sits above the contributing factors in this panel: the
  // probability readout, the risk key, and the week by the numbers. Passed as a
  // node rather than rebuilt here, because the tier palette, the band copy, the
  // percentage formatting and the day strip all live in BeachCard, and
  // splitting them across two files to move a block down the page would have
  // been the expensive way to do it.
  figures?: ReactNode;
  prominentToggle?: boolean;
  alwaysExpanded?: boolean;
  title?: string;
  showAccuracy?: boolean;
  /** When the forecast run finished (ISO); adds "Updated at 4:12 AM" after the factors' intro. */
  updatedAt?: string | null;
  factors: string[];
  // The same ranking as `factors`, carrying the direction the model gave each
  // one. Supplies the "how" under each listed factor.
  drivers: Driver[];
  // The day's measured conditions. Only the rain figures are read, by the rain
  // factors, which state a depth rather than a direction. Optional because a
  // board whose backend publishes no conditions still renders this list, just
  // with the direction-only wording.
  conditions?: Conditions;
  lastResult: number | string | null;
  daysSinceSample: number | null;
  predictionDate: string;
  accuracy: Accuracy;
  hidePercent: boolean;
  // Passed straight through: whether the accuracy panel leads with this site's
  // whole-record percentage (see FeatureFlags.siteAccuracyPercent).
  showAccuracyPercent?: boolean;
  /**
   * This beach's explanation was withheld from the payload for an unentitled
   * reader (see lib/paywall.ts). The panel still opens — a disclosure that
   * refuses to open tells the reader nothing about why — but what is inside is
   * a blurred skeleton. Nothing real is being covered up: there is no drivers
   * list, no conditions and no accuracy record in the page to cover.
   */
  locked?: boolean;
  // Boards whose written summary already explains the drivers in prose, where a
  // ranked list of the same feature names underneath adds nothing.
  hideContributingFactors?: boolean;
}) {
  // Pacific time: every board this panel serves is on the California coast.
  const updatedTime = formatRunTime(updatedAt, "America/Los_Angeles");
  const [open, setOpen] = useState(false);
  // True only once the expand animation has finished. The panel has to clip
  // while it is collapsed and while it is moving, or the content spills out of
  // a row that is still shorter than it is. But clipping a panel that has
  // finished opening also clips anything trying to escape it, and the
  // probability readout's tooltip opens upward from the very first row: on
  // desktop it is absolutely positioned, so it was drawn straight into the
  // clipped region and never appeared. Mobile pins the same tooltip with
  // position:fixed, which ignores clipping ancestors, which is why it worked
  // there and only there.
  const [expanded, setExpanded] = useState(false);

  // Driven by a timer rather than by transitionend, which only fires if the
  // transition actually runs. It does not in a backgrounded tab, and not at all
  // in a browser that cannot interpolate grid-template-rows, and either case
  // would leave the panel clipped for good and the tooltip invisible with no
  // way back. A timer always fires, and being early or late by a frame costs
  // nothing: the worst case is that the clip lifts slightly before the row has
  // finished growing.
  // Only ever schedules the unclip. Re-clipping happens in the toggle below,
  // where it is an event and not a cascading render.
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => setExpanded(true), PANEL_TRANSITION_MS);
    return () => clearTimeout(t);
  }, [open]);
  const sampleDate = sampleDateFor(daysSinceSample, predictionDate);
  const labResult = labSampleResult(lastResult);
  const directions = directionsByFactor(drivers);
  const notes = new Map(drivers.filter((d) => d.note).map((d) => [d.factor, d.note as string]));

  // With the factors hidden and no lab sample to report, the disclosure would
  // be a toggle guarding a single card, under a heading describing content that
  // is no longer there. So the accuracy panel stands on its own.
  //
  // Note this deliberately does NOT fall through to the early return below.
  // That return exists for days with nothing to show, and reaching it here would
  // take the accuracy panel out with the factors, the opposite of the intent.
  if (showAccuracy && hideContributingFactors && !labResult && !figures) {
    return (
      <div className="border-t border-gray-100 pt-6">
        <ForecastAccuracy
          accuracy={accuracy}
          hidePercent={hidePercent}
          showOverallPercent={showAccuracyPercent}
          locked={locked}
        />
      </div>
    );
  }

  // Forecast/future days have no saved factors or lab sample. The figures still
  // have something to say about them, though, so it alone keeps the panel alive:
  // returning null here would take the probability and the key off a forecast
  // day entirely, which is not a move of the block but a loss of it.
  if (!locked && factors.length === 0 && !labResult && !figures) return null;

  return (
    <div className="border-t border-gray-100">
      {!alwaysExpanded && <button
        type="button"
        onClick={() => {
          // Clip again the moment a collapse starts, not when it ends.
          setExpanded(false);
          setOpen((o) => !o);
        }}
        aria-expanded={open}
        aria-controls="why-prediction-panel"
        className={prominentToggle ? "w-full min-h-16 py-4 flex justify-between items-center gap-4 text-left text-base font-semibold text-gray-900 hover:text-gray-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gray-700 transition-colors cursor-pointer" : "w-full py-3 flex justify-between items-center text-xs uppercase tracking-wider text-gray-500 hover:text-gray-700 transition-colors"}
      >
        {/* Capitalised in CSS, not typed in capitals: a screen reader gets
            the sentence as written rather than spelling out an acronym, and
            the source stays readable. tracking-wider because caps set at
            normal spacing close up — the same pairing the section labels
            inside this panel already use. */}
        <span>{title ?? "What’s affecting the water quality?"}{prominentToggle && !title && <span className="mt-1 block text-xs font-normal normal-case tracking-normal text-gray-500">{open ? "Hide details" : "Explore the factors behind this reading"}</span>}</span>
        <ChevronDown
          className={`h-4 w-4 transition-transform duration-200 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>}
      <div
        id="why-prediction-panel"
        className="grid transition-[grid-template-rows] duration-[250ms] ease-out"
        style={{ gridTemplateRows: alwaysExpanded || open ? "1fr" : "0fr" }}
        aria-hidden={!alwaysExpanded && !open}
      >
        {/* grid-rows 0fr/1fr collapse: animates cleanly regardless of content
            height, so the nested Forecast-accuracy card can expand without
            being clipped (a fixed max-height could not accommodate it). */}
        <div className={alwaysExpanded || expanded ? "overflow-visible" : "overflow-hidden"}>
          <div className={`${alwaysExpanded ? "pt-5 " : ""}pb-5 space-y-6`}>
            {locked && <LockedBody />}
            {!locked && figures}

            {!hideContributingFactors && factors.length > 0 && (
              <div>
                <h3 className="text-[17px] font-bold text-gray-900 mb-2">
                  Top Contributing Factors
                </h3>
                <p className="text-xs text-gray-500 mb-3">
                  These factors influence the model’s prediction, pushing risk up or down.
                  {updatedTime && <> Updated at {updatedTime}.</>}
                </p>
                <div className={factorsLock ? "relative" : undefined}>
                {factors.some((f) => directions.has(f)) && (
                  <div className="mb-1 flex justify-between text-[11px] font-semibold" aria-hidden="true">
                    <span style={{ color: DIRECTION_STYLE["decreasing risk"].color }}>← Lowers risk</span>
                    <span style={{ color: DIRECTION_STYLE["increasing risk"].color }}>Raises risk →</span>
                  </div>
                )}
                <ol className={`text-sm text-gray-700${factorsLock ? " blur-[6px] select-none pointer-events-none" : ""}`} inert={factorsLock ? true : undefined} aria-hidden={factorsLock ? true : undefined}>
                  {factors.map((factor, i) => {
                    // Explanation sits under its own factor rather than in one
                    // list further down, so a reader never has to count rows to
                    // work out which line belongs to which name.
                    const direction = directions.get(factor);
                    const effect = notes.get(factor) ?? factorEffect(factor, direction, conditions);
                    const { Icon, color, bg } = factorIcon(factor);
                    return (
                      <li key={`${factor}-${i}`} className="flex flex-col gap-2 border-b border-[#e9ece9] py-3 last:border-b-0">
                        <span className="flex items-center gap-2.5">
                          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[9px]" style={{ background: bg, color }}>
                            <Icon className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                          </span>
                          <span className="min-w-0 flex-1 text-[15px] font-semibold text-[#173a3c]">{factor}</span>
                          <DirectionTag direction={direction} />
                        </span>
                        {direction && <ImpactBar direction={direction} rank={i} />}
                        {effect && <span className="text-[13px] leading-snug text-gray-600">{effect}</span>}
                      </li>
                    );
                  })}
                </ol>
                {factorsLock && <div className="absolute inset-0 grid place-items-center">{factorsLock}</div>}
                </div>
              </div>
            )}

            {labResult && (
              <LatestSample rows={[{ date: sampleDate, mpn: Number(lastResult) }]} />
            )}

            {showAccuracy && <ForecastAccuracy
              accuracy={accuracy}
              hidePercent={hidePercent}
              showOverallPercent={showAccuracyPercent}
              locked={locked}
            />}
          </div>
        </div>
      </div>
    </div>
  );
}
