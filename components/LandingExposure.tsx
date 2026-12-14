"use client";

import { useEffect } from "react";
import posthog from "posthog-js";
import { LANDING_FLAG, type LandingVariant } from "@/lib/landingExperiment";

/**
 * Records that this visitor saw a variant of the landing page test, as the
 * $feature_flag_called event PostHog experiments count exposures from. The
 * variant was decided on the server (app/page.tsx), so the event carries what
 * was actually rendered rather than asking the flag again.
 */
export default function LandingExposure({ variant }: { variant: LandingVariant }) {
  useEffect(() => {
    posthog.capture("$feature_flag_called", { $feature_flag: LANDING_FLAG, $feature_flag_response: variant });
  }, [variant]);
  return null;
}
