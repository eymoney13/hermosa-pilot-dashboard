import "server-only";
import Stripe from "stripe";
import { neon } from "@neondatabase/serverless";

// Neptune Pro subscriptions: creating them, recording them, and answering
// whether one is live.
//
// Real money. mode: "subscription", charged monthly from the moment checkout
// completes — not the $0 setup-mode dry run this repo tried earlier and threw
// away. Test keys before live ones, every time.

// Prices live in proPlans.ts so client analytics can read them too.
import { PRO_PLANS, type ProPlan } from "./proPlans";
export { PRO_PLANS, type ProPlan };

export function isProPlan(value: string | undefined): value is ProPlan {
  return value === "monthly" || value === "yearly";
}

/** What the board says Pro costs when it has room for only one figure. */
export const PRO_PRICE_LABEL = `${PRO_PLANS.monthly.label}, or ${PRO_PLANS.yearly.label}`;

// Pinned rather than left to the SDK default, so upgrading `stripe` cannot
// quietly change the shape of what we send or get back.
const STRIPE_API_VERSION = "2026-08-26.dahlia";

// Lazy, never at module scope: Next evaluates top-level module code at build
// time, and a build without keys must not crash. It just must not sell
// anything.
export function stripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("STRIPE_SECRET_KEY is not configured");
  return new Stripe(key, { apiVersion: STRIPE_API_VERSION });
}

export function subscriptionDb() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not configured");
  return neon(url);
}

/**
 * THE KILL SWITCH. Nothing that can take money is created unless this is on.
 *
 * Temporary, and deliberately separate from isStripeConfigured(): the keys can
 * be perfectly valid and live while we still do not want a single real charge
 * to be possible. It exists so /sandbox can be deployed and shown to people
 * with the Pro UI, the paywall and the prices all visible, while every path
 * that would reach Stripe is closed.
 *
 * DEFAULT OFF. Absent, empty, "1", "yes", "TRUE" — all off. Only the exact
 * string "true" enables billing, so no typo and no missing variable can turn
 * real payments on by accident. Forgetting it fails safe; that is the whole
 * point of the direction it defaults in.
 *
 * TO REMOVE LATER: set NEPTUNE_LIVE_BILLING_ENABLED=true in Vercel Production
 * and redeploy. To retire the switch entirely, delete this function and its
 * three call sites (/pro/start, /pro/manage, and checkoutReady in the location
 * page) — grep for isLiveBillingEnabled.
 */
export function isLiveBillingEnabled(): boolean {
  return process.env.NEPTUNE_LIVE_BILLING_ENABLED === "true";
}

/** Whether a subscription can be sold at all: somewhere to charge, somewhere to record it. */
export function isStripeConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY && process.env.DATABASE_URL);
}

/**
 * Whether entitlement should be decided by a subscription record at all.
 *
 * Separate from isStripeConfigured, and deliberately keyed on the DATABASE
 * alone. It is the fail-closed half: production always has DATABASE_URL, so
 * production always requires a real subscription — even if the Stripe keys
 * went missing, which would otherwise hand Pro to everyone with an account.
 * Missing database configuration never grants Pro access.
 */
export function subscriptionsEnforced(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

// Stripe statuses that mean "this person has paid and has not run out".
//
// `past_due` is deliberately included: a card that failed its first retry has
// not cancelled anything, and cutting someone off mid-month over a bank blip
// is how a subscription earns a chargeback. Stripe moves them to `canceled` or
// `unpaid` when the retries are exhausted, and that is when access stops.
const LIVE_STATUSES = new Set(["active", "trialing", "past_due"]);

export interface SubscriptionRow {
  status: string;
  current_period_end: string | null;
  promo_access_ends_at?: string | null;
}

/** Whether a stored row still grants access right now. */
export function entitlementFrom(row: SubscriptionRow | undefined, now = Date.now()): boolean {
  if (!row || !LIVE_STATUSES.has(row.status)) return false;
  if (row.promo_access_ends_at && new Date(row.promo_access_ends_at).getTime() <= now) return false;
  // A cancellation mid-month leaves the row live until the period it was paid
  // for runs out. Stripe keeps status "active" until then and only flips it at
  // the boundary, so this is a backstop for a webhook that never arrived
  // rather than the normal path.
  if (row.current_period_end && new Date(row.current_period_end).getTime() <= now) {
    return false;
  }
  return true;
}

/** Does this account hold a live subscription? */
export async function hasLiveSubscription(clerkUserId: string): Promise<boolean> {
  const rows = (await subscriptionDb()`
    SELECT status, current_period_end, promo_access_ends_at
      FROM pro_subscriptions
     WHERE clerk_user_id = ${clerkUserId}
  `) as SubscriptionRow[];
  return rows.some((row) => entitlementFrom(row));
}

/**
 * Start a checkout for this account.
 *
 * The price is built inline rather than referencing a dashboard Price, so
 * there is no id to create by hand and no way for the figure here to drift
 * from one configured somewhere else.
 *
 * The Clerk user id rides along twice — as client_reference_id and in metadata
 * — because the webhook has only the session to work from, and one of those
 * two is how the payment finds its way back to an account.
 */
export async function createCheckoutSession(
  clerkUserId: string,
  plan: ProPlan,
  returnTo: string
): Promise<string> {
  const { cents, interval } = PRO_PLANS[plan];
  const session = await stripe().checkout.sessions.create({
    mode: "subscription",
    client_reference_id: clerkUserId,
    metadata: { clerk_user_id: clerkUserId, plan },
    subscription_data: { metadata: { clerk_user_id: clerkUserId, plan } },
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: cents,
          recurring: { interval },
          product_data: {
            name: "Neptune Pro",
            description:
              "Full forecasts, historical conditions and email alerts for your beaches.",
          },
        },
      },
    ],
    success_url: `${siteUrl()}/pro/welcome`,
    // Back where they were, not to a dead end. Someone who changes their mind
    // at the card form should land on the board they were reading.
    cancel_url: `${siteUrl()}${returnTo}`,
  });

  if (!session.url) throw new Error("Stripe returned no checkout URL");
  return session.url;
}

