import posthog from "posthog-js";
import { acquisitionCampaign, acquisitionSource } from "@/lib/analytics";
import { startActiveSessionTracking } from "@/lib/activeSession";
import { LANDING_ID_COOKIE, posthogCookieName } from "@/lib/landingExperiment";

const posthogKey = process.env.NEXT_PUBLIC_POSTHOG_KEY;
const posthogHost = process.env.NEXT_PUBLIC_POSTHOG_HOST;

if (!posthogKey) {
  if (process.env.NODE_ENV === "development") {
    throw new Error(
      "NEXT_PUBLIC_POSTHOG_KEY variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once NEXT_PUBLIC_POSTHOG_KEY is configured"
    );
  }
} else if (!posthogHost) {
  if (process.env.NODE_ENV === "development") {
    throw new Error(
      "NEXT_PUBLIC_POSTHOG_HOST variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once NEXT_PUBLIC_POSTHOG_HOST is configured"
    );
  }
} else {
  posthog.init(posthogKey, {
    bootstrap: landingBootstrap(posthogKey),
    api_host: "/relay-np",
    ui_host: "https://us.posthog.com",
    defaults: "2026-01-30",
    capture_exceptions: true,
    debug: process.env.NODE_ENV === "development",
    // First touch only: a later visit must not overwrite it, and medium and
    // campaign come from the same visit as source or not at all.
    loaded: (ph) => {
      startActiveSessionTracking(ph);
      // Visit any page with ?neptune_internal=1 once per browser to mark it as
      // the team's own. The project's "Internal / Test users" cohort matches
      // this property, so the dashboards' test-account filter drops it.
      if (new URLSearchParams(window.location.search).get("neptune_internal") === "1") {
        ph.setPersonProperties({ $internal_or_test_user: true });
      }
      if (ph.get_property("source") === undefined) {
        ph.register({ source: acquisitionSource(), ...acquisitionCampaign() });
      }
    },
  });
}

// The landing page test (lib/landingExperiment.ts) chose a variant on the
// server for an id proxy.ts minted on this visitor's first visit. Starting
// posthog-js with that id keeps the exposure, and the sign-up or payment that
// follows, on the visitor PostHog assigned. Only for a browser posthog-js has
// never seen: bootstrapping over an existing identity would replace it.
function landingBootstrap(key: string) {
  try {
    const stored = posthogCookieName(key);
    if (!stored || localStorage.getItem(stored) !== null) return undefined;
    const cookies = document.cookie.split("; ");
    if (cookies.some((c) => c.startsWith(`${stored}=`))) return undefined;
    const id = cookies.find((c) => c.startsWith(`${LANDING_ID_COOKIE}=`))?.slice(LANDING_ID_COOKIE.length + 1);
    return id ? { distinctID: decodeURIComponent(id) } : undefined;
  } catch {
    return undefined;
  }
}
