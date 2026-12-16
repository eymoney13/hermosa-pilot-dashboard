"use client";
import posthog from "posthog-js";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { ArrowRight, Check } from "lucide-react";
import type { BeachData } from "@/lib/data";
import { beachProperties, planProperties, type CtaLocation, type PageContext } from "@/lib/analytics";
import { formatDollars, PRO_PLANS, PRO_TRIAL_DAYS, YEARLY_SAVING_PERCENT, type ProPlan } from "@/lib/proPlans";
import card from "./SandboxProOffer.module.css";

// The plan cards inside the app: Free, Pro Monthly and Pro Yearly
// (highlighted, priced per month), as on the old landing page. Shown to
// anyone without Pro.
//
// checkoutReady comes from the sandbox-only payment-first gate. Test checkout
// requires test keys; live checkout still requires the live-billing switch.

// Yearly, priced per month and against a year of monthly.
const YEARLY_PER_MONTH_CENTS = Math.round(PRO_PLANS.yearly.cents / 12);
const MONTHLY_FOR_A_YEAR_CENTS = PRO_PLANS.monthly.cents * 12;

/** "$4.17/month" drawn as a price tag: small "$" and cents raised beside the big dollars. */
function MonthlyPrice({ cents }: { cents: number }) {
  const whole = Math.floor(cents / 100);
  const part = cents % 100;
  return (
    <p className={card.price} aria-label={`${formatDollars(cents)} per month`}>
      <span className={card.priceCurrency} aria-hidden="true">$</span>
      <strong aria-hidden="true">{whole}</strong>
      {part > 0 && <span className={card.priceCents} aria-hidden="true">{String(part).padStart(2, "0")}</span>}
      <span className={card.pricePer} aria-hidden="true">/month</span>
    </p>
  );
}

export default function SandboxProOffer({ checkoutReady, promoReady = false, alertsEnabled, ctaLocation, pageContext, beach, signedIn = true, compact = false }: {
  checkoutReady: boolean;
  promoReady?: boolean;
  alertsEnabled: boolean;
  ctaLocation: CtaLocation;
  pageContext: PageContext;
  // The beach on screen, when the card sits under one.
  beach?: BeachData;
  /** Signed in on the free plan (Free is "Your current plan"), or a signed-out visitor at / (Free offers an account). */
  signedIn?: boolean;
  /** Less space above, for the homepage and under a beach. */
  compact?: boolean;
}) {
  const context = { board_location: "California", cta_location: ctaLocation, page_context: pageContext, ...(beach ? beachProperties(beach, "southbay") : {}) };
  const clicked = (plan: ProPlan) => {
    posthog.capture("pro_cta_clicked", { ...context, trial_days: PRO_TRIAL_DAYS, ...planProperties(plan) });
    posthog.capture("alert_upgrade_clicked", { page_source: "california_pro_offer", selected_beach: beach?.code ?? null, subscriber_plan: "free" });
  };

  // Count an offer view once most of the highlighted Yearly card, its button
  // included, is on screen. Seen again when the card moves to a new view or
  // beach, or a different link sends the reader to it, so cta_location and
  // page_context stay honest.
  const featured = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = featured.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const seen = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting && e.intersectionRatio >= 0.6)) return;
      posthog.capture("pro_offer_viewed", { ...context, checkout_ready: checkoutReady });
      seen.disconnect();
    }, { threshold: 0.6 });
    seen.observe(el);
    return () => seen.disconnect();
    // context is rebuilt every render; its inputs are what matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkoutReady, ctaLocation, pageContext, beach?.code]);

  const proButton = (plan: ProPlan, className: string) => checkoutReady
    ? <Link className={className} prefetch={false} onClick={() => clicked(plan)} href={`/pro/start?plan=${plan}&from=%2Fcalifornia`}>Start {PRO_TRIAL_DAYS}-day free trial <ArrowRight size={18} aria-hidden="true" /></Link>
    : <span className={`${className} ${card.disabled}`} aria-disabled="true">Pro checkout opens soon</span>;

  const proList = (
    <ul className={card.planList}>
      <li><Check size={16} aria-hidden="true" />Today’s forecast</li>
      <li><Check size={16} aria-hidden="true" />3-day forecast</li>
      <li><Check size={16} aria-hidden="true" />What’s affecting the water quality</li>
      <li><Check size={16} aria-hidden="true" />Unlimited saved beaches</li>
      {alertsEnabled && <li><Check size={16} aria-hidden="true" />Alerts for all your beaches</li>}
    </ul>
  );

  return (
    <section id="sandbox-pro" className={`${card.wrapper} ${compact ? card.compact : ""}`} aria-labelledby="pro-plans-title">
      <p className={card.eyebrow}>Choose your plan</p>
      <h2 id="pro-plans-title" className={card.title}>Try Pro free for {PRO_TRIAL_DAYS} days.</h2>
      <p className={card.lead}>Cancel anytime before your trial ends and you won’t be charged.</p>
      <div className={card.plans}>
        <article className={card.plan} aria-labelledby="pro-plan-free">
          {/* No plan name: "Free" is both. Pushed down to line up with the Pro prices. */}
          <h3 id="pro-plan-free" className={`${card.planPrice} ${card.planPriceOnly}`}><strong>Free</strong></h3>
          <p className={`${card.planSub} ${card.planSubMuted}`}>No card needed</p>
          <ul className={card.planList}>
            <li><Check size={16} aria-hidden="true" />Today’s forecast</li>
            <li><Check size={16} aria-hidden="true" />What’s affecting the water quality</li>
          </ul>
          {signedIn
            ? <span className={`${card.planCta} ${card.disabled}`} aria-disabled="true">Your current plan</span>
            : <Link className={card.planCta} href="/sign-up" prefetch={false}>Create free account</Link>}
        </article>
        <article className={card.plan} aria-labelledby="pro-plan-monthly">
          <h3 id="pro-plan-monthly" className={card.planName}>Pro Monthly</h3>
          <MonthlyPrice cents={PRO_PLANS.monthly.cents} />
          <p className={card.planSub}>{PRO_TRIAL_DAYS} days free first</p>
          {proList}
          {proButton("monthly", card.planCta)}
        </article>
        <article ref={featured} className={`${card.plan} ${card.planFeatured}`} aria-labelledby="pro-plan-yearly">
          <p className={card.badge}>Save {YEARLY_SAVING_PERCENT}%</p>
          <h3 id="pro-plan-yearly" className={card.planName}>Pro Yearly</h3>
          <MonthlyPrice cents={YEARLY_PER_MONTH_CENTS} />
          <p className={card.billed}><s aria-label={`was ${formatDollars(MONTHLY_FOR_A_YEAR_CENTS)}`}>{formatDollars(MONTHLY_FOR_A_YEAR_CENTS)}</s> {formatDollars(PRO_PLANS.yearly.cents)} billed annually</p>
          {proList}
          {proButton("yearly", card.planCtaPrimary)}
        </article>
      </div>
      <p className={card.reassure}>Covers California beaches only · {PRO_TRIAL_DAYS} days free · Cancel anytime before it ends and you won’t be charged · Secure checkout by Stripe</p>
      {!signedIn && <p className={card.signInLine}>Already have an account? <Link href="/sign-in" prefetch={false}>Sign in</Link></p>}
      {checkoutReady && promoReady && <Link className={card.redeemLink} prefetch={false} href="/pro/redeem" onClick={() => posthog.capture("promo_redemption_clicked", context)}>Have a code? <span>Redeem</span></Link>}
    </section>
  );
}
