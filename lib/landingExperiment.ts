// The landing page A/B test: what a signed-out visitor sees at /.
//
//   control: the landing page (components/landing/LandingPage.tsx).
//   test:    the dashboard itself, with a sign-in gate on search, the map and
//            every beach (SandboxDashboard's `gated` mode).
//
// The variant is decided on the server, so the page renders once with no
// flicker. PostHog assigns it from the visitor's distinct id: the one in their
// PostHog cookie if they have been here before, otherwise one proxy.ts minted
// for this visit and left in LANDING_ID_COOKIE, which instrumentation-client.ts
// bootstraps posthog-js with. The server and the browser therefore use the same
// id, the exposure the browser records matches what was rendered, and a sign-up
// or payment later in the visit is credited to the right variant.
//
// NOT server-only: proxy.ts reads the cookie names.

export const LANDING_FLAG = "landing-page-test";
export type LandingVariant = "control" | "test";

/** Set by proxy.ts on a first visit to / (no PostHog cookie yet). Readable by the browser. */
export const LANDING_ID_COOKIE = "neptune_ph_id";
/** The same id, on the request the page renders from (the cookie only reaches the browser). */
export const LANDING_ID_HEADER = "x-neptune-distinct-id";

/** posthog-js keeps its state in a cookie named after the project key. */
export function posthogCookieName(key = process.env.NEXT_PUBLIC_POSTHOG_KEY): string | null {
  return key ? `ph_${key}_posthog` : null;
}

/** The distinct id inside a PostHog cookie, or null. */
export function distinctIdFromPosthogCookie(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(decodeURIComponent(value)) as { distinct_id?: unknown };
    return typeof parsed.distinct_id === "string" && parsed.distinct_id ? parsed.distinct_id : null;
  } catch {
    return null;
  }
}

/** ?landing=control or ?landing=test shows that variant, for QA. Forced views record no exposure. */
export function forcedVariant(value: string | string[] | undefined): LandingVariant | null {
  const v = Array.isArray(value) ? value[0] : value;
  return v === "control" || v === "test" ? v : null;
}

/**
 * Ask PostHog which variant this visitor is in. Anything that goes wrong
 * (no key, a slow or failed request, the flag not existing yet) returns null,
 * and the caller shows the control without recording an exposure, so an
 * outage never puts anyone in the test or skews the results.
 */
export async function evaluateLandingVariant(distinctId: string): Promise<LandingVariant | null> {
  const key = process.env.NEXT_PUBLIC_POSTHOG_KEY;
  const host = process.env.NEXT_PUBLIC_POSTHOG_HOST;
  if (!key || !host) return null;
  try {
    const response = await fetch(`${host.replace(/\/$/, "")}/flags/?v=2`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ api_key: key, distinct_id: distinctId, flag_keys_to_evaluate: [LANDING_FLAG] }),
      signal: AbortSignal.timeout(1500),
      cache: "no-store",
    });
    if (!response.ok) return null;
    const body = (await response.json()) as {
      flags?: Record<string, { enabled?: boolean; variant?: string | null }>;
      featureFlags?: Record<string, string | boolean>;
    };
    const value = body.flags?.[LANDING_FLAG]?.variant ?? body.featureFlags?.[LANDING_FLAG];
    return value === "control" || value === "test" ? value : null;
  } catch {
    return null;
  }
}
