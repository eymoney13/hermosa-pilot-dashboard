import type { Coords } from '@/hooks/use-location';

/** Great-circle distance in miles. */
export function milesBetween(a: Coords, b: Coords): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLon = rad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.sqrt(h));
}

/** "1.3 mi away", "12 mi away" */
export function milesAway(miles: number): string {
  return `${miles < 10 ? miles.toFixed(1) : Math.round(miles)} mi away`;
}

// Where "near me" starts before the reader shares a location: the web
// board's fallback centre (lib/data.ts mapFallbackCenter), the South Bay.
export const FALLBACK_CENTER: Coords = { latitude: 33.895, longitude: -118.42 };
export const FALLBACK_PLACE = 'the South Bay';
