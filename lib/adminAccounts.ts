import "server-only";
import { clerkClient } from "@clerk/nextjs/server";
import { cleanSignupSource } from "./signupSource";
import type Stripe from "stripe";
import { stripe, subscriptionDb } from "./subscription";
import { listCancellationFeedback } from "./cancellationFeedback";
import { mrrHistory, type BilledPeriod } from "./mrrHistory";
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
        signupSource: cleanSignupSource(u.publicMetadata?.signup_source as string | undefined),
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
 * Discounts and latest bill per subscription id. A promo code typed on
 * Stripe's checkout page is only recorded at Stripe, so without this a free
 * year looks like a full-price yearly subscriber. A "once" coupon is gone from
 * the subscription after its first bill, so the bill itself is read too.
 */
async function stripeDiscounts(): Promise<{ discounts: Map<string, SubscriptionDiscount>; bills: BilledPeriod[] }> {
  const out = new Map<string, SubscriptionDiscount>();
  const bills: BilledPeriod[] = [];
  for await (const sub of stripe().subscriptions.list({
    status: "all", limit: 100,
    expand: ["data.discounts.source.coupon", "data.discounts.promotion_code", "data.latest_invoice.discounts.promotion_code"],
  })) {
    // Cancelling from the billing portal leaves the subscription active until
    // the paid period (or trial) ends; only Stripe knows it was cancelled.
    const canceledAt = sub.canceled_at ? sub.canceled_at * 1000 : null;
    if (!["active", "trialing", "past_due"].includes(sub.status)) {
      if (canceledAt) out.set(sub.id, { ...(out.get(sub.id) ?? EMPTY), canceledAt, accessEndsAt: sub.ended_at ? sub.ended_at * 1000 : null });
      continue;
    }
    const periodEnd = sub.items.data[0]?.current_period_end;
    const accessEndsAt = sub.cancel_at ? sub.cancel_at * 1000 : sub.cancel_at_period_end && periodEnd ? periodEnd * 1000 : null;
    const invoice = typeof sub.latest_invoice === "object" ? sub.latest_invoice : null;
    const running = (sub.discounts ?? []).find((d): d is Stripe.Discount => typeof d !== "string" && typeof d.source?.coupon === "object" && d.source.coupon !== null);
    const coupon = running?.source.coupon as Stripe.Coupon | undefined;
    const billed = (invoice?.discounts ?? []).find((d): d is Stripe.Discount => typeof d !== "string");
    const info: SubscriptionDiscount = {
      percentOff: coupon?.percent_off ?? null,
      amountOffCents: coupon?.amount_off ?? null,
      endsAt: running?.end ? running.end * 1000 : null,
      code: codeOf(running) ?? codeOf(billed) ?? coupon?.name ?? null,
      lastInvoiceCents: invoice ? invoice.total : null,
      canceledAt: accessEndsAt ? canceledAt : null,
      accessEndsAt,
    };
    if (info.percentOff != null || info.amountOffCents != null || info.code || info.lastInvoiceCents != null || info.accessEndsAt) out.set(sub.id, info);
  }
  // Codes from every bill, so someone who used ELNINO stays flagged after the
  // free month ends and they start paying (or leave).
  for await (const invoice of stripe().invoices.list({ limit: 100, expand: ["data.discounts.promotion_code"] })) {
    const subId = invoice.parent?.subscription_details?.subscription;
    const id = typeof subId === "string" ? subId : subId?.id;
    if (!id) continue;
    // What the bill paid for, for the MRR history. The subscription line
    // carries the service period; invoice.period_* is the billing moment.
    const line = invoice.lines?.data.find((l) => l.period?.end > l.period?.start);
    if (invoice.status === "paid" && invoice.amount_paid > 0 && line) {
      bills.push({ subscriptionId: id, amountCents: invoice.amount_paid, periodStart: line.period.start * 1000, periodEnd: line.period.end * 1000 });
    }
    for (const d of invoice.discounts ?? []) {
      const code = typeof d === "string" ? null : codeOf(d as Stripe.Discount);
      if (!code) continue;
      const info = out.get(id) ?? { ...EMPTY };
      info.codesUsed = [...new Set([...(info.codesUsed ?? []), code])];
      out.set(id, info);
    }
  }
  return { discounts: out, bills };
}

const EMPTY: SubscriptionDiscount = { percentOff: null, amountOffCents: null, endsAt: null, code: null, lastInvoiceCents: null };

function codeOf(discount: Stripe.Discount | undefined): string | null {
  const promo = discount?.promotion_code as Stripe.PromotionCode | string | null | undefined;
  if (!promo || typeof promo === "string") return null;
  // The old no-card free month minted one code per person (NOCARD + digits);
  // grouped, they read as one offer.
  return /^NOCARD\d+$/.test(promo.code) ? "NOCARD (free month)" : promo.code;
}

/**
 * Everything Stripe has actually collected, all time: successful charges less
 * what was refunded. Before Stripe's fees. Neptune Pro is the only thing this
 * Stripe account sells, so every charge counts.
 */
async function stripeTotalRevenue(): Promise<{ netCents: number; refundedCents: number; payments: number }> {
  let netCents = 0, refundedCents = 0, payments = 0;
  for await (const charge of stripe().charges.list({ limit: 100 })) {
    if (charge.status !== "succeeded" || !charge.paid) continue;
    payments += 1;
    refundedCents += charge.amount_refunded;
    netCents += charge.amount_captured - charge.amount_refunded;
  }
  return { netCents, refundedCents, payments };
}

export async function loadAccountSummary() {
  const [users, rows, discounts, revenue, cancellations] = await Promise.all([
    allUsers(),
    subscriptionRows(),
    // Without Stripe the page still loads; it just says promo codes are unknown.
    stripeDiscounts().catch((error) => { console.error("[admin] Stripe discounts unavailable:", error); return null; }),
    stripeTotalRevenue().catch((error) => { console.error("[admin] Stripe revenue unavailable:", error); return null; }),
    listCancellationFeedback().catch((error) => { console.error("[admin] cancellation feedback unavailable:", error); return null; }),
  ]);
  const now = Date.now();
  return {
    summary: summarizeAccounts(users, rows, now, 30, discounts?.discounts ?? new Map()),
    discountsKnown: discounts !== null,
    revenue,
    mrrMonths: discounts ? mrrHistory(discounts.bills, now) : null,
    cancellations,
  };
}
