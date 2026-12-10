"use client";

import { useEffect } from "react";
import posthog from "posthog-js";

/** Sends one PostHog event when a (server-rendered) page opens. */
export default function TrackOnView({ event, properties = {} }: { event: string; properties?: Record<string, string | number | boolean | null> }) {
  const key = JSON.stringify(properties);
  useEffect(() => {
    posthog.capture(event, { board_location: "California", ...JSON.parse(key) });
  }, [event, key]);
  return null;
}
