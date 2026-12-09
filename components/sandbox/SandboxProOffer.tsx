"use client";
import posthog from "posthog-js";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { BeachData } from "@/lib/data";
import { beachProperties, planProperties, type CtaLocation, type PageContext } from "@/lib/analytics";
import { formatDollars, PRO_PLANS, PRO_TRIAL_DAYS, YEARLY_SAVING_PERCENT } from "@/lib/proPlans";
import card from "./SandboxProOffer.module.css";

// Sandbox-only Pro upgrade card.
//
// checkoutReady comes from the sandbox-only payment-first gate. Test checkout
// requires test keys; live checkout still requires the live-billing switch.


export default function SandboxProOffer({ checkoutReady, promoReady = false, alertsEnabled, ctaLocation, pageContext, beach, compact = false }: {
  checkoutReady: boolean;
  promoReady?: boolean;
  alertsEnabled: boolean;
  ctaLocation: CtaLocation;
  pageContext: PageContext;
  // The beach on screen, when the card sits under one.
  beach?: BeachData;
  /** The tighter homepage version: less padding, one-line headline, price and button side by side. */
  compact?: boolean;
}) {
  const [plan, setPlan] = useState<"yearly" | "monthly">("yearly");
  const context = { board_location: "California", cta_location: ctaLocation, page_context: pageContext, ...(beach ? beachProperties(beach, "southbay") : {}) };
  const clicked = (plan: "monthly" | "yearly") => {
    posthog.capture("pro_cta_clicked", { ...context, trial_days: PRO_TRIAL_DAYS, ...planProperties(plan) });
    posthog.capture("alert_upgrade_clicked", { page_source: "california_pro_offer", selected_beach: beach?.code ?? null, subscriber_plan: "free" });
  };

  // Count an offer view when the billing selector and CTA are fully visible.
  // Observe the controls, not a percentage of the differently sized card. Seen again
  // when the card moves to a new view or beach, or a different link sends the
  // reader to it, so cta_location and page_context stay honest.
  const paidOptions = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = paidOptions.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const seen = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting && e.intersectionRatio >= 1)) return;
      posthog.capture("pro_offer_viewed", { ...context, checkout_ready: checkoutReady });
      seen.disconnect();
    }, { threshold: 1 });
    seen.observe(el);
    return () => seen.disconnect();
    // context is rebuilt every render; its inputs are what matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkoutReady, ctaLocation, pageContext, beach?.code]);

  const planSelector = (
    <div className={card.planSelector} role="group" aria-label="Choose billing period">
      <button type="button" aria-pressed={plan === "yearly"} onClick={() => setPlan("yearly")}><strong>{formatDollars(PRO_PLANS.yearly.cents)}<span>/year</span></strong><small>Save {YEARLY_SAVING_PERCENT}%</small></button>
      <button type="button" aria-pressed={plan === "monthly"} onClick={() => setPlan("monthly")}><strong>{formatDollars(PRO_PLANS.monthly.cents)}<span>/month</span></strong></button>
    </div>
  );
  const checkout = <>
    {checkoutReady ? <Link className={card.upgradeCta} prefetch={false} onClick={() => clicked(plan)} href={`/pro/start?plan=${plan}&from=%2Fcalifornia`}>Start {PRO_TRIAL_DAYS}-day free trial <span aria-hidden="true">→</span></Link> : <button className={card.upgradeCta} type="button" disabled>Start {PRO_TRIAL_DAYS}-day free trial <span aria-hidden="true">→</span></button>}
    {checkoutReady && <p className={card.trialNote}>{PRO_TRIAL_DAYS} days free, then {PRO_PLANS[plan].label}. Cancel anytime.</p>}
    {checkoutReady && promoReady && <Link className={card.redeemLink} prefetch={false} href="/pro/redeem" onClick={() => posthog.capture("promo_redemption_clicked", context)}>Have a code? <span>Redeem</span></Link>}
    {!checkoutReady && <p className={card.previewNote}>Checkout is currently unavailable in this preview.</p>}
  </>;

  return (
    <section id="sandbox-pro" className={`${card.wrapper} ${compact ? card.compact : ""}`} aria-labelledby="pro-comparison-title">
      <div className={card.offer}>
      <h2 id="pro-comparison-title" className={card.headline}>Don’t just know today.{compact ? " " : <br />}<span>Know the future.</span></h2>
      <div className={card.comparison}>
        <article className={card.free} aria-label="Neptune Free">
          <header className={card.planHeader}>{!compact && <p className={card.eyebrow}>The everyday check</p>}<h3>Neptune</h3></header>
          {/* Homepage: price at the top of each plan, the way pricing tables read. */}
          {compact && <div className={card.priceRow}><p className={card.price}><strong>Free</strong></p></div>}
          <div className={card.feature}><p className={card.eyebrow}>Forecast access</p><h4>Today’s forecast</h4><p>Check before you go.</p><div className={card.days} aria-label="Today only"><span>Today</span><span className={card.locked}>Day 1</span><span className={card.locked}>Day 2</span><span className={card.locked}>Day 3</span></div></div>
          {alertsEnabled && <div className={card.feature}><p className={card.eyebrow}>Bacteria alerts</p><h4>1 beach</h4><p>Alerts for your go-to spot.</p></div>}

        </article>
        <article className={card.pro} aria-label="Neptune Pro">
          <header className={card.planHeader}>{!compact && <p className={card.eyebrow}>More days. More beaches.</p>}<h3>Neptune Pro</h3></header>
          {compact && <div className={card.priceRow}>
            <p className={card.price}><strong>{formatDollars(PRO_PLANS[plan].cents)}</strong><span>{plan === "yearly" ? "/year" : "/month"}</span></p>
            {planSelector}
          </div>}
          <div className={card.feature}><p className={card.eyebrow}>Forecast access</p><h4>Today + the next 3 days</h4><p>Find the day that fits your plans.</p><div className={card.days} aria-label="Today and the next three days included"><span>Today</span><span>Day 1</span><span>Day 2</span><span>Day 3</span></div></div>
          {alertsEnabled && <div className={card.feature}><p className={card.eyebrow}>Bacteria alerts</p><h4>Unlimited beaches</h4><p>Alerts across your favorite spots.</p></div>}
          {/* Homepage: the button closes the Pro column. */}
          {compact && <div className={card.planCheckout} ref={paidOptions}>{checkout}</div>}
        </article>
      </div>
      </div>
      {!compact && (
        <div className={card.upgrade} ref={paidOptions}>
          {planSelector}
          {checkout}
        </div>
      )}
    </section>
  );
}
