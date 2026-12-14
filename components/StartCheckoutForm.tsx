"use client";

import { useRef, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import posthog from "posthog-js";
import { startCheckout } from "@/app/pro/start/actions";
import { fillCheckoutFields } from "@/lib/checkoutAttempt";
import { planProperties } from "@/lib/analytics";
import type { ProPlan } from "@/lib/proPlans";

/**
 * A "Start free trial" button that goes straight to Stripe: it submits the
 * checkout action itself instead of linking to /pro/start, which would load a
 * page only to submit the same action from there. Used on the landing page and
 * in the sign-in gate, so both landing page test variants reach Stripe the
 * same way.
 *
 * It records what /pro/start would have: pro_checkout_page_viewed and
 * checkout_started, so the checkout funnel reads as it always has.
 */
export default function StartCheckoutForm({ plan, entry, className, dataTrack, onClick, children }: {
  plan: ProPlan;
  /** Recorded as checkout_from, as /pro/start does for the landing page. */
  entry: "landing";
  className: string;
  /** The landing page's click label (its data-track attribute). */
  dataTrack?: string;
  /** The caller's own click analytics, run before checkout starts. */
  onClick?: () => void;
  children: ReactNode;
}) {
  const form = useRef<HTMLFormElement>(null);
  return (
    <form ref={form} action={startCheckout.bind(null, plan, "/")} className="contents" onSubmit={() => {
      onClick?.();
      fillCheckoutFields(form.current);
      const properties = { ...planProperties(plan), board_location: "California", checkout_from: entry };
      posthog.capture("pro_checkout_page_viewed", properties);
      posthog.capture("checkout_started", { ...properties, checkout_entry: "paid_checkout" });
    }}>
      <input type="hidden" name="attempt" />
      <input type="hidden" name="ph_id" />
      <Submit className={className} dataTrack={dataTrack}>{children}</Submit>
    </form>
  );
}

function Submit({ className, dataTrack, children }: { className: string; dataTrack?: string; children: ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} data-track={dataTrack} disabled={pending} aria-busy={pending} style={pending ? { cursor: "wait", opacity: 0.8 } : undefined}>
      {pending ? "Opening secure checkout…" : children}
    </button>
  );
}
