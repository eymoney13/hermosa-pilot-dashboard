"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";

/**
 * My Beaches: the beaches a reader has starred, kept in this browser's
 * localStorage (no account needed). Forecast beaches are stored as
 * "f:<station code>", outlook stations as "o:<site id>:<station code>", in the
 * order they were starred.
 */
const KEY = "neptune:my-beaches";
// localStorage's own "storage" event only fires in other tabs; this one tells
// every star on this page that the list changed.
const CHANGED = "neptune:my-beaches-changed";

export const forecastStar = (code: string) => `f:${code}`;
export const outlookStar = (siteId: string, code: string) => `o:${siteId}:${code}`;

export type StarKey =
  | { kind: "forecast"; code: string }
  | { kind: "outlook"; siteId: string; code: string };

export function parseStar(key: string): StarKey | null {
  if (key.startsWith("f:")) return { kind: "forecast", code: key.slice(2) };
  if (key.startsWith("o:")) {
    const rest = key.slice(2);
    const split = rest.indexOf(":");
    if (split > 0) return { kind: "outlook", siteId: rest.slice(0, split), code: rest.slice(split + 1) };
  }
  return null;
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGED, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGED, onChange);
  };
}

// The raw string is the snapshot: it compares by value, so React only
// re-renders when the list really changed.
function read() {
  try { return window.localStorage.getItem(KEY) ?? "[]"; } catch { return "[]"; }
}

export function useStarredBeaches() {
  const raw = useSyncExternalStore(subscribe, read, () => "[]");
  const starred = useMemo<string[]>(() => {
    try {
      const value: unknown = JSON.parse(raw);
      return Array.isArray(value) ? value.filter((k): k is string => typeof k === "string") : [];
    } catch { return []; }
  }, [raw]);
  const toggle = useCallback((key: string) => {
    const next = starred.includes(key) ? starred.filter((k) => k !== key) : [...starred, key];
    try { window.localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* Storage may be off (private mode); the star just won't stick. */ }
    window.dispatchEvent(new Event(CHANGED));
    return next.includes(key);
  }, [starred]);
  return { starred, toggle };
}
