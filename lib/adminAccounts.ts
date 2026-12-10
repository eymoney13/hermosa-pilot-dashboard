import "server-only";
import { clerkClient } from "@clerk/nextjs/server";
import type Stripe from "stripe";
import { stripe, subscriptionDb } from "./subscription";
import { summarizeAccounts, type AccountSubscriptionRow, type AccountUser, type SubscriptionDiscount } from "./accountSummary";

// Everyone with an account (Clerk) next to what they pay for (Neon), for
// /admin/accounts, plus Stripe for discounts. Read-only: nothing here writes
// to any of them.

const PAGE = 500;

async function allUsers(): Promise<AccountUser[]> {
  const client = await clerkClient();
  const users: AccountUser[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, totalCount } = await client.users.getUserList({ limit: PAGE, offset, orderBy: "-created_at" });
    for (const u of data) {
      users.push({
        id: u.id,
        email: u.primaryEmailAddress?.emailAddress ?? u.emailAddresses[0]?.emailAddress ?? null,
        name: [u.firstName, u.lastName].filter(Boolean).join(" ") || null,
        createdAt: u.createdAt,
        lastActiveAt: u.lastActiveAt ?? u.lastSignInAt ?? null,
      });
    }
    if (data.length < PAGE || users.length >= totalCount) return users;
  }
}

async function subscriptionRows(): Promise<AccountSubscriptionRow[]> {
  return (await subscriptionDb()`
    SELECT clerk_user_id, stripe_subscription_id, status, plan, price_cents, current_period_end,
           promo_access_ends_at, created_at, updated_at
      FROM pro_subscriptions
     WHERE clerk_user_id IS NOT NULL
  `) as AccountSubscriptionRow[];
}

/**
 * Discounts Stripe applies right now, by subscription id. A promo code typed
 * on Stripe's checkout page is only recorded at Stripe, so without this a
 * 100%-off code looks like a full-price yearly subscriber.
 */
async function stripeDiscounts(): Promise<Map<string, SubscriptionDiscount>> {
  const out = new Map<string, SubscriptionDiscount>();
  for await (const sub of stripe().subscriptions.list({
    status: "all", limit: 100,
    expand: ["data.discounts.source.coupon", "data.discounts.promotion_code"],
  })) {
    if (!["active", "trialing", "past_due"].includes(sub.status)) continue;
    for (const d of sub.discounts ?? []) {
      if (typeof d === "string") continue;
      const coupon = d.source?.coupon;
      if (!coupon || typeof coupon === "string") continue;
      const promo = d.promotion_code as Stripe.PromotionCode | string | null;
      out.set(sub.id, {
        percentOff: coupon.percent_off ?? null,
        amountOffCents: coupon.amount_off ?? null,
        endsAt: d.end ? d.end * 1000 : null,
        code: promo && typeof promo !== "string" ? promo.code : coupon.name ?? null,
      });
      break;
    }
  }
  return out;
}

export async function loadAccountSummary() {
  const [users, rows, discounts] = await Promise.all([
    allUsers(),
    subscriptionRows(),
    // Without Stripe the page still loads; it just says promo codes are unknown.
    stripeDiscounts().catch((error) => { console.error("[admin] Stripe discounts unavailable:", error); return null; }),
  ]);
  return { summary: summarizeAccounts(users, rows, Date.now(), 30, discounts ?? new Map()), discountsKnown: discounts !== null };
}
