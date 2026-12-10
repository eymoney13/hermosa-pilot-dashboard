// Month-by-month MRR for /admin/accounts, built from paid Stripe bills.
//
// A bill pays for a period (a month or a year). Spread over that period it is
// worth amount ÷ months each month, and a subscription counts toward MRR at
// an instant when a paid bill covers it. Trials, free promo months and failed
// payments have no paid bill, so they add nothing, which is the point: MRR is
// money actually coming in.
//
// Pure, so it can be tested without Stripe.

export interface BilledPeriod {
  subscriptionId: string;
  amountCents: number;
  /** ms */
  periodStart: number;
  periodEnd: number;
}

export interface MrrMonth {
  /** "2026-12" */
  key: string;
  /** "Dec" or "Dec 2026" */
  label: string;
  mrrCents: number;
  /** Last month's MRR still here (prior MRR less what was lost). */
  retainedCents: number;
  /** New subscriptions, plus increases on existing ones. */
  newCents: number;
  /** Cancelled or unpaid subscriptions, plus decreases. Positive number. */
  lostCents: number;
  /** True for the current month: measured now, not at month end. */
  partial: boolean;
}

const DAY = 86_400_000;
const AVG_MONTH = 30.44 * DAY;

/** MRR value per subscription at one instant. */
export function mrrAt(bills: BilledPeriod[], at: number): Map<string, number> {
  const out = new Map<string, { value: number; start: number }>();
  for (const b of bills) {
    if (b.amountCents <= 0 || b.periodStart > at || b.periodEnd <= at) continue;
    const months = Math.max(1, Math.round((b.periodEnd - b.periodStart) / AVG_MONTH));
    const value = Math.round(b.amountCents / months);
    const prev = out.get(b.subscriptionId);
    // Two bills covering the same instant (a plan change): the newer one wins.
    if (!prev || b.periodStart > prev.start) out.set(b.subscriptionId, { value, start: b.periodStart });
  }
  return new Map([...out].map(([id, v]) => [id, v.value]));
}

// Month boundaries in Pacific time. 08:00 UTC is midnight PST; an hour off
// during daylight time does not move a monthly figure.
const monthStart = (y: number, m: number) => Date.UTC(y, m, 1, 8);
const shortMonth = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" });

export function mrrHistory(bills: BilledPeriod[], now = Date.now(), months = 12): MrrMonth[] {
  const pt = new Date(now - 8 * 3_600_000);
  const y = pt.getUTCFullYear();
  const m = pt.getUTCMonth();
  const sum = (map: Map<string, number>) => [...map.values()].reduce((a, b) => a + b, 0);

  const out: MrrMonth[] = [];
  let prev = mrrAt(bills, monthStart(y, m - months + 1) - 1);
  for (let i = months - 1; i >= 0; i--) {
    const mm = m - i;
    const partial = i === 0;
    const at = partial ? now : monthStart(y, mm + 1) - 1;
    const cur = mrrAt(bills, at);
    let newCents = 0, lostCents = 0;
    for (const id of new Set([...prev.keys(), ...cur.keys()])) {
      const delta = (cur.get(id) ?? 0) - (prev.get(id) ?? 0);
      if (delta > 0) newCents += delta;
      else lostCents -= delta;
    }
    const prior = sum(prev);
    const start = new Date(monthStart(y, mm));
    out.push({
      key: `${start.getUTCFullYear()}-${String(start.getUTCMonth() + 1).padStart(2, "0")}`,
      label: start.getUTCMonth() === 0 ? `${shortMonth.format(start)} ${start.getUTCFullYear()}` : shortMonth.format(start),
      mrrCents: sum(cur),
      retainedCents: prior - lostCents,
      newCents,
      lostCents,
      partial,
    });
    prev = cur;
  }
  // Drop the empty months before the first paid subscription.
  const first = out.findIndex((mo) => mo.mrrCents > 0 || mo.lostCents > 0);
  return first === -1 ? out.slice(-1) : out.slice(first);
}
