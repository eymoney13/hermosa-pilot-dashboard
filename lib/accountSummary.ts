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
 * A discount Stripe currently applies to a subscription. The database never
 * records these: a code typed on Stripe's checkout page only lives at Stripe.
 */
export interface SubscriptionDiscount {
  percentOff: number | null;
  amountOffCents: number | null;
  /** When the discount stops (repeating coupons); null = for good. */
  endsAt: number | null;
  code: string | null;
}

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
  /** Trial end, renewal date, or when access ran out. */
  periodEnd: string | null;
  proSince: string | null;
}

export interface AccountSummary {
  accounts: Account[];
  totals: Record<AccountTier, number> & { all: number; paying: number; pro: number };
  /** Paying subscriptions only (trials and promos excluded), yearly counted as a twelfth. */
  mrrCents: number;
  daily: { day: string; free: number; pro: number }[];
  generatedAt: number;
}

export function discountedPrice(priceCents: number | null, discount: SubscriptionDiscount | undefined): number | null {
  if (priceCents == null || !discount) return priceCents;
  if (discount.percentOff != null) return Math.max(0, Math.round(priceCents * (100 - discount.percentOff) / 100));
  if (discount.amountOffCents != null) return Math.max(0, priceCents - discount.amountOffCents);
  return priceCents;
}

export function tierOf(row: AccountSubscriptionRow | undefined, now = Date.now(), discount?: SubscriptionDiscount): AccountTier {
  if (!row) return "free";
  if (!entitlementFrom(row, now)) return "ended";
  if (row.promo_access_ends_at) return "promo";
  if (discount && discountedPrice(row.price_cents ?? 0, discount) === 0) return "promo";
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
    const row = currentRow(byUser.get(user.id) ?? [], now);
    const discount = row?.stripe_subscription_id ? discounts.get(row.stripe_subscription_id) : undefined;
    const tier = tierOf(row, now, discount);
    return {
      ...user,
      tier,
      status: row?.status ?? null,
      plan: row?.plan ?? null,
      priceCents: row?.price_cents ?? null,
      effectivePriceCents: tier === "promo" ? 0 : discountedPrice(row?.price_cents ?? null, discount),
      promoCode: discount?.code ?? null,
      discountEndsAt: discount?.endsAt ?? (row?.promo_access_ends_at ? Date.parse(row.promo_access_ends_at) : null),
      periodEnd: row?.promo_access_ends_at ?? row?.current_period_end ?? null,
      proSince: row?.created_at ?? null,
    };
  }).sort((a, b) => b.createdAt - a.createdAt);

  const totals = { all: accounts.length, paying: 0, pro: 0, free: 0, trial: 0, monthly: 0, yearly: 0, promo: 0, ended: 0 };
  let mrrCents = 0;
  for (const a of accounts) {
    totals[a.tier] += 1;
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

  return { accounts, totals, mrrCents, daily, generatedAt: now };
}
