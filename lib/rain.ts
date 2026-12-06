import type { Conditions, RainSpell } from "./data";

// One place that decides what counts as rain, how much fell, and how to say the
// depth out loud.
//
// WHY THIS MODULE EXISTS. The summary paragraph and the contributing-factor
// list each used to answer "was there rain?" on their own, and they answered it
// differently. On a 0.7 mm day at Hermosa (Herondo St) the summary said "there
// has been no real rain" while the factor list directly underneath said "recent
// rain is washing bacteria off streets and storm drains into the water" -- the
// summary comparing a 4-day total against a runoff threshold, the factor list
// reading a SHAP sign that is non-zero for any rain at all. Both were right by
// their own rule and the card contradicted itself, with the number that would
// have reconciled them printed nowhere.
//
// So the rule lives here once, and both surfaces name the depth.

/**
 * The depth at which runoff starts to matter, 0.1 in.
 *
 * Not a round number picked for prose: it is the same cutoff the model's own
 * `wet` feature uses (precip over 3 days > 2.54 mm), so the text calls a day wet
 * exactly when the model does. Below it, a few tenths of a millimetre is dew on
 * the pavement, not a runoff event.
 */
export const WET_MM = 2.54;

/** What the day's rain amounts to, in the only three sizes worth wording. */
export type RainState = "none" | "trace" | "wet";

/**
 * Total rain behind one day: the day itself plus the three days before it.
 *
 * Null when the backend published neither figure, which is not the same as
 * zero -- a stale weather feed blanks these fields, and a blanked feed must not
 * be narrated as a dry spell. Callers fall back to wording that names no depth.
 */
export function rainTotalMm(c: Conditions | undefined): number | null {
  const today = c?.rainTodayMm;
  const prior = c?.rainPrior3dMm;
  if (today == null && prior == null) return null;
  return (today ?? 0) + (prior ?? 0);
}

/**
 * Which of the three states a depth falls in.
 *
 * `trace` is the state that did not exist before and caused the contradiction:
 * more than nothing, less than a runoff event. It reads as dry in the summary
 * and as rain in the model, and the only honest description says both.
 */
export function rainState(mm: number): RainState {
  if (mm <= 0) return "none";
  if (mm < WET_MM) return "trace";
  return "wet";
}

/** Format source rainfall in inches, preserving small nonzero amounts. */
export function rainDepth(mm: number): string {
  const inches = mm / 25.4;
  if (inches > 0 && inches < 0.01) return "<0.01 inches";
  return `${inches.toFixed(2)} inches`;
}

// ── Which day the rain fell ─────────────────────────────────────────────────
//
// The backend publishes, for each day, that day's rain and the total over the
// three days before it -- never the day-by-day series. But the nowcast and the
// three past days (history_3day.csv) each carry their own 3-day total, and those
// windows overlap, so the single days can often be solved for:
//
//   CAY16 on Dec 5 2026: Dec 2-4 = 0, Dec 1-3 = 24.6, Nov 30 - Dec 2 = 64.8
//   -> Dec 2, 3, 4 = 0; Dec 1 = 24.6; Nov 30 = 40.2.
//
// A window of 0 makes every day in it 0 (rain is never negative), and a window
// with one unknown day left gives that day. Only the windows are used, not the
// past days' own "rain today", which was the morning's estimate for that day
// and is superseded by the later window that contains it.

const DAY_MS = 86_400_000;
const dayIndex = (iso: string) => Math.round(Date.parse(`${iso}T00:00:00Z`) / DAY_MS);
const isoOf = (i: number) => new Date(i * DAY_MS).toISOString().slice(0, 10);

