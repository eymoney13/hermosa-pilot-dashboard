// Coastal California places the homepage search can take a reader to. Picking
// one opens the map centred on it. A static list rather than a geocoding
// service: no third party sees what readers type, it works offline of any API,
// and every entry is somewhere we actually have beaches nearby.
//
// Coordinates sit on the waterfront rather than the civic centre, so the map
// opens on the beaches. `zoom` is only set where the default (12) would frame
// the wrong thing, e.g. a big city whose centre is inland.

export interface CoastalCity {
  name: string;
  /** Shown under the name in search results, e.g. "Los Angeles County". */
  county: string;
  latitude: number;
  longitude: number;
  zoom?: number;
  /** Other things a reader might type: abbreviations, neighbourhood names. */
  aliases?: string[];
}

export const DEFAULT_CITY_ZOOM = 12;

export const COASTAL_CITIES: CoastalCity[] = [
  // Los Angeles County
  { name: "Los Angeles", county: "Los Angeles County", latitude: 33.93, longitude: -118.42, zoom: 10, aliases: ["LA", "L.A."] },
  { name: "Malibu", county: "Los Angeles County", latitude: 34.0300, longitude: -118.7300, zoom: 11 },
  { name: "Pacific Palisades", county: "Los Angeles County", latitude: 34.0360, longitude: -118.5330 },
  { name: "Santa Monica", county: "Los Angeles County", latitude: 34.0100, longitude: -118.4965 },
  { name: "Venice", county: "Los Angeles County", latitude: 33.9850, longitude: -118.4720 },
  { name: "Marina del Rey", county: "Los Angeles County", latitude: 33.9790, longitude: -118.4560 },
  { name: "Playa del Rey", county: "Los Angeles County", latitude: 33.9560, longitude: -118.4450 },
  { name: "El Segundo", county: "Los Angeles County", latitude: 33.9150, longitude: -118.4240 },
  { name: "Manhattan Beach", county: "Los Angeles County", latitude: 33.8847, longitude: -118.4110 },
  { name: "Hermosa Beach", county: "Los Angeles County", latitude: 33.8622, longitude: -118.4000 },
  { name: "Redondo Beach", county: "Los Angeles County", latitude: 33.8460, longitude: -118.3940 },
  { name: "Torrance", county: "Los Angeles County", latitude: 33.8150, longitude: -118.3880 },
  { name: "Palos Verdes", county: "Los Angeles County", latitude: 33.7700, longitude: -118.4000, aliases: ["Rancho Palos Verdes", "Palos Verdes Estates", "PV"] },
  { name: "San Pedro", county: "Los Angeles County", latitude: 33.7100, longitude: -118.2850 },
  { name: "Long Beach", county: "Los Angeles County", latitude: 33.7600, longitude: -118.1700, aliases: ["LBC"] },

  // Orange County
  { name: "Seal Beach", county: "Orange County", latitude: 33.7390, longitude: -118.1050 },
  { name: "Sunset Beach", county: "Orange County", latitude: 33.7186, longitude: -118.0687 },
  { name: "Huntington Beach", county: "Orange County", latitude: 33.6560, longitude: -118.0000, aliases: ["HB", "Surf City"] },
  { name: "Newport Beach", county: "Orange County", latitude: 33.6080, longitude: -117.9200 },
  { name: "Corona del Mar", county: "Orange County", latitude: 33.5930, longitude: -117.8760 },
  { name: "Laguna Beach", county: "Orange County", latitude: 33.5427, longitude: -117.7854 },
  { name: "Dana Point", county: "Orange County", latitude: 33.4600, longitude: -117.6981 },
  { name: "San Clemente", county: "Orange County", latitude: 33.4200, longitude: -117.6200 },

  // San Diego County
  { name: "San Diego", county: "San Diego County", latitude: 32.7800, longitude: -117.2300, zoom: 11, aliases: ["SD"] },
  { name: "Oceanside", county: "San Diego County", latitude: 33.1930, longitude: -117.3850 },
  { name: "Carlsbad", county: "San Diego County", latitude: 33.1450, longitude: -117.3400 },
  { name: "Encinitas", county: "San Diego County", latitude: 33.0370, longitude: -117.2950 },
  { name: "Cardiff-by-the-Sea", county: "San Diego County", latitude: 33.0150, longitude: -117.2810, aliases: ["Cardiff"] },
  { name: "Solana Beach", county: "San Diego County", latitude: 32.9912, longitude: -117.2730 },
  { name: "Del Mar", county: "San Diego County", latitude: 32.9595, longitude: -117.2680 },
  { name: "La Jolla", county: "San Diego County", latitude: 32.8400, longitude: -117.2750 },
  { name: "Pacific Beach", county: "San Diego County", latitude: 32.7960, longitude: -117.2560 },
  { name: "Mission Beach", county: "San Diego County", latitude: 32.7700, longitude: -117.2526 },
  { name: "Ocean Beach", county: "San Diego County", latitude: 32.7490, longitude: -117.2520, aliases: ["OB"] },
  { name: "Coronado", county: "San Diego County", latitude: 32.6830, longitude: -117.1830 },
  { name: "Imperial Beach", county: "San Diego County", latitude: 32.5780, longitude: -117.1330 },

  // Ventura County
  { name: "Ventura", county: "Ventura County", latitude: 34.2750, longitude: -119.2900, aliases: ["San Buenaventura"] },
  { name: "Oxnard", county: "Ventura County", latitude: 34.1800, longitude: -119.2300 },
  { name: "Port Hueneme", county: "Ventura County", latitude: 34.1450, longitude: -119.2000 },

  // Santa Barbara County
  { name: "Santa Barbara", county: "Santa Barbara County", latitude: 34.4100, longitude: -119.6900, zoom: 11 },
  { name: "Summerland", county: "Santa Barbara County", latitude: 34.4190, longitude: -119.5970 },
  { name: "Carpinteria", county: "Santa Barbara County", latitude: 34.3920, longitude: -119.5200 },
  { name: "Goleta", county: "Santa Barbara County", latitude: 34.4200, longitude: -119.8500, zoom: 11 },

  // San Luis Obispo County
  { name: "San Luis Obispo", county: "San Luis Obispo County", latitude: 35.2000, longitude: -120.7200, zoom: 10, aliases: ["SLO"] },
  { name: "Pismo Beach", county: "San Luis Obispo County", latitude: 35.1400, longitude: -120.6450 },
  { name: "Grover Beach", county: "San Luis Obispo County", latitude: 35.1200, longitude: -120.6300 },
  { name: "Avila Beach", county: "San Luis Obispo County", latitude: 35.1780, longitude: -120.7330 },
  { name: "Morro Bay", county: "San Luis Obispo County", latitude: 35.3700, longitude: -120.8600 },

  // Central Coast and the Bay Area
  { name: "Monterey", county: "Monterey County", latitude: 36.6100, longitude: -121.8800 },
  { name: "Santa Cruz", county: "Santa Cruz County", latitude: 36.9650, longitude: -122.0200, zoom: 11 },
  { name: "Capitola", county: "Santa Cruz County", latitude: 36.9720, longitude: -121.9530 },
  { name: "Aptos", county: "Santa Cruz County", latitude: 36.9680, longitude: -121.9000, aliases: ["Rio del Mar"] },
  { name: "Pacifica", county: "San Mateo County", latitude: 37.6300, longitude: -122.4950 },
  { name: "San Francisco", county: "San Francisco County", latitude: 37.7800, longitude: -122.4500, zoom: 11, aliases: ["SF"] },
  { name: "Alameda", county: "Alameda County", latitude: 37.7600, longitude: -122.2600 },
  { name: "Inverness", county: "Marin County", latitude: 38.1000, longitude: -122.8600, zoom: 11, aliases: ["Tomales Bay"] },
];