export function siteUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL;
  if (explicit) {
    const parsed = new URL(explicit);
    if (parsed.username || parsed.password || parsed.search || parsed.hash ||
        (parsed.pathname !== "/" && parsed.pathname !== "") ||
        (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && ["localhost", "127.0.0.1"].includes(parsed.hostname)))) {
      throw new Error("NEXT_PUBLIC_SITE_URL must be the dashboard origin");
    }
    return parsed.origin;
  }
  if (process.env.STRIPE_SECRET_KEY?.startsWith("sk_live_")) throw new Error("Set NEXT_PUBLIC_SITE_URL to the dashboard origin before live billing");
  // A Preview must send buyers (Stripe return URLs, activation links) back to
  // itself, not to the live site, which can't see test-mode checkouts.
  if (process.env.VERCEL_ENV === "preview" && process.env.VERCEL_BRANCH_URL) {
    return `https://${process.env.VERCEL_BRANCH_URL}`;
  }
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (vercel) return `https://${vercel}`;
  return "http://localhost:3000";
}

/**
 * Record what Stripe just told us. Idempotent: Stripe retries a webhook until
 * it gets a 2xx, and a redelivery must change nothing.
 */
export async function recordSubscription(input: {
  clerkUserId: string;
  customerId: string | null;
  subscriptionId: string | null;
  status: string;
  currentPeriodEnd: Date | null;
  plan: ProPlan | null;
}): Promise<void> {
  const plan = input.plan ?? "monthly";
  await subscriptionDb()`
    INSERT INTO pro_subscriptions
      (clerk_user_id, stripe_customer_id, stripe_subscription_id, status,
       current_period_end, price_cents, plan)
    VALUES
      (${input.clerkUserId}, ${input.customerId}, ${input.subscriptionId},
       ${input.status}, ${input.currentPeriodEnd?.toISOString() ?? null},
       ${PRO_PLANS[plan].cents}, ${plan})
    ON CONFLICT (stripe_subscription_id) DO UPDATE
      SET stripe_customer_id     = COALESCE(EXCLUDED.stripe_customer_id,
                                            pro_subscriptions.stripe_customer_id),
          stripe_subscription_id = COALESCE(EXCLUDED.stripe_subscription_id,
                                            pro_subscriptions.stripe_subscription_id),
          status                 = EXCLUDED.status,
          current_period_end     = EXCLUDED.current_period_end,
          price_cents            = EXCLUDED.price_cents,
          plan                   = EXCLUDED.plan,
          updated_at             = now()
  `;
}

/**
 * A subscription changed at Stripe's end — renewed, lapsed, cancelled.
 *
 * Matched on the subscription id rather than the Clerk id, because these
 * events carry no idea who our reader is. Without this handler a cancellation
 * would never reach us and a former subscriber would keep Pro forever.
 */
export async function updateSubscriptionStatus(
  subscriptionId: string,
  status: string,
  currentPeriodEnd: Date | null
): Promise<void> {
  await subscriptionDb()`
    UPDATE pro_subscriptions
       SET status             = ${status},
           current_period_end = ${currentPeriodEnd?.toISOString() ?? null},
           updated_at         = now()
     WHERE stripe_subscription_id = ${subscriptionId}
  `;
}

