// Accounts required: who may open what without signing in.
//
// NOT server-only: the proxy reads it, and so do the pages. Pure functions of
// the environment and the path, so scripts/test-access-gate.mjs can test them.
//
// Off unless NEPTUNE_ACCOUNT_REQUIRED is "true", and never on without Clerk
// (there would be no way to sign in). Off, the site is exactly as it was: the
// forecast app is open to anyone and / goes straight to it.

import { isClerkConfigured } from "./clerkConfig";

export function accountRequired(env: Record<string, string | undefined> = process.env): boolean {
  return env.NEPTUNE_ACCOUNT_REQUIRED === "true" && isClerkConfigured();
}

/**
 * The forecast app itself. Everything else stays public: / (which shows it gated),
 * sign-in and sign-up, Pro checkout and activation, the editorial and legal
 * pages under /california/…, the FAQ, unsubscribe links, and every API route
 * (the Stripe webhook, crons and request forms authenticate themselves).
 * The old board paths (/southbay, /hermosa, /sandbox …) redirect to /california
 * in next.config.ts and are caught there.
 */
export function isGatedPath(pathname: string): boolean {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  return path === "/california";
}
