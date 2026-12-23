// Who has an account and what they have: the numbers behind /admin/accounts.
//
// Pure: lib/adminAccounts.ts fetches Clerk users and pro_subscriptions rows;
// this file only decides who counts as what, so it can be tested without
// either service.
import { entitlementFrom } from "./subscription";

/** Who may open /admin/accounts. NEPTUNE_ADMIN_EMAILS (comma-separated) replaces the default. */
export const DEFAULT_ADMIN_EMAILS = ["ethan@projectneptune.co", "max@projectneptune.co"];

export function adminEmails(env: Record<string, string | undefined> = process.env): string[] {
  const raw = env.NEPTUNE_ADMIN_EMAILS?.trim();
  return (raw ? raw.split(",") : DEFAULT_ADMIN_EMAILS).map((e) => e.trim().toLowerCase()).filter(Boolean);
}

/** Only verified addresses count; an unverified one proves nothing about who is signed in. */
export function isAdmin(verifiedEmails: string[], env?: Record<string, string | undefined>): boolean {
  const allowed = new Set(adminEmails(env));
  return verifiedEmails.some((e) => allowed.has(e.trim().toLowerCase()));
}

/**
 * - free: no subscription ever.
 * - trial: in the 14-day free trial (card on file, not charged yet).
 * - monthly / yearly: paying.
 * - promo: Pro for free right now through a promo code, either the old
 *   no-card free month or a 100%-off code typed at Stripe checkout.
 * - ended: had Pro, now back to free (cancelled, unpaid or expired).
 */
export type AccountTier = "free" | "trial" | "monthly" | "yearly" | "promo" | "ended";
export const ACCOUNT_TIERS: AccountTier[] = ["free", "trial", "monthly", "yearly", "promo", "ended"];

export interface AccountUser {
  id: string;
  email: string | null;
  name: string | null;
  createdAt: number;
  lastActiveAt: number | null;
  /** First-touch utm_source saved at sign-up ("none" if there was none); null for accounts from before it was tracked. */
  signupSource?: string | null;
}

