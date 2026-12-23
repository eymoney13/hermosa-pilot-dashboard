"use client";

import { useEffect, useRef } from "react";
import { useUser } from "@clerk/nextjs";
import { recordSignupSource } from "@/app/actions/signupSource";
import { SIGNUP_SOURCE_WINDOW_MS, rememberSignupSource } from "@/lib/signupSource";

/**
 * Copies the browser's first-touch utm_source (lib/signupSource.ts) to a new
 * account as signup_source. Runs on whatever page the reader lands on after
 * signing up, so it does not depend on which redirect got them there: the
 * free sign-up, the email gate, or activating a Pro checkout. Asks the server
 * only for an account under a day old that has no source yet; the server
 * checks both again.
 */
export default function SignupSourceSync() {
  const { isLoaded, user } = useUser();
  const tried = useRef<string | null>(null);
  useEffect(() => {
    if (!isLoaded || !user || tried.current === user.id) return;
    if (user.publicMetadata?.signup_source !== undefined) return;
    if (!user.createdAt || Date.now() - user.createdAt.getTime() > SIGNUP_SOURCE_WINDOW_MS) return;
    tried.current = user.id;
    recordSignupSource(rememberSignupSource())
      .then((saved) => { if (saved) return user.reload(); })
      .catch(() => { /* Retried on the next page load. */ tried.current = null; });
  }, [isLoaded, user]);
  return null;
}
