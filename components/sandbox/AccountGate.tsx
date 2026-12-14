"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import posthog from "posthog-js";
import { ArrowRight, Check, X } from "lucide-react";
import { PRO_PLANS, PRO_TRIAL_DAYS } from "@/lib/proPlans";
import { planProperties } from "@/lib/analytics";
import StartCheckoutForm from "@/components/StartCheckoutForm";
import s from "./AccountGate.module.css";

/** What the visitor tried to do when the gate opened. */
export type GateTrigger = "search" | "map" | "beach" | "saved";

const YEARLY = PRO_PLANS.yearly;
const MONTHLY = PRO_PLANS.monthly;
const dollars = (cents: number) => `$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`;
const YEARLY_PER_MONTH = `$${(YEARLY.cents / 100 / 12).toFixed(2)}`;
const YEARLY_SAVING = Math.round((1 - YEARLY.cents / (MONTHLY.cents * 12)) * 100);

/**
 * The landing page test's sign-in gate (lib/landingExperiment.ts). A signed-out
 * visitor in the "test" variant sees the dashboard, and this opens the moment
 * they search, touch the map or open a beach: Pro Yearly with its free trial,
 * or a free account, as on the landing page's plan cards. Full screen on a
 * phone. It can be closed: they go back to the dashboard and it opens again on
 * their next try.
 */
export default function AccountGate({ trigger, onClose, checkoutReady, alertsEnabled }: {
  trigger: GateTrigger | null;
  onClose: () => void;
  checkoutReady: boolean;
  alertsEnabled: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (!element || !trigger) return;
    posthog.capture("account_gate_shown", { board_location: "California", gate_trigger: trigger, checkout_ready: checkoutReady });
    if (!element.open) element.showModal();
    element.scrollTop = 0;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; if (element.open) element.close(); };
  }, [trigger, checkoutReady]);

  const clicked = (action: "pro_yearly" | "sign_up" | "sign_in") => {
    posthog.capture("account_gate_clicked", { board_location: "California", gate_trigger: trigger, gate_action: action });
    if (action === "pro_yearly") posthog.capture("pro_cta_clicked", { board_location: "California", cta_location: "account_gate", page_context: "account_gate", trial_days: PRO_TRIAL_DAYS, ...planProperties("yearly") });
  };

  return (
    <dialog ref={dialog} className={s.dialog} aria-labelledby="account-gate-title" onClose={onClose}>
      <div className={s.body}>
        <button type="button" className={s.close} aria-label="Close" onClick={() => dialog.current?.close()}><X size={20} aria-hidden="true" /></button>
        <h2 id="account-gate-title" className={s.title}>Sign in or create a free account to use Neptune.</h2>
        <p className={s.lead}>Or try Pro free for {PRO_TRIAL_DAYS} days for the next 3 days’ forecast too.</p>
        <div className={s.plans}>
          <article className={`${s.plan} ${s.planFeatured}`} aria-labelledby="gate-plan-yearly">
            <p className={s.badge}>Best value · Save {YEARLY_SAVING}%</p>
            <div className={s.planHead}>
              <h3 id="gate-plan-yearly" className={s.planName}>Pro Yearly</h3>
              <p className={s.planPrice}><strong>{dollars(YEARLY.cents)}</strong><span>/year</span></p>
            </div>
            <p className={s.planSub}><span className={s.long}>Just {YEARLY_PER_MONTH} a month · {PRO_TRIAL_DAYS} days free first</span><span className={s.short} aria-hidden="true">{YEARLY_PER_MONTH}/mo · {PRO_TRIAL_DAYS} days free first</span></p>
            <Features pro alertsEnabled={alertsEnabled} />
            {checkoutReady
              ? <StartCheckoutForm plan="yearly" entry="landing" className={s.ctaPrimary} onClick={() => clicked("pro_yearly")}>Start {PRO_TRIAL_DAYS}-day free trial <ArrowRight size={18} aria-hidden="true" /></StartCheckoutForm>
              : <span className={`${s.ctaPrimary} ${s.disabled}`} aria-disabled="true">Pro checkout opens soon</span>}
          </article>
          <article className={s.plan} aria-labelledby="gate-plan-free">
            <div className={s.planHead}>
              <h3 id="gate-plan-free" className={`${s.planPrice} ${s.planPriceOnly}`}><strong>Free</strong></h3>
              <p className={`${s.planSub} ${s.planSubMuted}`}>No card needed</p>
            </div>
            <Features pro={false} alertsEnabled={alertsEnabled} />
            <Link className={s.cta} href="/sign-up" prefetch={false} onClick={() => clicked("sign_up")}>Create free account</Link>
          </article>
        </div>
        <p className={s.reassure}>{PRO_TRIAL_DAYS} days free · Cancel anytime before it ends and you won’t be charged · Secure checkout by Stripe</p>
        <p className={s.signInLine}>Already have an account? <Link href="/sign-in" prefetch={false} onClick={() => clicked("sign_in")}>Sign in</Link></p>
      </div>
    </dialog>
  );
}

// The landing page's plan features. Phones get the short labels, so both cards
// and their buttons fit on one screen without scrolling.
const FEATURES: { label: string; short: string; free: boolean; alerts?: boolean }[] = [
  { label: "Today’s forecast", short: "Today’s forecast", free: true },
  { label: "3-day forecast", short: "3-day forecast", free: false },
  { label: "What’s affecting the water quality", short: "What’s affecting it", free: true },
  { label: "Unlimited saved beaches", short: "Unlimited beaches", free: false },
  { label: "Alerts for all your beaches", short: "Beach alerts", free: false, alerts: true },
];

function Features({ pro, alertsEnabled }: { pro: boolean; alertsEnabled: boolean }) {
  return (
    <ul className={s.planList}>
      {FEATURES.filter((f) => alertsEnabled || !f.alerts).map((f) => (
        <li key={f.label}>
          {pro || f.free
            ? <Check size={16} aria-hidden="true" />
            : <X size={16} strokeWidth={2.75} className={s.no} aria-label="Not included" />}
          <span className={s.long}>{f.label}</span><span className={s.short} aria-hidden="true">{f.short}</span>
        </li>
      ))}
    </ul>
  );
}
