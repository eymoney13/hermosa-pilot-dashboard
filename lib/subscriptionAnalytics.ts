import "server-only";
import { capturePostHogEvent } from "./posthogCapture";
import { subscriptionDb, type Stripe } from "./subscription";

// PostHog events for the moments only Stripe knows about: a subscriber choosing
// to cancel, changing their mind, and the subscription actually ending.
//
//   subscription_cancel_scheduled  cancel at period end was turned on
//   subscription_cancel_reverted   it was turned back off before the end
//   subscription_ended             Stripe deleted the subscription
//
// Sent as the subscriber's Clerk user id when the purchase is linked, so the
// cancellation joins the same person's visits, searches and sign-up in
// PostHog; otherwise as stripe:<customer>, the id stripe_invoice_paid uses.
// Best-effort like the other behavioral events: a PostHog outage never fails
// the webhook. Keyed on the Stripe event id, so a retried webhook is not
// counted twice.

type SubscriptionEvent = Stripe.CustomerSubscriptionUpdatedEvent | Stripe.CustomerSubscriptionDeletedEvent;

const cancelScheduled = (sub: Partial<Stripe.Subscription> | undefined) =>
  !!sub && (sub.cancel_at_period_end === true || (sub.cancel_at ?? null) !== null);

/** Which lifecycle moment this webhook is, or null when it's some other update. */
export function subscriptionMoment(event: SubscriptionEvent): string | null {
  const sub = event.data.object;
  // A no-card promo is created already set to end; that's not anyone cancelling.
  if (sub.metadata?.promo_no_card === "1") return null;
  if (event.type === "customer.subscription.deleted") return "subscription_ended";
  const before = (event.data as { previous_attributes?: Partial<Stripe.Subscription> }).previous_attributes;
  if (!before || !("cancel_at_period_end" in before || "cancel_at" in before)) return null;
  const was = cancelScheduled({ ...sub, ...before });
  const now = cancelScheduled(sub);
  if (!was && now) return "subscription_cancel_scheduled";
  if (was && !now) return "subscription_cancel_reverted";
  return null;
}

export async function captureSubscriptionMoment(event: SubscriptionEvent): Promise<void> {
  const name = subscriptionMoment(event);
  if (!name) return;
  const sub = event.data.object;
  const customer = typeof sub.customer === "string" ? sub.customer : sub.customer?.id ?? null;

  // Who it is, and what they told us on /pro/cancel (if they went that way).
  let clerkUserId: string | null = null;
  let plan: string | null = sub.metadata?.plan ?? null;
  type Feedback = { no_forecast_at_beach: boolean; too_expensive: boolean; comment: string | null };
  let feedback: Feedback | null = null;
  try {
    const sql = subscriptionDb();
    const rows = await sql`SELECT clerk_user_id, plan FROM pro_subscriptions WHERE stripe_subscription_id = ${sub.id} LIMIT 1`;
    clerkUserId = (rows[0]?.clerk_user_id as string | null) ?? null;
    plan = (rows[0]?.plan as string | null) ?? plan;
    if (name !== "subscription_cancel_reverted") {
      const answers = await sql`SELECT no_forecast_at_beach, too_expensive, comment FROM cancellation_feedback
        WHERE stripe_subscription_id = ${sub.id} ORDER BY created_at DESC LIMIT 1`;
      feedback = (answers[0] as Feedback | undefined) ?? null;
    }
  } catch {
    // The table may not exist yet on a fresh database branch; send what Stripe knows.
  }

  const details = sub.cancellation_details;
  const started = sub.start_date ? sub.start_date * 1000 : null;
  const trialEnd = sub.trial_end ? sub.trial_end * 1000 : null;
  const endsAt = sub.cancel_at ?? (sub.cancel_at_period_end ? sub.items?.data?.[0]?.current_period_end : null) ?? sub.ended_at;

  await capturePostHogEvent({
    event: name,
    distinctId: clerkUserId ?? (customer ? `stripe:${customer}` : null),
    dedupeKey: event.id,
    timestamp: new Date(event.created * 1000),
    properties: {
      stripe_subscription_id: sub.id,
      stripe_customer_id: customer,
      plan,
      status: sub.status,
      // Cancelled (or ended) while still on the free trial, before any charge.
      during_trial: sub.status === "trialing" || (trialEnd !== null && trialEnd > event.created * 1000),
      days_subscribed: started ? Math.max(0, Math.round((event.created * 1000 - started) / 86_400_000)) : null,
      ends_at: endsAt ? new Date(endsAt * 1000).toISOString() : null,
      // Stripe's own reason: cancellation_requested, payment_failed, payment_disputed.
      stripe_reason: details?.reason ?? null,
      stripe_feedback: details?.feedback ?? null,
      // Our cancel page (/pro/cancel). null = they cancelled without answering.
      answered_cancel_page: feedback !== null,
      reason_no_forecast_at_beach: feedback?.no_forecast_at_beach ?? null,
      reason_too_expensive: feedback?.too_expensive ?? null,
      wrote_a_reason: feedback ? feedback.comment !== null : null,
      livemode: event.livemode,
      board_location: "California",
    },
  });
}
