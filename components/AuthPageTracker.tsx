"use client";

import { useEffect } from "react";
import posthog from "posthog-js";

/**
 * Funnel steps on the Clerk sign-in and sign-up pages, which give no events of
 * their own. `auth_page_viewed` when the page opens; `auth_step_viewed` each
 * time Clerk moves to another step. The forms use hash routing, so each step
 * is a hash: "" (the form), "/verify-email-address" (the emailed code),
 * "/continue" (missing details), "/factor-one" (sign-in password or code).
 *
 * flow: "free" (a free account), "pro" (activating a Pro purchase) or
 * "return" (signing back in).
 */
export default function AuthPageTracker({ page, flow }: { page: "sign_up" | "sign_in"; flow: "free" | "pro" | "return" }) {
  useEffect(() => {
    const props = { board_location: "California", page, flow };
    posthog.capture("auth_page_viewed", props);
    let last = "";
    const step = () => {
      const current = window.location.hash.replace(/^#/, "").split("?")[0] || "start";
      if (current === last) return;
      last = current;
      posthog.capture("auth_step_viewed", { ...props, step: current });
    };
    step();
    window.addEventListener("hashchange", step);
    return () => window.removeEventListener("hashchange", step);
  }, [page, flow]);
  return null;
}
