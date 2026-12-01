"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import posthog from "posthog-js";
import { Vote } from "lucide-react";
import o from "./Outlooks.module.css";

/**
 * "Request a forecast at this beach". The button opens a one-field email form;
 * each email counts once per station (stored in Neon, forecast_requests).
 */
export default function RequestForecast({ stationCode, siteId, beachName }: {
  stationCode: string;
  siteId: string;
  beachName: string;
}) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState<null | "new" | "already">(null);
  const [error, setError] = useState("");
  const props = { station_code: stationCode, site_id: siteId };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/forecast-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: data.get("email"), stationCode, website: data.get("website") }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "We couldn’t save your request. Please try again.");
      setDone(result.alreadyRequested ? "already" : "new");
      posthog.capture("forecast_requested", { ...props, already_requested: Boolean(result.alreadyRequested) });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Please check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  if (done) {
    return (
      <p className={o.requestDone} role="status">
        {done === "already"
          ? `You’ve already requested a forecast for ${beachName}. Thanks, it’s counted.`
          : `Thanks, your request for ${beachName} is counted. We’ll email you if it gets a forecast.`}
      </p>
    );
  }

  if (!open) {
    return (
      <button
        type="button"
        className={o.notifyButton}
        onClick={() => { setOpen(true); posthog.capture("forecast_request_started", props); }}
      >
        <Vote size={16} aria-hidden="true" /> Request a forecast at this beach
      </button>
    );
  }

  return (
    <form onSubmit={submit} className={`${o.requestForm} ph-no-capture`}>
      <label htmlFor={`request-email-${stationCode}`}>Your email</label>
      <div className={o.requestRow}>
        <input
          id={`request-email-${stationCode}`}
          name="email"
          type="email"
          autoComplete="email"
          required
          maxLength={254}
          placeholder="you@example.com"
          disabled={pending}
          autoFocus
        />
        <button type="submit" className={o.requestSubmit} disabled={pending}>{pending ? "Sending…" : "Request forecast"}</button>
      </div>
      <div className={o.trap} aria-hidden="true">
        <label htmlFor={`request-website-${stationCode}`}>Website</label>
        <input id={`request-website-${stationCode}`} name="website" tabIndex={-1} autoComplete="off" />
      </div>
      {error && <p className={o.requestError} role="alert">{error}</p>}
      <p className={o.notifyNote}>
        We’ll only use your email to count your request and to tell you if this beach gets a forecast.{" "}
        <Link href="/california/privacy">Privacy policy</Link>
      </p>
    </form>
  );
}