/**
 * The Stripe customer this account belongs to, or null.
 *
 * Read from OUR table by Clerk user id — never accepted from the client. A
 * customer id is all it takes to open a billing portal, so one arriving in a
 * request body would let anyone who guessed or scraped one manage someone
 * else's subscription.
 */
export async function getStripeCustomerId(
  clerkUserId: string
): Promise<string | null> {
  const rows = (await subscriptionDb()`
    SELECT stripe_customer_id
      FROM pro_subscriptions
     WHERE clerk_user_id = ${clerkUserId}
     ORDER BY CASE WHEN status IN ('active', 'trialing', 'past_due') THEN 0 ELSE 1 END, updated_at DESC
     LIMIT 1
  `) as Array<{ stripe_customer_id: string | null }>;
  return rows[0]?.stripe_customer_id ?? null;
}

/**
 * A Stripe-hosted session where someone can see their invoices, change their
 * card and cancel.
 *
 * Hosted by Stripe on purpose: cancelling is the one flow it would be worst to
 * get subtly wrong, and Stripe's own page is always correct about what a
 * cancellation does and when it takes effect. Whatever happens in there comes
 * back to us as the same webhooks a CLI cancellation produces, so entitlement
 * needs no new rules.
 */
export async function createBillingPortalSession(
  customerId: string,
  returnTo: string
): Promise<string> {
  const session = await stripe().billingPortal.sessions.create({
    customer: customerId,
    return_url: `${siteUrl()}${returnTo}`,
  });
  return session.url;
}

/**
 * A portal session that opens straight on Stripe's "cancel this subscription"
 * confirmation. Stripe still asks the customer to confirm, and cancels at the
 * end of the paid period per the portal configuration.
 */
export async function createCancelPortalSession(
  customerId: string,
  subscriptionId: string,
  returnTo: string
): Promise<string> {
  const session = await stripe().billingPortal.sessions.create({
    customer: customerId,
    return_url: `${siteUrl()}${returnTo}`,
    flow_data: {
      type: "subscription_cancel",
      subscription_cancel: { subscription: subscriptionId },
      after_completion: { type: "redirect", redirect: { return_url: `${siteUrl()}${returnTo}` } },
    },
  });
  return session.url;
}

/** Verify a webhook came from Stripe. Throws if the signature does not check out. */
export function constructWebhookEvent(
  payload: string,
  signature: string
): Stripe.Event {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) throw new Error("STRIPE_WEBHOOK_SECRET is not configured");
  return stripe().webhooks.constructEvent(payload, signature, secret);
}

export type { Stripe };

export interface AccountSubscription extends SubscriptionRow {
  stripe_subscription_id: string;
  stripe_customer_id: string | null;
  plan: ProPlan;
  /** What this subscriber pays, which stays put when list prices change. */
  price_cents: number | null;
  ended_at: string | null;
  promo_redeemed_at: string | null;
}
export async function getAccountSubscription(clerkUserId: string): Promise<AccountSubscription | null> {
  const rows = await subscriptionDb()`SELECT status, current_period_end, promo_access_ends_at, ended_at, promo_redeemed_at,
    stripe_subscription_id, stripe_customer_id, plan, price_cents FROM pro_subscriptions WHERE clerk_user_id = ${clerkUserId}
    ORDER BY CASE WHEN status IN ('active','trialing','past_due') AND (current_period_end IS NULL OR current_period_end > now())
      AND (promo_access_ends_at IS NULL OR promo_access_ends_at > now()) THEN 0 ELSE 1 END, updated_at DESC LIMIT 1`;
  return (rows[0] as AccountSubscription | undefined) ?? null;
}
export type AccountState = { kind: "pro" | "promo" | "lapsed" | "free"; promoEndsAt?: string; endedAt?: string; promo?: boolean; plan?: ProPlan };
export async function getAccountState(clerkUserId: string): Promise<AccountState> {
  const row = await getAccountSubscription(clerkUserId);
  if (!row) return { kind: "free" };
  if (entitlementFrom(row)) return { kind: row.promo_access_ends_at ? "promo" : "pro", promoEndsAt: row.promo_access_ends_at ?? undefined, plan: row.plan };
  const end = row.ended_at ?? row.promo_access_ends_at ?? row.current_period_end;
  if (end && new Date(end).getTime() <= Date.now() && new Date(end).getTime() > Date.now() - 60 * 86400000) return { kind: "lapsed", endedAt: end, promo: !!row.promo_redeemed_at && !!row.promo_access_ends_at, plan: row.plan };
  return { kind: "free" };
}
