import { useCallback, useEffect, useState } from 'react';

export interface Coords {
  latitude: number;
  longitude: number;
}

export type LocationState =
  | { kind: 'loading' }
  /** Permission given (or being asked for); waiting on a position. */
  | { kind: 'locating' }
  | { kind: 'ready'; coords: Coords }
  /** Not asked yet, or asked and refused; `canAsk` says whether a prompt can still show. */
  | { kind: 'denied'; canAsk: boolean }
  /** Permission given, but no position came back in time. */
  | { kind: 'failed' }
  /** This build has no location module (an older dev build). */
  | { kind: 'unavailable' };

type LocationModule = typeof import('expo-location');

// How long to wait for a position. "Near me" only needs the right stretch of
// coast, so a rough fix is plenty; a precise GPS fix indoors can take minutes.
const TIMEOUT_MS = 12_000;

// expo-location is native: a build made before it was added doesn't have it,
// and requiring it there throws. Load it lazily so the app still runs.
async function loadModule(): Promise<LocationModule | null> {
  try {
    return await import('expo-location');
  } catch {
    return null;
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`No location after ${ms / 1000}s`)), ms)),
  ]);
}

async function locate(Location: LocationModule): Promise<LocationState> {
  try {
    const last = await Location.getLastKnownPositionAsync({ maxAge: 30 * 60 * 1000 });
    const position =
      last ??
      (await withTimeout(Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low }), TIMEOUT_MS));
    return { kind: 'ready', coords: { latitude: position.coords.latitude, longitude: position.coords.longitude } };
  } catch (error) {
    console.warn('[location] no position:', error);
    return { kind: 'failed' };
  }
}

// Reports each step through `set`: "locating" once permission is in hand
// (or while the prompt is up), then the outcome.
async function resolveLocation(ask: boolean, set: (state: LocationState) => void) {
  const Location = await loadModule();
  if (!Location) return set({ kind: 'unavailable' });
  try {
    if (ask) set({ kind: 'locating' });
    const permission = ask
      ? await Location.requestForegroundPermissionsAsync()
      : await Location.getForegroundPermissionsAsync();
    if (!permission.granted) return set({ kind: 'denied', canAsk: permission.canAskAgain });
    set({ kind: 'locating' });
    set(await locate(Location));
  } catch (error) {
    console.warn('[location] permission check failed:', error);
    set({ kind: 'failed' });
  }
}

/**
 * The reader's rough location, for "Beaches near me". Only reads it if
 * permission was already given; `request` shows the system prompt.
 */
export function useLocation() {
  const [state, setState] = useState<LocationState>({ kind: 'loading' });

  useEffect(() => {
    let active = true;
    resolveLocation(false, (next) => {
      if (active) setState(next);
    });
    return () => {
      active = false;
    };
  }, []);

  const request = useCallback(() => {
    resolveLocation(true, setState);
  }, []);

  return { state, request };
}