export interface AccountSubscriptionRow {
  clerk_user_id: string | null;
  stripe_subscription_id?: string | null;
  status: string;
  plan: string | null;
  price_cents: number | null;
  current_period_end: string | null;
  promo_access_ends_at: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * What Stripe knows about a subscription's price that the database does not:
 * a code typed on Stripe's checkout page only lives at Stripe.
 *
 * Both halves matter. A "once" coupon (a free first year, say) pays the first
 * bill and is then removed from the subscription, so the only trace left is a
 * $0 latest invoice. A repeating or forever coupon stays on the subscription.
 */
export interface SubscriptionDiscount {
  /** Discount still on the subscription (applies to coming bills); null if none. */
  percentOff: number | null;
  amountOffCents: number | null;
  /** When that discount stops (repeating coupons); null = for good. */
  endsAt: number | null;
  /** Code from the current discount, or else from the latest bill. */
  code: string | null;
  /** Total of the latest bill, after discounts; null if Stripe has none. */
  lastInvoiceCents: number | null;
  /** Every promo code ever applied to this subscription's bills. */
  codesUsed?: string[];
  /** When they cancelled (Stripe's canceled_at). */
  canceledAt?: number | null;
  /** When a cancelled subscription stops, or stopped, giving Pro. */
  accessEndsAt?: number | null;
}

/** How the people who used one promo code are doing now. */
export interface PromoCodeStats {
  code: string;
  accounts: number;
  /** Still on the free period. */
  free: number;
  /** Now paying (monthly or yearly). */
  paying: number;
  /** Cancelled or ran out without paying. */
  left: number;
}

/** Accounts made from one signup_source, and how many of them have Pro now. */
export interface SignupSourceStats {
  source: string;
  accounts: number;
  /** Pro right now: trial, promo, monthly or yearly. */
  pro: number;
  /** Paying right now: monthly or yearly. */
  paying: number;
}

/** The row label for accounts made before signup_source was tracked. */
export const UNTRACKED_SOURCE = "(before tracking)";

export interface Account extends AccountUser {
  tier: AccountTier;
  status: string | null;
  plan: string | null;
  /** List price of the plan. */
  priceCents: number | null;
  /** What they are actually charged per period after any discount. */
  effectivePriceCents: number | null;
  promoCode: string | null;
  /** When a discount (or the old free month) runs out. */
  discountEndsAt: number | null;
  /** Promo codes this account has ever used, oldest subscription first. */
  codesUsed: string[];
  /** When they cancelled, if they did. Still Pro until accessEndsAt. */
  canceledAt: number | null;
  accessEndsAt: number | null;
  /** Trial end, renewal date, or when access ran out. */
  periodEnd: string | null;
  proSince: string | null;
}

export interface AccountSummary {
  accounts: Account[];
  totals: Record<AccountTier, number> & { all: number; paying: number; pro: number; cancelling: number };
  /** Paying subscriptions only (trials and promos excluded), yearly counted as a twelfth. */
  mrrCents: number;
  daily: { day: string; free: number; pro: number }[];
  codes: PromoCodeStats[];
  sources: SignupSourceStats[];
  generatedAt: number;
}

/** What the next bill comes to under the discount still on the subscription. */
export function discountedPrice(priceCents: number | null, discount: SubscriptionDiscount | undefined): number | null {
  if (priceCents == null || !discount) return priceCents;
  if (discount.percentOff != null) return Math.max(0, Math.round(priceCents * (100 - discount.percentOff) / 100));
  if (discount.amountOffCents != null) return Math.max(0, priceCents - discount.amountOffCents);
  return priceCents;
}

/** The current period cost nothing: a free trial aside, the latest bill was $0. */
function paidNothingThisPeriod(row: AccountSubscriptionRow, discount: SubscriptionDiscount | undefined): boolean {
  return row.status !== "trialing" && discount?.lastInvoiceCents === 0;
}

/** What they pay per period now: the discount still running, or else what the last bill came to. */
function effectivePrice(row: AccountSubscriptionRow | undefined, discount: SubscriptionDiscount | undefined): number | null {
  const list = row?.price_cents ?? null;
  if (list == null || !discount) return list;
  if (discount.percentOff != null || discount.amountOffCents != null) return discountedPrice(list, discount);
  if (discount.lastInvoiceCents != null && discount.lastInvoiceCents < list && row?.status !== "trialing") return discount.lastInvoiceCents;
  return list;
}

export function tierOf(row: AccountSubscriptionRow | undefined, now = Date.now(), discount?: SubscriptionDiscount): AccountTier {
  if (!row) return "free";
  if (!entitlementFrom(row, now)) return "ended";
  if (row.promo_access_ends_at) return "promo";
  if (discount && (discountedPrice(row.price_cents ?? 0, discount) === 0 && (discount.percentOff != null || discount.amountOffCents != null) || paidNothingThisPeriod(row, discount))) return "promo";
  if (row.status === "trialing") return "trial";
  return row.plan === "yearly" ? "yearly" : "monthly";
}

/** A former member who rejoined has several rows: the live one wins, else the latest. */
function currentRow(rows: AccountSubscriptionRow[], now: number): AccountSubscriptionRow | undefined {
  const live = rows.find((r) => entitlementFrom(r, now));
  if (live) return live;
  return [...rows].sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at))[0];
}

const pacificDay = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" });
export const dayKey = (ms: number) => pacificDay.format(new Date(ms));

/**
 * Subscription rows whose clerk_user_id is not in `users` are left out: the
 * database is shared between Clerk's development and production instances, so
 * a row can belong to a test account the current instance has never heard of.
 */
