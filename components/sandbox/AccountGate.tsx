"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import posthog from "posthog-js";
import { ArrowRight, Check, X } from "lucide-react";
import s from "./AccountGate.module.css";
import { SIGNED_OUT_BEACH_LIMIT } from "./useSignedOutBeachLimit";

/**
 * What the visitor tried to open when the gate appeared: one beach past the
 * day's limit (useSignedOutBeachLimit.ts), My Beaches or the star, or email
 * alerts. "factors" is the factors lock, which skips this and goes straight
 * to /sign-up; its click is tracked under the same event. "search", "map" and "beach" were the
 * triggers when every beach was gated; kept so old events still read.
 */
export type GateTrigger = "limit" | "saved" | "factors" | "alerts" | "search" | "map" | "beach";

const TITLE: Partial<Record<GateTrigger, string>> = {
  limit: `You’ve viewed ${SIGNED_OUT_BEACH_LIMIT} beaches today`,
  alerts: "Get alerts for your beach",
  saved: "Save your favorite beach",
};

const FEATURES: { label: string; alerts?: boolean }[] = [
  { label: "Every beach, every day, and what’s affecting the water" },
  { label: "Star your favorite beach" },
  { label: "Notifications for your favorite beach", alerts: true },
];

/**
 * The free-account gate for a visitor without an account (at /, or on a
 * shared beach page). They can open and share beaches up to the day's limit;
 * the triggers above open this. Free
 * account only: Pro is offered inside the app, on the locked 3-day forecast.
 * It can be closed: they go back to the map and it
 * opens again on their next try.
 */
export default function AccountGate({ trigger, onClose, alertsEnabled }: {
  trigger: GateTrigger | null;
  onClose: () => void;
  alertsEnabled: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  // How this opening ended: a link (sign up or sign in) was clicked, or the
  // visitor closed it. Escape fires the dialog's cancel event before close.
  const acted = useRef(false);
  const dismissedBy = useRef<"close_button" | "escape">("close_button");
  useEffect(() => {
    const element = dialog.current;
    if (!element || !trigger) return;
    acted.current = false;
    dismissedBy.current = "close_button";
    posthog.capture("account_gate_shown", { board_location: "California", gate_trigger: trigger });
    if (!element.open) element.showModal();
    element.scrollTop = 0;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; if (element.open) element.close(); };
  }, [trigger]);

  const clicked = (action: "sign_up" | "sign_in") => {
    acted.current = true;
    posthog.capture("account_gate_clicked", { board_location: "California", gate_trigger: trigger, gate_action: action });
  };

  return (
    <dialog
      ref={dialog}
      className={s.dialog}
      aria-labelledby="account-gate-title"
      onCancel={() => { dismissedBy.current = "escape"; }}
      onClose={() => {
        // Closed without signing up or in: they hit the wall and went back.
        if (trigger && !acted.current) posthog.capture("account_gate_dismissed", { board_location: "California", gate_trigger: trigger, dismiss_method: dismissedBy.current });
        onClose();
      }}
    >
      <div className={s.body}>
        <button type="button" className={s.close} aria-label="Close" onClick={() => dialog.current?.close()}><X size={20} aria-hidden="true" /></button>
        <h2 id="account-gate-title" className={s.title}>{(trigger && TITLE[trigger]) ?? "Create a free account to continue"}</h2>
        <ul className={s.list}>
          {FEATURES.filter((f) => alertsEnabled || !f.alerts).map((f) => (
            <li key={f.label}><Check size={18} aria-hidden="true" />{f.label}</li>
          ))}
        </ul>
        <Link className={s.cta} href="/sign-up" prefetch={false} onClick={() => clicked("sign_up")}>Create free account <ArrowRight size={18} aria-hidden="true" /></Link>
        <p className={s.signInLine}>Already have an account? <Link href="/sign-in" prefetch={false} onClick={() => clicked("sign_in")}>Sign in</Link></p>
      </div>
    </dialog>
  );
}
