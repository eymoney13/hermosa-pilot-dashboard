import { recordPromoSignup } from "./promoSignupAnalytics";
import "server-only";
import { randomUUID } from "node:crypto";
import { currentUser, clerkClient } from "@clerk/nextjs/server";
import { cookies } from "next/headers";
import { SIGNUP_SOURCE_COOKIE, cleanSignupSource } from "./signupSource";
import { saveSignupSource } from "./signupSourceRecord";
import { proMailConfigured, sendProMail } from "./proMailer";
import { checkoutPrices, monthlyUpsellPrice } from "./checkoutPrices";
import { checkoutPromotion } from "./promoCheckout";
import { CheckoutError } from "./checkoutError";
import { promoEnabled, reconcilePromo } from "./promoAccess";
import { purchaseEmail } from "./purchaseEmail";
import { stripe, subscriptionDb as db, siteUrl, PRO_PLANS, isProPlan, hasLiveSubscription, type ProPlan, type Stripe } from "./subscription";
import { PRO_TRIAL_DAYS } from "./proPlans";
import { normalizedEmail, verifiedBuyer, paymentFirstAllowed, paidCheckout } from "./purchasePolicy";

export function isPaymentFirstEnabled(): boolean { return paymentFirstAllowed(process.env); }
export function subscriptionPeriodEnd(sub: Stripe.Subscription): Date | null {
  const raw = sub.items.data[0]?.current_period_end;
  return typeof raw === "number" ? new Date(raw * 1000) : null;
}
function validEmail(email: string) { return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email); }

