"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import posthog from "posthog-js";
import { ArrowRight, Check, X } from "lucide-react";
import s from "./AccountGate.module.css";

/**
 * What the visitor tried to open when the gate appeared: a beach's circle on
 * the map, a beach from a search, a beach anywhere else on the page, or My
 * Beaches (the star).
 */
export type GateTrigger = "search" | "map" | "beach" | "saved";

const FEATURES: { label: string; alerts?: boolean }[] = [
  { label: "Access every beach and see what’s affecting water quality" },
  { label: "Star your favorite beach" },
  { label: "High bacteria notifications for your favorite beach", alerts: true },
];

/**
 * The free-account gate at /. A signed-out visitor sees the dashboard and can
 * move the map and search; opening a beach or My Beaches opens this. Free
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
  useEffect(() => {
    const element = dialog.current;
    if (!element || !trigger) return;
    posthog.capture("account_gate_shown", { board_location: "California", gate_trigger: trigger });
    if (!element.open) element.showModal();
    element.scrollTop = 0;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; if (element.open) element.close(); };
  }, [trigger]);

  const clicked = (action: "sign_up" | "sign_in") => {
    posthog.capture("account_gate_clicked", { board_location: "California", gate_trigger: trigger, gate_action: action });
  };

  return (
    <dialog ref={dialog} className={s.dialog} aria-labelledby="account-gate-title" onClose={onClose}>
      <div className={s.body}>
        <button type="button" className={s.close} aria-label="Close" onClick={() => dialog.current?.close()}><X size={20} aria-hidden="true" /></button>
        <h2 id="account-gate-title" className={s.title}>Create a free account to continue</h2>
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
