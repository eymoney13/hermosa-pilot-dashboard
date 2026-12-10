"use client";

import { useEffect } from "react";
import posthog from "posthog-js";

/**
 * Counts a return from Stripe's back link (cancel_url carries
 * ?checkout=cancelled&plan=…, see startPurchase): the funnel step where a
 * reader saw the price and payment form and left. Then tidies the address bar.
 */
export default function CheckoutReturnTracker({ returnedTo }: { returnedTo: "landing" | "app" }) {
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("checkout") !== "cancelled") return;
    const plan = url.searchParams.get("plan");
    posthog.capture("checkout_cancelled", { board_location: "California", returned_to: returnedTo, ...(plan === "yearly" || plan === "monthly" ? { plan: plan === "yearly" ? "annual" : "monthly" } : {}) });
    url.searchParams.delete("checkout");
    url.searchParams.delete("plan");
    window.history.replaceState(window.history.state, "", url);
  }, [returnedTo]);
  return null;
}
