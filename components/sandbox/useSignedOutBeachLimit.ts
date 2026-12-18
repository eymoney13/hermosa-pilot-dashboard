"use client";

import { useCallback, useMemo } from "react";

/**
 * How many different beaches a visitor without an account can open in a day
 * (Pacific time) before opening another asks for a free account. Opening a
 * beach they have already seen today is always free, and so is a beach they
 * arrive at from a shared link.
 *
 * Kept in this browser only. It is a nudge, not a wall: what a signed-out
 * visitor sees is already redacted to the free tier on the server.
 */
export const SIGNED_OUT_BEACH_LIMIT = 3;
const KEY = "neptune_signed_out_beaches";

type Seen = { day: string; codes: string[] };

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());

function read(): Seen {
  try {
    const seen = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Seen | null;
    if (seen && seen.day === today() && Array.isArray(seen.codes)) return seen;
  } catch {
    // Unreadable or blocked storage: start the day fresh.
  }
  return { day: today(), codes: [] };
}

function write(seen: Seen) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(seen));
  } catch {
    // Private mode or storage full: the limit just doesn't hold.
  }
}

export function useSignedOutBeachLimit() {
  /** May this beach open? Records it if so. */
  const allow = useCallback((code: string) => {
    const seen = read();
    if (seen.codes.includes(code)) return true;
    if (seen.codes.length >= SIGNED_OUT_BEACH_LIMIT) return false;
    write({ ...seen, codes: [...seen.codes, code] });
    return true;
  }, []);
  /** Records a beach that opens regardless (a shared link). */
  const record = useCallback((code: string) => {
    const seen = read();
    if (!seen.codes.includes(code)) write({ ...seen, codes: [...seen.codes, code] });
  }, []);
  const count = useCallback(() => read().codes.length, []);
  return useMemo(() => ({ allow, record, count }), [allow, record, count]);
}
