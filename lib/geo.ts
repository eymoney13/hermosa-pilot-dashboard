// Great-circle distance helpers.

const RAD = Math.PI / 180;
const EARTH_RADIUS_MI = 3958.8;

export interface LatLng {
  latitude: number;
  longitude: number;
}

// The haversine term on its own: monotonic in distance, so it is enough for
// sorting by "nearest" without paying for the square root and arcsine.
export function haversineScore(a: LatLng, b: LatLng): number {
  return Math.sin((b.latitude - a.latitude) * RAD / 2) ** 2
    + Math.cos(a.latitude * RAD) * Math.cos(b.latitude * RAD)
    * Math.sin((b.longitude - a.longitude) * RAD / 2) ** 2;
}

export function distanceMiles(a: LatLng, b: LatLng): number {
  return 2 * EARTH_RADIUS_MI * Math.asin(Math.min(1, Math.sqrt(haversineScore(a, b))));
}
