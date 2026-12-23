"use client";

import { useEffect, useState } from "react";
import posthog from "posthog-js";
import { Check, Share2 } from "lucide-react";
import type { BeachData } from "@/lib/data";
import { beachProperties } from "@/lib/analytics";
import s from "./SandboxDashboard.module.css";

/**
 * Share a beach page's own address (/california/beach/<slug>). The phone's
 * share sheet where there is one; otherwise the link is copied. The link
 * opens that beach for anyone, signed in or not (app/california/beach).
 */
export default function ShareBeachButton({ beach, path, signedIn, className = s.viewOnMap, iconOnly = false }: { beach: BeachData; path: string; signedIn: boolean; className?: string; iconOnly?: boolean }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2500);
    return () => clearTimeout(timer);
  }, [copied]);

  const share = async () => {
    const url = `${window.location.origin}${path}`;
    const track = (method: "share_sheet" | "copy_link") =>
      posthog.capture("beach_shared", { board_location: "California", ...beachProperties(beach, "southbay"), share_method: method, signed_in: signedIn });
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: `${beach.name} water quality · Neptune`, text: `Today's water quality at ${beach.name}`, url });
        track("share_sheet");
        return;
      } catch (error) {
        // Closing the share sheet is not a failure, and not a share.
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      track("copy_link");
    } catch {
      // No clipboard either (an old browser, or permission refused): show the
      // address so it can be copied by hand.
      window.prompt("Copy this link", url);
    }
  };

  return (
    <button type="button" className={className} onClick={share} aria-live="polite" aria-label={iconOnly ? (copied ? "Link copied" : `Share ${beach.name}`) : undefined} title={iconOnly ? (copied ? "Link copied" : "Share this beach") : undefined}>
      {copied ? <Check size={iconOnly ? 20 : 16} aria-hidden="true" /> : <Share2 size={iconOnly ? 20 : 16} aria-hidden="true" />}
      {!iconOnly && (copied ? "Link copied" : "Share")}
    </button>
  );
}
