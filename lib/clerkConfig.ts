// Whether Clerk is wired up.
//
// NOT server-only, and no "use server": the proxy reads it at the edge, the
// root layout reads it on the server, and both need the same answer.
//
// Clerk is OPTIONAL in code: an unconfigured Clerk must leave the site exactly
// as it was rather than taking it down, the way a missing PostHog key
// currently does. With Clerk configured, NEPTUNE_ACCOUNT_REQUIRED decides
// whether the forecast app needs an account (free or Pro); see
// lib/accessGate.ts.

export function isClerkConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY
  );
}
