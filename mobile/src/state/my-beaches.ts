import * as SecureStore from 'expo-secure-store';
import { useSyncExternalStore } from 'react';

/**
 * My Beaches: the beaches this reader has starred, kept on this phone in the
 * order they were starred, by station code. Like the site, which keeps them in
 * the browser (components/sandbox/useStarredBeaches.ts), they are not tied to
 * the account.
 */
const KEY = 'neptune.my-beaches';

/** Free readers keep one beach; Pro keeps any number (FREE_STAR_LIMIT on the web). */
export const FREE_STAR_LIMIT = 1;

let codes: string[] = [];
let loaded = false;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

// Read once at startup. A tap that lands before this finishes still works:
// it changes the in-memory list, and the write below saves it.
SecureStore.getItemAsync(KEY)
  .then((raw) => {
    const value: unknown = raw ? JSON.parse(raw) : [];
    if (Array.isArray(value) && !loaded) codes = value.filter((c): c is string => typeof c === 'string');
  })
  .catch(() => {})
  .finally(() => {
    loaded = true;
    emit();
  });

function save(next: string[]) {
  codes = next;
  loaded = true;
  emit();
  SecureStore.setItemAsync(KEY, JSON.stringify(next)).catch(() => {
    // Storage failed: the star holds for this session only.
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useMyBeaches() {
  const starred = useSyncExternalStore(subscribe, () => codes);
  return {
    starred,
    has: (code: string) => starred.includes(code),
    toggle: (code: string) => save(starred.includes(code) ? starred.filter((c) => c !== code) : [...starred, code]),
  };
}
