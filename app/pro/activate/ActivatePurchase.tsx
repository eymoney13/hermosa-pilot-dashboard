"use client";

import { useActionState, useEffect, useRef, useState } from "react";

// How long "Activating…" can sit before we say so. A normal activation is a
// couple of seconds; past this the request is most likely stuck (seen in
// Instagram's in-app browser, where a buyer tapped the button 17 times with
// no sign anything was happening).
const SLOW_MS = 12_000;

/** Next's redirect() reaches the client as a thrown error; it is a success, not a failure. */
function isNavigation(err: unknown) {
  const digest = (err as { digest?: unknown } | null)?.digest;
  return typeof digest === "string" && (digest.startsWith("NEXT_REDIRECT") || digest.startsWith("NEXT_NOT_FOUND"));
}

export default function ActivatePurchase({ action, automatic }: {
  action: () => Promise<void>;
  automatic: boolean;
}) {
  const form = useRef<HTMLFormElement>(null);
  const started = useRef(false);
  // `failed` is true when the request itself fails (no connection, the
  // in-app browser dropping it). Server-side problems redirect back here with
  // ?error=, which the page explains above the button.
  const [failed, formAction, pending] = useActionState(async () => {
    try {
      await action();
      return false;
    } catch (err) {
      if (isNavigation(err)) throw err;
      return true;
    }
  }, false);
  const [slowSince, setSlowSince] = useState<number | null>(null);

  useEffect(() => {
    if (!automatic || started.current) return;
    started.current = true;
    form.current?.requestSubmit();
  }, [automatic]);

  useEffect(() => {
    if (!pending) return;
    const t = setTimeout(() => setSlowSince(Date.now()), SLOW_MS);
    return () => { clearTimeout(t); setSlowSince(null); };
  }, [pending]);
  const slow = pending && slowSince !== null;

  return <form ref={form} action={formAction}>
    <button
      disabled={pending}
      aria-busy={pending}
      className="mt-8 inline-flex items-center gap-2 rounded bg-teal-800 px-5 py-3 text-white disabled:cursor-wait disabled:opacity-80"
    >
      {pending && <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />}
      {pending ? "Activating…" : failed ? "Try again" : "Continue to Pro"}
    </button>
    <div role="status" aria-live="polite">
      {failed && !pending && <p className="mt-4 text-red-700">We couldn’t reach Neptune to finish activating. Check your connection and tap Try again. You won’t be charged again.</p>}
      {slow && <p className="mt-4 text-amber-800">This is taking longer than usual. If nothing happens, open this page in Safari or Chrome, or use “Recover activation link” below. You won’t be charged again.</p>}
    </div>
  </form>;
}
