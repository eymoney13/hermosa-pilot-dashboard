import { runProLifecycle } from "@/lib/proLifecycle";
import { completeKeepPro } from "@/lib/promoAccess";
import { syncPurchase, refreshPurchaseSubscription, sendRecovery } from "@/lib/purchase";
import { capturePostHogEvent } from "@/lib/posthogCapture";
import { planProperties } from "@/lib/analytics";
import { queueRevenueInvoice, deliverRevenue } from "@/lib/stripeRevenueSync";
import { checkoutPaymentProperties } from "@/lib/checkoutPaymentProperties";
import { captureSubscriptionMoment } from "@/lib/subscriptionAnalytics";
import {
  constructWebhookEvent,
  isProPlan,
  recordSubscription,
  updateSubscriptionStatus,
  type Stripe,
} from "@/lib/subscription";

// Stripe's callbacks. THE ONLY TRUSTWORTHY SIGNAL that someone is paying.
//
// /pro/welcome is a redirect the reader can close, bookmark or never load, so
// it cannot be what grants access. This is.
//
// Configure at https://dashboard.stripe.com/webhooks against the three events
// below, and put the signing secret in STRIPE_WEBHOOK_SECRET. Locally:
//
//   stripe listen --forward-to localhost:3000/api/pro/webhook
//
// The subscription lifecycle events are not optional. Without them a
// cancellation never reaches us and a former subscriber keeps Pro forever.

export const dynamic = "force-dynamic";

// When the paid-for period runs out.
//
// THE FIELD MOVED. Up to a point Stripe carried current_period_end on the
// subscription itself; from the version this integration pins it lives on each
// subscription ITEM (items.data[].current_period_end), and reading only the old
// location silently yields undefined — which stored a null and left the expiry
// backstop in entitlementFrom() permanently inert. Caught in test mode against
// a real subscription, where the value sat at items.data[0].
//
// Both locations are read, newest first, so this keeps working whichever shape
// an account's API version sends. A missing value still means "no known expiry"
// rather than "expired": cutting a paying subscriber off over a shape change
// would be the worst failure available here.
function periodEnd(sub: Stripe.Subscription): Date | null {
  const item = sub.items?.data?.[0] as
    | { current_period_end?: number }
    | undefined;
  const raw =
    item?.current_period_end ??
    (sub as unknown as { current_period_end?: number }).current_period_end;
  return typeof raw === "number" ? new Date(raw * 1000) : null;
}

export async function POST(request: Request): Promise<Response> {
  const signature = request.headers.get("stripe-signature");
  if (!signature) return new Response("Missing signature", { status: 400 });

  // The RAW body, before anything parses it. The signature is computed over the
  // exact bytes Stripe sent, so a round trip through JSON.parse and back would
  // re-serialise them differently and fail verification for no visible reason.
  const payload = await request.text();

  let event: Stripe.Event;
  try {
    event = constructWebhookEvent(payload, signature);
  } catch (err) {
    console.error("[pro/webhook] signature", err);
    return new Response("Invalid signature", { status: 400 });
  }

  let revenuePending = false;
  try {
    switch (event.type) {
      case "invoice.paid": {
        await queueRevenueInvoice(event.data.object.id);
        revenuePending = (await deliverRevenue(5)).pending > 0;
        break;
      }
      case "checkout.session.async_payment_succeeded":
      case "checkout.session.completed": {
        const session = event.data.object;
        if (session.metadata?.flow === "keep_pro_v1") {
          await completeKeepPro(session.id);
          await refreshPurchaseSubscription(session.metadata.subscription_id);
          break;
        }
        // Checkout notifications also seed the outbox, including legacy flows.
        // A database/Stripe failure returns 500 for Stripe to retry. A PostHog
        // outage leaves a queued row and never prevents fulfillment below.
        if (session.invoice) {
          await queueRevenueInvoice(typeof session.invoice === "string" ? session.invoice : session.invoice.id);
          revenuePending = (await deliverRevenue(5)).pending > 0;
        }
        if (session.metadata?.flow === "payment_first_v1") {
          const purchase = await syncPurchase(session.id);
          if (purchase?.active) {
            await sendRecovery(purchase.email, true);
            await capturePostHogEvent({
              event: "payment_succeeded",
              distinctId: session.metadata?.posthog_distinct_id ?? null,
              dedupeKey: session.id,
              timestamp: new Date(event.created * 1000),
              // The plan bought, which Stripe's upsell may have switched to yearly.
              properties: { ...(isProPlan(purchase.plan) ? planProperties(purchase.plan) : isProPlan(session.metadata?.plan) ? planProperties(session.metadata.plan) : {}),
                // A 14-day trial start completes checkout at $0; trial_days tells it from a charge.
                trial_days: Number(session.metadata?.trial_days ?? 0), is_trial: !!purchase.trialEnds,
                board_location: "California", ...checkoutPaymentProperties(session),
                currency: (session.currency ?? "usd").toUpperCase(), livemode: event.livemode },
            });
          }
          break;
        }
        if (session.payment_status !== "paid") break;
        // Either carrier will do; both are set at creation precisely so this
        // never depends on one of them surviving.
        const clerkUserId =
          session.client_reference_id ?? session.metadata?.clerk_user_id ?? null;
        if (!clerkUserId) {
          // Nothing to attach the payment to. Logged loudly rather than
          // swallowed: it means money changed hands and nobody got access.
          console.error("[pro/webhook] completed session with no clerk id", session.id);
          break;
        }
        await recordSubscription({
          clerkUserId,
          customerId:
            typeof session.customer === "string"
              ? session.customer
              : session.customer?.id ?? null,
          subscriptionId:
            typeof session.subscription === "string"
              ? session.subscription
              : session.subscription?.id ?? null,
          // Not read from the session: a completed checkout is active by
          // definition, and the lifecycle events below own it from here.
          status: "active",
          currentPeriodEnd: null,
          // Set on the session at creation. Falls back to monthly rather than
          // to nothing, so a row always says what was bought.
          plan: isProPlan(session.metadata?.plan)
            ? session.metadata.plan
            : null,
        });
        break;
      }

      case "customer.subscription.updated":
      case "customer.subscription.deleted": {
        const sub = event.data.object;
        if (sub.metadata?.flow === "payment_first_v1") await refreshPurchaseSubscription(sub.id);
        else await updateSubscriptionStatus(sub.id, sub.status, periodEnd(sub));
        // Cancel scheduled / reverted / ended, to PostHog. Never throws.
        await captureSubscriptionMoment(event);
        if (event.type === "customer.subscription.deleted" && sub.metadata?.promo_no_card === "1") {
          const result = await runProLifecycle(sub.id);
          if (result.failed) throw new Error("Promo notice delivery pending");
        }
        break;
      }
    }
  } catch (err) {
    // A 500 tells Stripe to retry, which is what we want: the payment really
    // happened and the row has to catch up. Both writes are idempotent, so the
    // retry cannot double-count.
    console.error("[pro/webhook]", event.type, err);
    return new Response("Failed to record", { status: 500 });
  }

  // Fulfillment above has finished before asking Stripe to retry analytics.
  // The durable queue also gets a daily retry if webhook retries run out.
  if (revenuePending) return new Response("Revenue delivery pending", { status: 503 });

  // Everything else is acknowledged and ignored — a 4xx would make Stripe
  // retry events we never asked for, forever.
  return new Response(null, { status: 204 });
}