// POST only. The database elects a single checkout attempt for an email across
// tabs/processes. Stripe idempotency makes retries return that same checkout.
// cancelPath: where Stripe's back link returns the buyer, a same-site path.
export async function startPurchase(plan: ProPlan, rawEmail: string, rawPosthogId = "", browserAttempt = "", rawPromoCode?: string, cancelPath = "/california#sandbox-pro"): Promise<string> {
  if (!/^\/[A-Za-z0-9/_#-]*$/.test(cancelPath) || cancelPath.startsWith("//")) throw new Error("Invalid return path");
  if (!isPaymentFirstEnabled()) throw new CheckoutError("configuration", "Checkout is unavailable");
  if (!proMailConfigured()) throw new CheckoutError("configuration", "Activation email is not configured");
  siteUrl(); // Validate the return origin before creating anything at Stripe.
  if (rawPromoCode !== undefined && plan !== "monthly") throw new Error("Free-month promotions require monthly checkout");
  const buyerEmail = normalizedEmail(rawEmail);
  if (!buyerEmail && !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(browserAttempt)) throw new Error("Invalid checkout attempt");
  if (buyerEmail && !validEmail(buyerEmail)) throw new Error("Enter a valid checkout email");
  // The legacy column name is email; anonymous attempts use a namespaced browser
  // identifier here. Real buyer email is stored only from Stripe at fulfillment.
  const email = buyerEmail || `browser:${browserAttempt}`;
  // Independent lookups, all at once: each is a network round trip, and in
  // sequence they were most of the wait between the click and Stripe's page.
  // They only read; nothing is written until every check below has passed.
  const signupSource = cleanSignupSource((await cookies()).get(SIGNUP_SOURCE_COOKIE)?.value);
  const [prices, user, paid, previous] = await Promise.all([
    checkoutPrices(),
    currentUser(),
    db()`SELECT checkout_session_id FROM pro_subscriptions
      WHERE checkout_email = ${buyerEmail} AND status IN ('active', 'trialing', 'past_due')
        AND (current_period_end IS NULL OR current_period_end > now())
        AND (promo_access_ends_at IS NULL OR promo_access_ends_at > now())
      LIMIT 1`,
    // Before replacing an expired attempt, reconcile a completed checkout whose
    // webhook or browser return was lost. Never charge again for that purchase.
    db()`SELECT checkout_session_id, attempt_id, plan FROM pro_checkout_attempts WHERE email = ${email}`,
  ]);
  const promotion = rawPromoCode === undefined ? "" : await checkoutPromotion(rawPromoCode, prices.monthly);
  // Monthly checkout (not a promo redemption) opens on the price that carries
  // Stripe's switch-to-yearly offer, when one is configured.
  const upsell = plan === "monthly" && !promotion ? await monthlyUpsellPrice(prices.yearly) : null;
  if (user && await hasLiveSubscription(user.id)) return `${siteUrl()}/california`;
  // Don't expose another customer's receipt or whether the email is registered.
  if (paid.length) return `${siteUrl()}/pro/recover`;
  if (previous[0]?.checkout_session_id && process.env.NODE_ENV === "development" && process.env.STRIPE_SECRET_KEY?.startsWith("sk_test_")) {
    // Local databases can contain sessions from a different Stripe test account.
    // Retire only a confirmed missing session, never network/authentication failures.
    try {
      await stripe().checkout.sessions.retrieve(previous[0].checkout_session_id);
    } catch (error) {
      const missing = error as { code?: string; param?: string };
      if (missing.code !== "resource_missing" || missing.param !== "id") throw error;
      await db()`UPDATE pro_checkout_attempts SET checkout_session_id = NULL, expires_at = now() - interval '1 second'
        WHERE email = ${email} AND attempt_id = ${previous[0].attempt_id}
          AND checkout_session_id = ${previous[0].checkout_session_id}`;
      previous[0].checkout_session_id = null;
    }
  }
  if (previous[0]?.checkout_session_id) {
    const receipt = await syncPurchase(previous[0].checkout_session_id);
    if (receipt?.active && buyerEmail) return `${siteUrl()}/pro/recover`;
    // A completed checkout is history, not an unfinished purchase. Retire it so
    // the button opens a new checkout: for an ended subscription, a returning
    // customer subscribing again; for a signed-out browser, whoever is buying
    // now (the browser can't tell who that is, and the "Already paid?" page
    // stopped people paying). Stripe's page links to sign-in for anyone who
    // already has Pro.
    const oldSession = await stripe().checkout.sessions.retrieve(previous[0].checkout_session_id);
    if (oldSession.status === "complete" && (!buyerEmail || (receipt && !receipt.active))) {
      await db()`UPDATE pro_checkout_attempts SET expires_at = now() - interval '1 second'
        WHERE email = ${email} AND attempt_id = ${previous[0].attempt_id}
          AND checkout_session_id = ${previous[0].checkout_session_id}`;
    } else if (previous[0].plan !== plan) {
      // Close the old payment page before offering a different interval. If
      // payment wins this race, Stripe rejects expiration and we fail closed.
      if (oldSession.status === "complete") return `${siteUrl()}/pro/recover`;
      if (oldSession.status === "open") await stripe().checkout.sessions.expire(oldSession.id);
      await db()`UPDATE pro_checkout_attempts SET expires_at = now() - interval '1 second'
        WHERE email = ${email} AND attempt_id = ${previous[0].attempt_id}`;
    }
  }
  const attempts = await db()`INSERT INTO pro_checkout_attempts (email, attempt_id, plan, expires_at)
    VALUES (${email}, ${randomUUID()}, ${plan}, now() + interval '1 hour')
    ON CONFLICT (email) DO UPDATE SET
      attempt_id = CASE WHEN pro_checkout_attempts.expires_at < now() THEN EXCLUDED.attempt_id ELSE pro_checkout_attempts.attempt_id END,
      checkout_session_id = CASE WHEN pro_checkout_attempts.expires_at < now() THEN NULL ELSE pro_checkout_attempts.checkout_session_id END,
      plan = CASE WHEN pro_checkout_attempts.expires_at < now() THEN EXCLUDED.plan ELSE pro_checkout_attempts.plan END,
      expires_at = CASE WHEN pro_checkout_attempts.expires_at < now() THEN EXCLUDED.expires_at ELSE pro_checkout_attempts.expires_at END
    RETURNING attempt_id, plan, expires_at, checkout_session_id` as Array<{attempt_id: string; plan: ProPlan; expires_at: string; checkout_session_id: string | null}>;
  const attempt = attempts[0];
  // A concurrent first submission may still be creating a different plan's
  // session. Never silently charge that interval; the buyer can retry.
  if (attempt.plan !== plan) throw new Error("A different checkout is being prepared; please retry");
  // Reuse an existing session before creating: expires_at must be >=30 minutes
  // when Stripe first creates it, but subsequent POSTs may arrive later.
  const existing = attempt.checkout_session_id ? await stripe().checkout.sessions.retrieve(attempt.checkout_session_id) : null;
  if (existing?.status === "complete") {
    if (buyerEmail) return `${siteUrl()}/pro/recover`;
    // Completed in another tab a moment ago: retire it and open a new one.
    await db()`UPDATE pro_checkout_attempts SET expires_at = now() - interval '1 second'
      WHERE email = ${email} AND attempt_id = ${attempt.attempt_id}`;
    return startPurchase(plan, rawEmail, rawPosthogId, browserAttempt, rawPromoCode, cancelPath);
  }
  if (existing?.status === "open" && existing.url) {
    const items = await stripe().checkout.sessions.listLineItems(existing.id, { limit: 2 });
    if (items.data.length === 1 && !items.has_more && items.data[0].quantity === 1 && (items.data[0].price?.id === prices[plan] || (!!upsell && items.data[0].price?.id === upsell)) &&
        (existing.metadata?.redeem_promotion_id || "") === promotion) return existing.url;
    // Pre-migration checkout links used newly generated products, which cannot
    // enforce the monthly-only coupon restriction. Retire them before retrying.
    await stripe().checkout.sessions.expire(existing.id);
    await db()`UPDATE pro_checkout_attempts SET expires_at = now() - interval '1 second'
      WHERE email = ${email} AND attempt_id = ${attempt.attempt_id}`;
    return startPurchase(plan, rawEmail, rawPosthogId, browserAttempt, rawPromoCode, cancelPath);
  }
  if (new Date(attempt.expires_at).getTime() - Date.now() < 31 * 60_000) throw new Error("Please try again after this checkout expires");
  const history = user ? await db()`SELECT stripe_customer_id, promo_redeemed_at FROM pro_subscriptions WHERE clerk_user_id = ${user.id} ORDER BY updated_at DESC` : [];
  const customer = history.find(row => row.stripe_customer_id)?.stripe_customer_id;
  const redeemed = history.some(row => row.promo_redeemed_at);
  if (promotion && redeemed) throw new CheckoutError("ineligible_account", "This account has already redeemed a free promo");
  // A free trial for a first subscription. Not with a promo code (that is its
  // own free month), and not for a signed-in account that has subscribed
  // before. A signed-out buyer is unknown until Stripe has their email, so a
  // returning subscriber who checks out signed out can still get one.
  const trialDays = promotion || history.length ? 0 : PRO_TRIAL_DAYS;
  // The no-card promo path reads a $0 checkout as a promo month; a trial
  // checkout is also $0 today, so the two never combine.
  const noCardPromo = !trialDays && promoEnabled() && attempt.plan === "monthly";
  const session = await stripe().checkout.sessions.create({
    mode: "subscription", ...(customer ? { customer } : buyerEmail ? { customer_email: buyerEmail } : {}), payment_method_types: ["card"],
    ...(promotion ? { discounts: [{ promotion_code: promotion }] } : { allow_promotion_codes: !noCardPromo || !redeemed }),
    // Save a card even when a coupon makes the first annual invoice free.
    payment_method_collection: noCardPromo ? "if_required" : "always",
    expires_at: Math.floor(new Date(attempt.expires_at).getTime() / 1000),
    // Analytics join key only. Shape-checked because it arrives from the form.
    metadata: { flow: "payment_first_v1", plan: attempt.plan, attempt_id: attempt.attempt_id, trial_days: String(trialDays),
      ...(noCardPromo ? { promo_no_card: "1" } : {}),
      ...(promotion ? { redeem_promotion_id: promotion } : {}),
      ...(/^[\w$.:-]{1,200}$/.test(rawPosthogId) ? { posthog_distinct_id: rawPosthogId } : {}),
      // First-touch utm_source, so activation can save it to the account even
      // when the activation link is opened in another browser.
      ...(signupSource ? { signup_source: signupSource } : {}) },
    custom_text: { submit: { message: (trialDays ? `Your ${trialDays}-day free trial starts today. You won't be charged until it ends; cancel anytime before then in Manage Pro. After checkout, activate your account using the same email.` : (promotion ? "Free month of Neptune Pro. No card required. Access ends automatically after one month." : noCardPromo ? "Eligible free monthly promos end automatically unless you choose Keep Pro. Paid subscriptions renew until canceled." : "Renews automatically until canceled.") + " After checkout, activate your account using the same email. Full refund within 7 days of your first purchase; contact ethan@projectneptune.co.")
      // Yearly checkout opens first; Stripe can't offer a shorter plan on its
      // own page, so a link reopens checkout on monthly (startPurchase closes
      // this session when the plan changes).
      + (attempt.plan === "yearly" && !promotion ? ` [Switch to monthly for ${PRO_PLANS.monthly.label}](${siteUrl()}/pro/start?plan=monthly&switched=1&from=${encodeURIComponent(cancelPath.startsWith("/california") ? "/california" : "/")})` : "")
      // For anyone who already bought: no need to pay again, just sign in.
      + ` Already have Neptune Pro? [Sign in](${siteUrl()}/sign-in)` } },
    subscription_data: { ...(trialDays ? { trial_period_days: trialDays } : {}), metadata: { flow: "payment_first_v1", plan: attempt.plan, trial_days: String(trialDays), ...(signupSource ? { signup_source: signupSource } : {}) } },
    // The no-card promo path keeps the original monthly price: its coupons
    // apply to that product only.
    line_items: [{ quantity: 1, price: upsell && !noCardPromo ? upsell : prices[attempt.plan] }],
    success_url: `${siteUrl()}/pro/activate?session_id={CHECKOUT_SESSION_ID}`,
    // ?checkout=cancelled marks a return from Stripe's back link, so the page
    // it lands on can count where checkout was abandoned.
    cancel_url: `${siteUrl()}${cancelPath.replace(/^([^#]*)(#.*)?$/, (_, path: string, hash = "") => `${path}?checkout=cancelled&plan=${attempt.plan}${hash}`)}`,
  }, { idempotencyKey: `neptune-purchase-${attempt.attempt_id}` });
  if (promoEnabled()) await db()`INSERT INTO pro_direct_checkout_reconcile (checkout_session_id) VALUES (${session.id}) ON CONFLICT DO NOTHING`;
  await db()`UPDATE pro_checkout_attempts SET checkout_session_id = ${session.id} WHERE email = ${email} AND attempt_id = ${attempt.attempt_id}`;
  if (!session.url) throw new Error("Checkout is unavailable");
  return session.url;
}

// Fresh Stripe state, not a success URL or an old webhook snapshot. Observation
// timestamps prevent a slower, older retrieval overwriting a newer result.
export async function syncPurchase(sessionId: string) {
  if (!/^cs_(test_|live_)?[A-Za-z0-9]+$/.test(sessionId)) return null;
  const observed = new Date().toISOString();
  const session = await stripe().checkout.sessions.retrieve(sessionId);
  if (!paidCheckout(session)) return null;
  const subId = typeof session.subscription === "string" ? session.subscription : session.subscription?.id;
  const customerId = typeof session.customer === "string" ? session.customer : session.customer?.id;
  const email = session.customer_details?.email;
  if (!subId || !customerId || !email || !isProPlan(session.metadata?.plan)) return null;
  const sub = await reconcilePromo(await stripe().subscriptions.retrieve(subId), session.metadata?.promo_no_card === "1" && (session.amount_total === 0 || session.payment_status === "no_payment_required"), normalizedEmail(email));
  const end = subscriptionPeriodEnd(sub);
  // What was actually bought: checkout can switch a monthly start to yearly
  // (Stripe's upsell), so the subscription's own interval wins over the plan
  // the checkout was opened with.
  const interval = sub.items?.data[0]?.price?.recurring?.interval;
  const plan: ProPlan = interval === "year" ? "yearly" : interval === "month" ? "monthly" : session.metadata!.plan as ProPlan;
  await db()`INSERT INTO pro_subscriptions
    (clerk_user_id, stripe_customer_id, stripe_subscription_id, status, current_period_end,
     price_cents, plan, checkout_session_id, checkout_email, stripe_observed_at, promo_access_ends_at, promo_redeemed_at, ended_at)
    VALUES (NULL, ${customerId}, ${subId}, ${sub.status}, ${end?.toISOString() ?? null},
      ${sub.items?.data[0]?.price?.unit_amount ?? PRO_PLANS[plan].cents}, ${plan}, ${session.id}, ${normalizedEmail(email)}, ${observed}, ${sub.metadata.promo_no_card === "1" && sub.cancel_at ? new Date(sub.cancel_at * 1000).toISOString() : null}, ${sub.metadata.promo_redeemed_at ? new Date(Number(sub.metadata.promo_redeemed_at) * 1000).toISOString() : null}, ${sub.ended_at ? new Date(sub.ended_at * 1000).toISOString() : null})
    ON CONFLICT (stripe_subscription_id) DO UPDATE SET
      status = EXCLUDED.status, current_period_end = EXCLUDED.current_period_end,
      promo_access_ends_at = EXCLUDED.promo_access_ends_at,
      promo_redeemed_at = COALESCE(pro_subscriptions.promo_redeemed_at, EXCLUDED.promo_redeemed_at), ended_at = EXCLUDED.ended_at,
      stripe_observed_at = EXCLUDED.stripe_observed_at, updated_at = now()
    WHERE pro_subscriptions.stripe_observed_at <= EXCLUDED.stripe_observed_at`;
  return { sessionId: session.id, email: normalizedEmail(email), subscriptionId: subId, plan,
    signupSource: cleanSignupSource(session.metadata?.signup_source),
    freeUntil: sub.metadata.promo_no_card === "1" && sub.cancel_at ? new Date(sub.cancel_at * 1000).toISOString() : undefined,
    // A free trial is Pro from the first day; this is when it ends.
    trialEnds: sub.status === "trialing" && sub.trial_end ? new Date(sub.trial_end * 1000).toISOString() : undefined,
    active: (sub.status === "active" || sub.status === "trialing") && !!end && end.getTime() > Date.now() && !(sub.metadata.promo_no_card === "1" && sub.cancel_at && sub.cancel_at * 1000 <= Date.now()) };
}
export async function refreshPurchaseSubscription(id: string): Promise<void> {
  const observed = new Date().toISOString();
  const sub = await stripe().subscriptions.retrieve(id);
  const end = subscriptionPeriodEnd(sub);
  await db()`UPDATE pro_subscriptions SET status = ${sub.status}, current_period_end = ${end?.toISOString() ?? null},
    promo_access_ends_at = ${sub.metadata.promo_no_card === "1" && sub.cancel_at ? new Date(sub.cancel_at * 1000).toISOString() : null},
    promo_redeemed_at = COALESCE(promo_redeemed_at, ${sub.metadata.promo_redeemed_at ? new Date(Number(sub.metadata.promo_redeemed_at) * 1000).toISOString() : null}),
    ended_at = ${sub.ended_at ? new Date(sub.ended_at * 1000).toISOString() : null},
    stripe_observed_at = ${observed}, updated_at = now()
    WHERE stripe_subscription_id = ${id} AND stripe_observed_at <= ${observed}`;
}
export async function activatePurchase(sessionId: string): Promise<boolean> {
  const user = await currentUser();
  if (!user) return false;
  const purchase = await syncPurchase(sessionId);
  if (!purchase?.active || !verifiedBuyer(purchase.email, user.emailAddresses)) return false;
  // Unique constraints and a conditional UPDATE prevent concurrent reassignment.
  const rows = await db()`UPDATE pro_subscriptions SET clerk_user_id = ${user.id}, updated_at = now()
    WHERE checkout_session_id = ${sessionId} AND checkout_email = ${purchase.email}
      -- trialing: the free trial at the start of a new subscription.
      AND status IN ('active', 'trialing') AND current_period_end > now()
      AND (promo_access_ends_at IS NULL OR promo_access_ends_at > now())
      AND (clerk_user_id IS NULL OR clerk_user_id = ${user.id})
      AND NOT EXISTS (SELECT 1 FROM pro_subscriptions other
        WHERE other.clerk_user_id = ${user.id} AND other.status IN ('active', 'trialing', 'past_due')
          AND (other.current_period_end IS NULL OR other.current_period_end > now())
          AND (other.promo_access_ends_at IS NULL OR other.promo_access_ends_at > now())
          AND other.checkout_session_id IS DISTINCT FROM ${sessionId})
    RETURNING id`;
  if (rows.length === 1) await recordPromoSignup(sessionId, user.createdAt);
  // The checkout's first-touch source, for an account made in a browser that
  // had none (an activation link opened from email, say).
  if (rows.length === 1 && purchase.signupSource) await saveSignupSource(user, purchase.signupSource, { replaceNone: true });
  return rows.length === 1;
}
// Uniform public response; links go only to the checkout mailbox. Database
// throttling survives concurrent requests. SMTP configuration is required.
export async function sendRecovery(email: string, initialOnly = false): Promise<void> {
  email = normalizedEmail(email);
  if (!validEmail(email)) throw new Error("Invalid email");
  if (!proMailConfigured()) throw new Error("Activation email is not configured");
  const rows = await db()`UPDATE pro_subscriptions SET recovery_sent_at = now()
    WHERE checkout_email = ${email} AND checkout_session_id IS NOT NULL
      AND (${initialOnly} = false OR recovery_sent_at IS NULL)
      AND (recovery_sent_at IS NULL OR recovery_sent_at < now() - interval '10 minutes')
    RETURNING checkout_session_id` as Array<{ checkout_session_id: string }>;
  if (!rows.length) return;
  try {
    const client = await clerkClient();
    const existing = await client.users.getUserList({emailAddress: [email], limit: 1});
    const links: string[] = [];
    let freeUntil: string | undefined;
    for (const row of rows) {
      const purchase = await syncPurchase(row.checkout_session_id);
      if (!purchase?.active || normalizedEmail(purchase.email) !== email) continue;
      freeUntil = purchase.freeUntil;
      if (existing.data.length) {
        links.push(`${siteUrl()}/sign-in?purchase=${encodeURIComponent(row.checkout_session_id)}`);
      } else {
        // Invitation tickets verify email ownership. Send them ONLY to the
        // verified Stripe checkout mailbox; never return one to the browser.
        const pending = await client.invitations.getInvitationList({query: email, status: "pending", limit: 100});
        const reusable = pending.data.find(invite => normalizedEmail(invite.emailAddress) === email &&
          invite.publicMetadata?.checkout_session_id === row.checkout_session_id && invite.url &&
          Number(invite.publicMetadata?.neptune_invite_expires_at) > Date.now() + 60_000);
        const invitation = reusable ?? await client.invitations.createInvitation({
          emailAddress: email, notify: false, ignoreExisting: true, expiresInDays: 7,
          redirectUrl: `${siteUrl()}/sign-up?purchase=${encodeURIComponent(row.checkout_session_id)}`,
          publicMetadata: {checkout_session_id: row.checkout_session_id,
            neptune_invite_expires_at: Date.now() + 7 * 24 * 60 * 60_000},
        });
        if (!invitation.url) throw new Error("Invitation unavailable");
        links.push(invitation.url);
      }
    }
    if (!links.length) return;
    await sendProMail({ to: email, ...purchaseEmail(links, existing.data.length > 0, { freeUntil }) });
  } catch (error) {
    await db()`UPDATE pro_subscriptions SET recovery_sent_at = NULL WHERE checkout_email = ${email}`;
    throw error;
  }
}
