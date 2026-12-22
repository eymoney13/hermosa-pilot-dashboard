import { useCallback, useEffect, useState } from 'react';

export interface Coords {
  latitude: number;
  longitude: number;
}

export type LocationState =
  | { kind: 'loading' }
  | { kind: 'ready'; coords: Coords }
  /** Not asked yet, or asked and refused; `canAsk` says whether a prompt can still show. */
  | { kind: 'denied'; canAsk: boolean }
  /** This build has no location module (an older dev build) or the lookup failed. */
  | { kind: 'unavailable' };

type LocationModule = typeof import('expo-location');

// expo-location is native: a build made before it was added doesn't have it,
// and requiring it there throws. Load it lazily so the app still runs.
async function loadModule(): Promise<LocationModule | null> {
  try {
    return await import('expo-location');
  } catch {
    return null;
  }
}

async function locate(Location: LocationModule): Promise<Coords> {
  const last = await Location.getLastKnownPositionAsync({ maxAge: 10 * 60 * 1000 });
  const position = last ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
  return { latitude: position.coords.latitude, longitude: position.coords.longitude };
}

async function readLocation(ask: boolean): Promise<LocationState> {
  const Location = await loadModule();
  if (!Location) return { kind: 'unavailable' };
  try {
    const permission = ask
      ? await Location.requestForegroundPermissionsAsync()
      : await Location.getForegroundPermissionsAsync();
    if (!permission.granted) return { kind: 'denied', canAsk: permission.canAskAgain };
    return { kind: 'ready', coords: await locate(Location) };
  } catch {
    return { kind: 'unavailable' };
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
    readLocation(false).then((next) => active && setState(next));
    return () => {
      active = false;
    };
  }, []);

  const request = useCallback(() => {
    readLocation(true).then(setState);
  }, []);

  return { state, request };
}