/** Rain per day (by day index) wherever the windows determine it. */
function solveDailyRain(today: string, todayMm: number | undefined, windows: Array<{ date: string; priorMm: number }>): Map<number, number> {
  const known = new Map<number, number>();
  const t = dayIndex(today);
  if (todayMm != null) known.set(t, todayMm);
  const eqs = windows.map((w) => {
    const d = dayIndex(w.date);
    return { days: [d - 1, d - 2, d - 3], total: w.priorMm };
  });
  for (let changed = true; changed;) {
    changed = false;
    for (const eq of eqs) {
      const unknown = eq.days.filter((d) => !known.has(d));
      if (unknown.length === 0) continue;
      if (eq.total <= 0) {
        for (const d of unknown) known.set(d, 0);
        changed = true;
      } else if (unknown.length === 1) {
        const rest = eq.days.reduce((sum, d) => sum + (known.get(d) ?? 0), 0);
        known.set(unknown[0], Math.max(0, Math.round((eq.total - rest) * 10) / 10));
        changed = true;
      }
    }
  }
  return known;
}

/**
 * The rain the wording should name, or null when there was none to speak of or
 * nothing can be said about which days it fell.
 *
 * Prefers the most recent stretch of solved days with at least 1 mm (exact).
 * When the days cannot be solved -- rain on several days in a row leaves the
 * overlapping windows underdetermined -- falls back to the 3-day total from
 * three days ago, which covers 4-6 days ago and does not overlap the "past
 * few days" figure, so the two never double-count (exact: false).
 */
export function lastRainSpell(
  today: string,
  conditions: Conditions,
  pastDays: Array<{ date: string; conditions?: Conditions }>
): RainSpell | null {
  if (!Number.isFinite(dayIndex(today))) return null;
  const windows = [{ date: today, c: conditions }, ...pastDays.map((d) => ({ date: d.date, c: d.conditions }))]
    .filter((w): w is { date: string; c: Conditions } => w.c?.rainPrior3dMm != null && Number.isFinite(dayIndex(w.date)))
    .map((w) => ({ date: w.date, priorMm: w.c.rainPrior3dMm! }));
  if (windows.length === 0) return null;
  const t = dayIndex(today);

  const known = solveDailyRain(today, conditions.rainTodayMm, windows);
  const earliest = Math.min(...known.keys());
  // Walk back from today: skip dry days, then gather the wet run. Stop at the
  // first unsolved day, since a gap could hide rain.
  let i = t;
  while (i >= earliest && known.get(i) === 0) i--;
  if (i >= earliest && known.has(i) && known.get(i)! >= 1) {
    const end = i;
    let mm = 0;
    while (i >= earliest && known.has(i) && known.get(i)! >= 1) { mm += known.get(i)!; i--; }
    const start = i + 1;
    return { mm: Math.round(mm * 10) / 10, fromDate: isoOf(start), toDate: isoOf(end), fromDaysAgo: t - start, toDaysAgo: t - end, exact: true };
  }

  const older = windows.find((w) => dayIndex(w.date) === t - 3);
  if (older && older.priorMm >= 1) {
    return { mm: Math.round(older.priorMm * 10) / 10, fromDate: isoOf(t - 6), toDate: isoOf(t - 4), fromDaysAgo: 6, toDaysAgo: 4, exact: false };
  }
  return null;
}

/** "4-5 days ago (Nov 30-Dec 1)", "yesterday (Dec 4)", "today". */
export function spellWhen(spell: RainSpell): string {
  const md = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
  const ago = (n: number) => (n === 0 ? "today" : n === 1 ? "yesterday" : `${n} days ago`);
  if (spell.fromDaysAgo === spell.toDaysAgo) {
    return spell.toDaysAgo === 0 ? "today" : `${ago(spell.toDaysAgo)} (${md(spell.toDate)})`;
  }
  if (spell.toDaysAgo === 0) return `over the past ${spell.fromDaysAgo + 1} days (${md(spell.fromDate)}–${md(spell.toDate)})`;
  // A block's rain could be on any of its days, so it is "between", not "on".
  if (!spell.exact) return `between ${spell.toDaysAgo} and ${spell.fromDaysAgo} days ago (${md(spell.fromDate)}–${md(spell.toDate)})`;
  return `${spell.toDaysAgo}–${spell.fromDaysAgo} days ago (${md(spell.fromDate)}–${md(spell.toDate)})`;
}