/**
 * Cities whose name or an alias matches the query. An exact match ("LA")
 * ranks first, then a match at the start of the name, then at the start of
 * any word in it ("monica" finds Santa Monica).
 */
export function matchCities(query: string, limit = 4): CoastalCity[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const score = (city: CoastalCity) => {
    const names = [city.name, ...(city.aliases ?? [])].map((n) => n.toLowerCase());
    if (names.some((n) => n === q)) return 0;
    if (names.some((n) => n.startsWith(q))) return 1;
    if (names.some((n) => n.split(/[\s-]+/).some((word) => word.startsWith(q)))) return 2;
    // Mid-word matches only once the query is long enough to mean something.
    if (q.length >= 3 && names.some((n) => n.includes(q))) return 3;
    return Infinity;
  };
  return COASTAL_CITIES
    .map((city) => ({ city, rank: score(city) }))
    .filter((x) => x.rank < Infinity)
    .sort((a, b) => a.rank - b.rank || a.city.name.localeCompare(b.city.name))
    .slice(0, limit)
    .map((x) => x.city);
}

/**
 * Whether a beach's name puts it in this city: "Hermosa Beach - 26th St" is in
 * Hermosa Beach. Beaches carry no city field, and their names nearly always
 * lead with the town. Aliases under four letters ("LA", "OB") are skipped,
 * since they turn up inside unrelated words.
 */
export function isBeachInCity(beachName: string, city: CoastalCity) {
  const name = beachName.toLowerCase();
  return [city.name, ...(city.aliases ?? [])]
    .filter((n) => n.length >= 4)
    .some((n) => new RegExp(`\\b${n.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(name));
}
