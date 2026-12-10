"use client";

import { useEffect, useRef } from "react";
import { useUser } from "@clerk/nextjs";
import posthog from "posthog-js";

/**
 * Ties PostHog to the signed-in account, so one person is one person across
 * devices and across the moment they sign up: what they did on the landing
 * page and what they do in the app join up in a funnel. Only the Clerk id
 * and when the account was made; no email or name leaves for PostHog.
 * Signing out resets PostHog, so the next person on a shared computer starts
 * fresh.
 */
export default function PostHogIdentify() {
  const { isLoaded, user } = useUser();
  const identified = useRef<string | null>(null);
  useEffect(() => {
    if (!isLoaded) return;
    if (user && identified.current !== user.id) {
      identified.current = user.id;
      posthog.identify(user.id, undefined, { account_created_at: user.createdAt?.toISOString() });
    } else if (!user && identified.current) {
      identified.current = null;
      posthog.reset();
    }
  }, [isLoaded, user]);
  return null;
}