export function summarizeAccounts(
  users: AccountUser[],
  rows: AccountSubscriptionRow[],
  now = Date.now(),
  days = 30,
  discounts: Map<string, SubscriptionDiscount> = new Map(),
): AccountSummary {
  const byUser = new Map<string, AccountSubscriptionRow[]>();
  for (const row of rows) {
    if (!row.clerk_user_id) continue;
    byUser.set(row.clerk_user_id, [...(byUser.get(row.clerk_user_id) ?? []), row]);
  }

  const accounts: Account[] = users.map((user) => {
    const userRows = byUser.get(user.id) ?? [];
    const row = currentRow(userRows, now);
    const codesUsed = [...new Set([...userRows]
      .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))
      .flatMap((r) => {
        const d = r.stripe_subscription_id ? discounts.get(r.stripe_subscription_id) : undefined;
        return [...(d?.codesUsed ?? []), ...(d?.code ? [d.code] : [])];
      }))];
    const discount = row?.stripe_subscription_id ? discounts.get(row.stripe_subscription_id) : undefined;
    const tier = tierOf(row, now, discount);
    return {
      ...user,
      tier,
      status: row?.status ?? null,
      plan: row?.plan ?? null,
      priceCents: row?.price_cents ?? null,
      effectivePriceCents: tier === "promo" ? 0 : effectivePrice(row, discount),
      promoCode: discount?.code ?? null,
      codesUsed,
      canceledAt: discount?.canceledAt ?? null,
      accessEndsAt: discount?.accessEndsAt ?? null,
      // A running discount ends when Stripe says; a one-off free bill covers
      // the period it paid for, so it ends at renewal.
      discountEndsAt: discount?.endsAt
        ?? (row?.promo_access_ends_at ? Date.parse(row.promo_access_ends_at) : null)
        ?? (tier === "promo" && row?.current_period_end && discount?.percentOff == null && discount?.amountOffCents == null ? Date.parse(row.current_period_end) : null),
      periodEnd: row?.promo_access_ends_at ?? row?.current_period_end ?? null,
      proSince: row?.created_at ?? null,
    };
  }).sort((a, b) => b.createdAt - a.createdAt);

  const totals = { all: accounts.length, paying: 0, pro: 0, cancelling: 0, free: 0, trial: 0, monthly: 0, yearly: 0, promo: 0, ended: 0 };
  let mrrCents = 0;
  for (const a of accounts) {
    totals[a.tier] += 1;
    if (a.accessEndsAt && a.tier !== "free" && a.tier !== "ended") totals.cancelling += 1;
    if (a.tier === "monthly") mrrCents += a.effectivePriceCents ?? 0;
    if (a.tier === "yearly") mrrCents += Math.round((a.effectivePriceCents ?? 0) / 12);
  }
  totals.paying = totals.monthly + totals.yearly;
  totals.pro = totals.paying + totals.trial + totals.promo;

  const daily = Array.from({ length: days }, (_, i) => ({ day: dayKey(now - (days - 1 - i) * 86_400_000), free: 0, pro: 0 }));
  const index = new Map(daily.map((d, i) => [d.day, i]));
  for (const a of accounts) {
    const i = index.get(dayKey(a.createdAt));
    if (i === undefined) continue;
    if (a.tier === "free" || a.tier === "ended") daily[i].free += 1;
    else daily[i].pro += 1;
  }

  const byCode = new Map<string, PromoCodeStats>();
  for (const a of accounts) {
    for (const code of a.codesUsed) {
      const s = byCode.get(code) ?? { code, accounts: 0, free: 0, paying: 0, left: 0 };
      s.accounts += 1;
      if (a.tier === "promo" || a.tier === "trial") s.free += 1;
      else if (a.tier === "monthly" || a.tier === "yearly") s.paying += 1;
      else s.left += 1;
      byCode.set(code, s);
    }
  }
  const codes = [...byCode.values()].sort((a, b) => b.accounts - a.accounts || a.code.localeCompare(b.code));

  const bySource = new Map<string, SignupSourceStats>();
  for (const a of accounts) {
    const source = a.signupSource ?? UNTRACKED_SOURCE;
    const st = bySource.get(source) ?? { source, accounts: 0, pro: 0, paying: 0 };
    st.accounts += 1;
    if (a.tier !== "free" && a.tier !== "ended") st.pro += 1;
    if (a.tier === "monthly" || a.tier === "yearly") st.paying += 1;
    bySource.set(source, st);
  }
  // Tracked sources by size; "none" and the untracked accounts last.
  const rank = (s: string) => (s === UNTRACKED_SOURCE ? 2 : s === "none" ? 1 : 0);
  const sources = [...bySource.values()].sort((a, b) => rank(a.source) - rank(b.source) || b.accounts - a.accounts || a.source.localeCompare(b.source));

  return { accounts, totals, mrrCents, daily, codes, sources, generatedAt: now };
}
