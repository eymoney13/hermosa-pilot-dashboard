// Sewage spill reports, read out of the water-quality news feed.
//
// The model forecasts bacteria from weather and ocean conditions; it cannot
// know that a sewer line broke yesterday. When a spill closes the water at one
// of our beaches, a green "Normal" next to it would be wrong, so the prediction
// is overridden to high, with the spill as the top factor, until a later
// article reports the beach reopened.
//
// Pure functions only. Storage lives in lib/spillStore.ts; the wiring in
// app/[location]/page.tsx.
//
// HOW A REPORT IS PLACED. Articles name places, not coordinates, so a small
// gazetteer of coastal spots maps names to points:
//   - Specific places (a named beach, pier or beach town) can produce a
//     CLOSURE: any of our beaches within CLOSURE_MILES is overridden.
//   - Vague places (a city that spans miles of coast, a county) only ever
//     produce a NEARBY notice. "Sewage spill in Malibu" must not mark Surfrider
//     closed when the closure is twelve miles up the coast.
//   - When an article names any specific place, its vague places are ignored,
//     because the specific ones already say where the closure is.

import type { BeachData, Driver, ForecastDay } from "./data";
import type { NewsItem } from "./news";
import { distanceMiles } from "./geo";

export const CLOSURE_MILES = 2;
export const NEARBY_MILES = 15;

// The Palos Verdes peninsula splits our coast into two stretches of water that
// do not share a spill: Santa Monica Bay with Malibu and Ventura to the north,
// San Pedro Bay with Long Beach and Orange County to the south. Straight-line
// distance alone ignored it, so a Long Beach report flagged Redondo and Hermosa
// (13-15 mi as the crow flies, 25+ by water). The line runs from Palos Verdes
// Point; Torrance Beach is the southernmost north-side spot we track.
export function coastSegment(at: { latitude: number; longitude: number }): "north" | "south" {
  return at.latitude >= 33.775 && at.longitude <= -118.37 ? "north" : "south";
}
// What the overridden prediction reads. High enough to sit in the top tier
// whatever the model said; a beach the model already had higher keeps its own.
export const SPILL_PROBABILITY = 0.95;
export const SPILL_FACTOR = "Sewage spill";

export interface SpillPlace {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  specific: boolean;
  aliases: string[];
  // Vague places only: roughly how far the place reaches from its centre. A
  // vague report only flags beaches inside it ("in Malibu" is not shown at
  // Will Rogers), and a reopening for it clears the spills inside it
  // ("Malibu beaches reopen" clears Leo Carrillo).
  radiusMi?: number;
  // The health agency that opens and closes the water here. A vague
  // reopening only clears places of the same agency: "Ventura County beaches
  // reopen" says nothing about Leo Carrillo, 20 miles inside its radius.
  area: HealthArea;
}

// Who posts closures for a stretch of coast: the county's environmental
// health office, except that Long Beach runs its own health department and
// San Francisco's beaches are posted by its Public Utilities Commission.
export type HealthArea =
  | "marin" | "sanfrancisco" | "alameda" | "sanmateo" | "santacruz" | "monterey"
  | "slo" | "santabarbara" | "ventura" | "lacounty" | "longbeach" | "orange" | "sandiego";

const p = (
  id: string, name: string, latitude: number, longitude: number,
  aliases: string[], extra: Partial<SpillPlace> = {}
): Omit<SpillPlace, "area"> => ({ id, name, latitude, longitude, specific: true, aliases, ...extra });

const vague = (
  id: string, name: string, latitude: number, longitude: number,
  aliases: string[], radiusMi: number
): Omit<SpillPlace, "area"> => p(id, name, latitude, longitude, aliases, { specific: false, radiusMi });

// North to south. Aliases are matched case-insensitively on word boundaries,
// longest first, so "Santa Monica Pier" is not also read as vague "Santa Monica".
const inArea = (area: HealthArea, places: Omit<SpillPlace, "area">[]): SpillPlace[] =>
  places.map((place) => ({ ...place, area }));

export const SPILL_PLACES: SpillPlace[] = [
  // The counties below LA and Orange have no beach on the live board yet; their
  // places are here so the agencies' pages can be read as soon as one goes
  // live. A name used in two counties ("ocean beach", "silver strand") is
  // listed under both and settled by extractPlaces.
  ...inArea("marin", [
  p("hearts-desire", "Heart's Desire Beach", 38.132, -122.892, ["heart's desire", "hearts desire"]),
  p("chicken-ranch", "Chicken Ranch Beach", 38.109, -122.865, ["chicken ranch"]),
  p("millerton-point", "Millerton Point", 38.108, -122.845, ["millerton point", "millerton"]),
  vague("tomales-bay", "Tomales Bay", 38.15, -122.89, ["tomales bay"], 8),
  p("stinson-beach", "Stinson Beach", 37.9, -122.643, ["stinson beach", "stinson"]),
  p("muir-beach", "Muir Beach", 37.861, -122.576, ["muir beach"]),
  p("rodeo-beach", "Rodeo Beach", 37.832, -122.537, ["rodeo beach", "rodeo lagoon"]),
  p("kirby-cove", "Kirby Cove", 37.827, -122.49, ["kirby cove"]),
  vague("marin-county", "Marin County", 38.0, -122.72, ["marin county"], 25),
  ]),
  ...inArea("sanfrancisco", [
  p("aquatic-park", "Aquatic Park", 37.807, -122.423, ["aquatic park", "hyde street pier"]),
  p("crissy-field", "Crissy Field", 37.805, -122.465, ["crissy field"]),
  p("baker-beach", "Baker Beach", 37.794, -122.484, ["baker beach"]),
  p("china-beach", "China Beach", 37.788, -122.491, ["china beach"]),
  p("crane-cove", "Crane Cove Park", 37.763, -122.385, ["crane cove", "islais creek", "mission creek"]),
  p("ocean-beach-sf", "Ocean Beach", 37.76, -122.511, ["ocean beach"]),
  p("fort-funston", "Fort Funston", 37.715, -122.505, ["fort funston"]),
  p("candlestick", "Candlestick Point", 37.708, -122.38, ["candlestick point", "jackrabbit beach", "sunnydale cove", "windsurfer circle"]),
  ]),
  ...inArea("alameda", [
  p("crown-beach", "Crown Beach", 37.759, -122.265, ["crown beach", "crown memorial", "robert crown"]),
  ]),
  ...inArea("sanmateo", [
  p("sharp-park", "Sharp Park Beach", 37.63, -122.495, ["sharp park", "pacifica state beach", "linda mar", "rockaway beach", "pacifica"]),
  p("montara", "Montara State Beach", 37.545, -122.515, ["montara"]),
  p("pillar-point", "Pillar Point", 37.5, -122.48, ["pillar point", "half moon bay harbor"]),
  p("francis-beach", "Francis State Beach", 37.465, -122.445, ["francis state beach", "francis beach", "half moon bay state beach"]),
  vague("half-moon-bay", "Half Moon Bay", 37.46, -122.44, ["half moon bay"], 4),
  vague("san-mateo-county", "San Mateo County", 37.45, -122.43, ["san mateo county"], 25),
  ]),
  ...inArea("santacruz", [
  p("natural-bridges", "Natural Bridges", 36.951, -122.057, ["natural bridges", "mitchell's cove", "mitchells cove", "mitchell’s cove", "lighthouse field"]),
  p("cowell-beach", "Cowell Beach", 36.962, -122.024, ["cowell beach", "cowell's beach", "cowells beach", "cowell’s beach", "santa cruz main beach", "main beach santa cruz", "santa cruz wharf"]),
  p("seabright", "Seabright Beach", 36.963, -122.008, ["seabright", "twin lakes", "san lorenzo river"]),
  p("capitola", "Capitola Beach", 36.972, -121.951, ["capitola", "soquel creek"]),
  p("new-brighton", "New Brighton State Beach", 36.978, -121.938, ["new brighton"]),
  p("seacliff", "Seacliff State Beach", 36.971, -121.913, ["seacliff", "sea cliff state beach"]),
  p("rio-del-mar", "Rio del Mar", 36.969, -121.906, ["rio del mar", "aptos creek"]),
  p("sunset-state-beach", "Sunset State Beach", 36.89, -121.83, ["sunset state beach"]),
  vague("santa-cruz", "Santa Cruz", 36.962, -122.02, ["santa cruz"], 3),
  vague("santa-cruz-county", "Santa Cruz County", 36.95, -121.95, ["santa cruz county"], 20),
  ]),
  ...inArea("monterey", [
  p("pacific-grove", "Pacific Grove", 36.626, -121.915, ["pacific grove", "lovers point", "lover's point", "lover’s point"]),
  p("monterey-harbor", "Monterey Harbor", 36.605, -121.89, ["monterey harbor", "san carlos beach", "cannery row", "monterey municipal beach"]),
  p("monterey-state-beach", "Monterey State Beach", 36.612, -121.858, ["monterey state beach", "monterey beach", "del monte beach", "sand city"]),
  p("carmel", "Carmel Beach", 36.553, -121.93, ["carmel beach", "carmel river", "carmel-by-the-sea"]),
  vague("monterey-county", "Monterey County", 36.6, -121.9, ["monterey county"], 25),
  ]),
  ...inArea("slo", [
  p("cambria", "Cambria", 35.565, -121.105, ["cambria", "moonstone beach", "san simeon", "hearst memorial"]),
  p("cayucos", "Cayucos", 35.449, -120.908, ["cayucos"]),
  p("morro-bay", "Morro Bay", 35.376, -120.865, ["morro bay", "morro strand", "morro rock"]),
  p("avila-beach", "Avila Beach", 35.178, -120.733, ["avila beach", "avila", "port san luis", "olde port"]),
  p("shell-beach", "Shell Beach", 35.155, -120.67, ["shell beach"]),
  p("pismo-beach", "Pismo Beach", 35.138, -120.644, ["pismo beach", "pismo state beach", "pismo pier", "pismo"]),
  p("oceano", "Oceano", 35.1, -120.628, ["grover beach", "oceano"]),
  vague("slo-county", "San Luis Obispo County", 35.3, -120.8, ["san luis obispo county", "slo county"], 30),
  ]),
  ...inArea("santabarbara", [
  p("guadalupe-dunes", "Guadalupe Dunes", 34.97, -120.65, ["guadalupe dunes"]),
  p("jalama", "Jalama Beach", 34.511, -120.501, ["jalama"]),
  p("gaviota", "Gaviota State Beach", 34.471, -120.228, ["gaviota"]),
  p("refugio", "Refugio State Beach", 34.463, -120.069, ["refugio"]),
  p("el-capitan", "El Capitan State Beach", 34.458, -120.022, ["el capitan", "el capitán"]),
  p("isla-vista", "Isla Vista", 34.408, -119.862, ["isla vista", "coal oil point"]),
  p("goleta-beach", "Goleta Beach", 34.417, -119.829, ["goleta beach", "goleta"]),
  p("arroyo-burro", "Arroyo Burro Beach", 34.402, -119.743, ["arroyo burro", "hendry's beach", "hendrys beach", "hendry’s beach", "hope ranch"]),
  p("leadbetter", "Leadbetter Beach", 34.402, -119.698, ["leadbetter", "ledbetter"]),
  p("east-beach-sb", "East Beach", 34.416, -119.676, ["east beach at mission creek", "east beach @ mission creek", "east beach @ sycamore creek", "east beach santa barbara", "stearns wharf"]),
  p("butterfly-beach", "Butterfly Beach", 34.418, -119.637, ["butterfly beach", "hammonds", "hammond's beach"]),
  p("summerland", "Summerland Beach", 34.418, -119.595, ["summerland", "lookout park"]),
  p("carpinteria", "Carpinteria", 34.392, -119.52, ["carpinteria"]),
  vague("santa-barbara", "Santa Barbara", 34.415, -119.69, ["santa barbara"], 4),
  vague("santa-barbara-county", "Santa Barbara County", 34.6, -120.1, ["santa barbara county"], 40),
  ]),
  // Ventura County. The county's log of beach postings names its own sampling
  // spots ("Ormond Beach- J St", "Promenade Park Beach- Figueroa St.").
  ...inArea("ventura", [
  p("rincon", "Rincon", 34.373, -119.476, ["rincon"]),
  p("solimar", "Solimar", 34.31, -119.36, ["solimar", "mondos cove", "mondo's cove"]),
  p("emma-wood", "Emma Wood", 34.29, -119.33, ["emma wood"]),
  p("surfers-point", "Surfers Point", 34.274, -119.302, ["surfers point", "surfer's point", "surfer’s point", "promenade park"]),
  p("san-buenaventura", "San Buenaventura State Beach", 34.262, -119.282, ["san buenaventura state beach", "s. b. state beach", "s.b. state beach"]),
  p("ventura-harbor", "Ventura Harbor", 34.245, -119.265, ["ventura harbor", "marina park", "peninsula beach", "harbor cove", "surfer's knoll", "surfer’s knoll", "surfers knoll"]),
  p("oxnard-shores", "Oxnard Shores", 34.21, -119.25, ["oxnard shores", "oxnard beach"]),
  p("channel-islands-harbor", "Channel Islands Harbor", 34.165, -119.227, ["channel islands harbor", "hollywood beach", "kiddie beach", "hobie beach"]),
  p("silver-strand", "Silver Strand Beach", 34.155, -119.222, ["silver strand", "silverstrand"]),
  p("port-hueneme", "Port Hueneme", 34.144, -119.196, ["port hueneme", "hueneme beach"]),
  p("ormond-beach", "Ormond Beach", 34.128, -119.178, ["ormond beach"]),
  p("point-mugu", "Point Mugu", 34.086, -119.06, ["point mugu", "pt. mugu", "mugu"]),
  vague("ventura-county", "Ventura County", 34.25, -119.25, ["ventura county"], 25),
  ]),
  ...inArea("lacounty", [
  // Malibu. LA County's notices bound closures by the county line ("From
  // Ventura/LA County border ending at Lachusa Canyon").
  p("county-line", "County Line", 34.051, -118.962, ["ventura/la county border", "ventura/la county line", "ventura/la border", "ventura/los angeles county line", "ventura-los angeles county line"]),
  p("leo-carrillo", "Leo Carrillo", 34.045, -118.934, ["leo carrillo"]),
  p("nicholas-canyon", "Nicholas Canyon", 34.042, -118.916, ["nicholas canyon"]),
  p("el-pescador", "El Pescador", 34.041, -118.894, ["el pescador"]),
  p("la-piedra", "La Piedra", 34.04, -118.889, ["la piedra"]),
  p("el-matador", "El Matador", 34.038, -118.875, ["el matador"]),
  p("broad-beach", "Broad Beach", 34.034, -118.85, ["broad beach"]),
  p("zuma", "Zuma Beach", 34.016, -118.822, ["zuma"]),
  p("point-dume", "Point Dume", 34.003, -118.806, ["point dume", "pt. dume", "westward beach"]),
  p("paradise-cove", "Paradise Cove", 34.02, -118.786, ["paradise cove"]),
  p("escondido", "Escondido Beach", 34.025, -118.765, ["escondido beach", "escondido creek"]),
  p("surfrider", "Surfrider Beach", 34.0345, -118.678, ["surfrider", "malibu lagoon", "malibu pier", "malibu creek"]),
  p("carbon-beach", "Carbon Beach", 34.037, -118.66, ["carbon beach"]),
  p("las-tunas", "Las Tunas", 34.04, -118.6, ["las tunas"]),
  p("topanga", "Topanga", 34.038, -118.582, ["topanga"]),
  vague("malibu", "Malibu", 34.03, -118.78, ["malibu"], 11),
  // Santa Monica Bay
  p("will-rogers", "Will Rogers State Beach", 34.035, -118.536, ["will rogers"]),
  p("santa-monica-beach", "Santa Monica State Beach", 34.012, -118.502, ["santa monica pier", "santa monica state beach", "santa monica beach"]),
  vague("santa-monica", "Santa Monica", 34.01, -118.5, ["santa monica"], 3),
  p("venice", "Venice Beach", 33.985, -118.473, ["venice beach", "venice pier", "venice breakwater"]),
  p("marina-del-rey", "Marina del Rey", 33.98, -118.455, ["marina del rey", "mother's beach", "mothers beach"]),
  p("playa-del-rey", "Playa del Rey", 33.955, -118.447, ["playa del rey", "ballona creek"]),
  p("dockweiler", "Dockweiler Beach", 33.92, -118.43, ["dockweiler", "hyperion"]),
  p("el-segundo", "El Segundo Beach", 33.913, -118.425, ["el segundo"]),
  p("manhattan-beach", "Manhattan Beach", 33.884, -118.411, ["manhattan beach"]),
  p("hermosa-beach", "Hermosa Beach", 33.862, -118.401, ["hermosa beach", "hermosa pier"]),
  p("redondo-beach", "Redondo Beach", 33.84, -118.392, ["redondo beach", "redondo pier", "king harbor"]),
  p("torrance-beach", "Torrance Beach", 33.81, -118.39, ["torrance beach", "malaga cove"]),
  vague("palos-verdes", "Palos Verdes", 33.77, -118.41, ["palos verdes"], 6),
  p("royal-palms", "Royal Palms Beach", 33.716, -118.32, ["royal palms", "white point"]),
  p("cabrillo-beach", "Cabrillo Beach", 33.708, -118.284, ["cabrillo beach"]),
  vague("san-pedro", "San Pedro", 33.73, -118.29, ["san pedro"], 4),
  ]),
  // Long Beach's own health department, not the county's.
  ...inArea("longbeach", [
  p("long-beach", "Long Beach", 33.76, -118.17, ["long beach", "belmont shore", "belmont pier", "alamitos bay"]),
  ]),
  // Orange County
  ...inArea("orange", [
  p("seal-beach", "Seal Beach", 33.74, -118.105, ["seal beach"]),
  p("surfside", "Surfside Beach", 33.728, -118.085, ["surfside"]),
  p("sunset-beach", "Sunset Beach", 33.716, -118.068, ["sunset beach"]),
  p("bolsa-chica", "Bolsa Chica", 33.69, -118.04, ["bolsa chica"]),
  p("huntington-beach", "Huntington Beach", 33.645, -117.99, ["huntington beach", "huntington state beach", "huntington pier", "santa ana river"]),
  p("newport-beach", "Newport Beach", 33.607, -117.928, ["newport beach", "newport pier", "newport bay", "newport harbor", "balboa"]),
  p("corona-del-mar", "Corona del Mar", 33.59, -117.87, ["corona del mar"]),
  p("crystal-cove", "Crystal Cove", 33.574, -117.84, ["crystal cove"]),
  p("laguna-beach", "Laguna Beach", 33.542, -117.785, ["laguna beach", "aliso beach", "aliso creek"]),
  p("doheny", "Doheny State Beach", 33.461, -117.684, ["doheny", "dana point", "capistrano beach"]),
  p("san-clemente", "San Clemente", 33.42, -117.62, ["san clemente"]),
  ]),
  // San Diego County. Imperial Beach and Coronado close for weeks at a time
  // when the Tijuana River carries sewage north.
  ...inArea("sandiego", [
  p("oceanside", "Oceanside", 33.192, -117.382, ["oceanside", "buccaneer beach", "san luis rey river"]),
  p("carlsbad", "Carlsbad", 33.13, -117.332, ["carlsbad", "tamarack", "agua hedionda", "batiquitos"]),
  p("encinitas", "Encinitas", 33.045, -117.297, ["encinitas", "moonlight beach", "swami's", "swamis", "leucadia"]),
  p("cardiff", "Cardiff State Beach", 33.015, -117.282, ["cardiff", "san elijo"]),
  p("solana-beach", "Solana Beach", 32.99, -117.273, ["solana beach", "fletcher cove"]),
  p("del-mar", "Del Mar", 32.96, -117.268, ["del mar", "san dieguito"]),
  p("torrey-pines", "Torrey Pines", 32.93, -117.26, ["torrey pines", "los penasquitos", "los peñasquitos"]),
  p("la-jolla-shores", "La Jolla Shores", 32.858, -117.257, ["la jolla shores", "scripps pier", "kellogg park"]),
  p("la-jolla-cove", "La Jolla Cove", 32.85, -117.272, ["la jolla cove", "children's pool", "childrens pool", "children’s pool"]),
  p("windansea", "Windansea Beach", 32.83, -117.281, ["windansea", "wind an sea", "whispering sands", "nicholson point", "marine street"]),
  vague("la-jolla", "La Jolla", 32.84, -117.27, ["la jolla"], 3),
  p("pacific-beach", "Pacific Beach", 32.795, -117.257, ["pacific beach", "crystal pier", "tourmaline"]),
  p("mission-bay", "Mission Bay", 32.78, -117.225, ["mission bay", "fiesta island", "de anza cove", "bonita cove", "vacation isle", "sail bay"]),
  p("mission-beach", "Mission Beach", 32.771, -117.253, ["mission beach", "belmont park"]),
  p("ocean-beach-sd", "Ocean Beach", 32.749, -117.253, ["ocean beach", "ob pier", "san diego river"]),
  p("sunset-cliffs", "Sunset Cliffs", 32.72, -117.255, ["sunset cliffs"]),
  p("coronado", "Coronado", 32.68, -117.178, ["coronado"]),
  p("silver-strand-sd", "Silver Strand State Beach", 32.63, -117.14, ["silver strand"]),
  p("imperial-beach", "Imperial Beach", 32.575, -117.133, ["imperial beach", "tijuana river", "tijuana slough", "border field"]),
  vague("san-diego-county", "San Diego County", 32.95, -117.25, ["san diego county"], 40),
  ]),
];

const PLACE_BY_ID = new Map(SPILL_PLACES.map((place) => [place.id, place]));

// Every alias, longest first, so a matched span is consumed before a shorter
// alias inside it ("santa monica pier" before "santa monica") gets a look.
// An alias two counties share carries both places.
const ALIASES = [...SPILL_PLACES
  .flatMap((place) => place.aliases.map((alias) => ({ alias, id: place.id })))
  .reduce((byAlias, { alias, id }) => byAlias.set(alias, [...(byAlias.get(alias) ?? []), id]), new Map<string, string[]>())]
  .map(([alias, ids]) => ({ alias, ids }))
  .sort((a, b) => b.alias.length - a.alias.length);

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The places a text names. A name two counties share ("Ocean Beach") is
 * read as the one in `area` when the caller knows whose notice it is, else
 * as the one in a county the text names some other place in; with neither,
 * it is left out rather than guessed.
 */
export function extractPlaces(text: string, area?: HealthArea): SpillPlace[] {
  let hay = text.toLowerCase();
  const found = new Set<string>();
  const shared: string[][] = [];
  for (const { alias, ids } of ALIASES) {
    const re = new RegExp(`(^|[^a-z])${escapeRe(alias)}(?![a-z])`, "g");
    if (re.test(hay)) {
      if (ids.length === 1) found.add(ids[0]);
      else shared.push(ids);
      hay = hay.replace(re, (_m, lead: string) => `${lead}${" ".repeat(alias.length)}`);
    }
  }
  const areas = new Set(area ? [area] : [...found].map((id) => PLACE_BY_ID.get(id)?.area));
  for (const ids of shared) {
    const pick = ids.filter((id) => areas.has(PLACE_BY_ID.get(id)?.area));
    if (pick.length === 1) found.add(pick[0]);
  }
  return SPILL_PLACES.filter((place) => found.has(place.id));
}

// ── Classification ────────────────────────────────────────────────────────

const SEWAGE_RE = /\bsewage\b|\bwastewater\b|\bsewer\s+(spill|overflow|release|discharge|line|main|break)|\bsewer\s+system\s+(spill|overflow)/i;
// Mentioning sewage is not enough: "Hyperion wastewater plant wins funding" is
// not a spill. The text must also describe something getting into the water.
const EVENT_RE = /\bspill(s|ed|ing)?\b|\breleas(e|es|ed|ing)\b|\bdischarg(e|es|ed|ing)\b|\boverflow(s|ed|ing)?\b|\bleak(s|ed|ing)?\b|\bcontaminat|\bclos(ure|ed|es|ing)\b/i;
const CLOSURE_RE = /\bclos(ure|ed|es|ing)\b|\bshut\b|\bavoid (water )?contact\b/i;

// The water itself closed: beaches, ocean water, shoreline or swimming areas
// named within a few words of a closure. Not a road, lot or pier-parking
// closure. Only trusted from an official source (see classifyNewsItem).
const WATER_CLOSED_RE = /\b(beach(es)?|ocean water|shoreline|coastline|swimming areas?)\b[\w\s,'-]{0,40}?\b(clos(ed|es|ing)|closure)\b|\b(clos(ed|es|ing)|closure)\b[\w\s,'-]{0,40}?\b(beach(es)?|ocean water|shoreline|coastline|swimming areas?)\b|\bavoid (water|ocean water) contact\b/i;
// Many beach towns are named "... Beach", so "Hermosa Beach parking lot
// closure" matches the pattern above. When the text is about roads, parking or
// facilities, the closure only counts if it plainly concerns the water.
const LAND_RE = /\b(parking|lots?|roads?|streets?|highway|pch|lanes?|traffic|ramps?|trails?|restrooms?|bike path|boardwalk|strand|construction|repairs?|pier)\b/i;
const PLAINLY_WATER_RE = /\bocean water\b|\bwater contact\b|\bswimming\b|\bwet sand\b|\bbeaches\s+(are\s+)?closed\b|\bbeach(es)? closures?\b/i;
/**
 * Does an official text close the water, or report sewage getting into it?
 * For the agencies' pages, whose alerts also cover parking lots and trails.
 */
export function describesWaterClosure(text: string): boolean {
  return (SEWAGE_RE.test(text) && EVENT_RE.test(text)) || waterClosed(text);
}

function waterClosed(text: string): boolean {
  return WATER_CLOSED_RE.test(text) && (!LAND_RE.test(text) || PLAINLY_WATER_RE.test(text));
}

// "Closure Partially Lifted" counts too: LA County headlines a notice that way
// when it lifts some closures and keeps others (Dec 11, 2026).
const REOPEN_RE = /\breopen(s|ed|ing)?\b|\bre-open(s|ed|ing)?\b|\bclosures?\s+(is\s+|are\s+|has been\s+|have been\s+)?((partially|partly|fully)\s+)?(lifted|ended|rescinded|cancell?ed)\b|\blift(s|ed)?\s+(the\s+)?(ocean water\s+)?closures?\b/i;

// "Remain closed until it can reopen" is a closure, not a reopening. A reopen
// word only counts when nothing in the few words before it makes it future or
// conditional.
const NOT_YET_RE = /\b(until|before|will|would|to|can|could|may|might|when|once|not|expected|plans?)\b[\w\s,'-]{0,30}$/i;
function saysReopened(text: string): boolean {
  const re = new RegExp(REOPEN_RE.source, "gi");
  for (const m of text.matchAll(re)) {
    if (!NOT_YET_RE.test(text.slice(Math.max(0, m.index - 40), m.index))) return true;
  }
  return false;
}

// A notice that lifts some closures and keeps others ("Closure Partially
// Lifted While Some Closures Remain in Effect"). An excerpt of it cannot say
// which places were lifted and which stay closed, so it is not read as either;
// LA County's own notices are read whole by readCountyNotice
// (lib/countyNotice.ts), which can.
const STILL_CLOSED_RE = /\b(some|other)\s+(ocean water\s+)?closures?\s+remain\b|\bremains?\s+(closed|under (an )?(ocean water )?closure)\b|\b(closures?|closed)\s+remains?\s+in\s+effect\b/i;

export type SpillReportKind = "spill" | "reopen";

export interface SpillReport {
  url: string;
  title: string;
  source: string | null;
  published: string | null; // ISO 8601
  kind: SpillReportKind;
  places: string[]; // SpillPlace ids
  // The volume the article reported, as written: "3.9 million gallons per
  // day", "millions of gallons". Null when it gave none.
  gallons: string | null;
}

const NUM = String.raw`\d[\d,]*(?:\.\d+)?(?:\s*(?:million|thousand|billion))?`;
const GALLONS_RE = new RegExp(
  String.raw`\b(?:(about|approximately|roughly|nearly|an estimated|estimated|more than|over|up to|at least)\s+)?` +
  String.raw`(${NUM}|millions|thousands|hundreds)\s+(of\s+)?gallons\b(\s+(?:per|a|each)\s+day|\s+daily)?`,
  "i"
);

// The largest volume an article states, as a phrase to repeat back.
export function extractGallons(text: string): string | null {
  const re = new RegExp(GALLONS_RE.source, "gi");
  let best: { phrase: string; size: number } | null = null;
  for (const m of text.matchAll(re)) {
    const [, qualifier, amount, of, perDay] = m;
    const a = amount.toLowerCase().replace(/\s+/g, " ");
    const n = parseFloat(a.replace(/,/g, ""));
    const scale = /billion/.test(a) ? 1e9 : /million/.test(a) ? 1e6 : /thousand/.test(a) ? 1e3 : 1;
    const size = Number.isFinite(n) ? n * scale : a === "millions" ? 2e6 : a === "thousands" ? 2e3 : 200;
    const phrase = [qualifier?.toLowerCase(), a, of ? "of gallons" : "gallons"].filter(Boolean).join(" ")
      + (perDay ? ` ${perDay.trim().toLowerCase()}` : "");
    if (!best || size > best.size) best = { phrase, size };
  }
  return best?.phrase ?? null;
}

// ── Official sources (plus two trusted newsrooms) ────────────────────────
// A spill draws dozens of articles that copy, round and sometimes garble the
// official notice (a closure "of all Malibu beaches" that was really four).
// Only a city, county or state site is taken as a report: any .gov address,
// or one of the SoCal city/county sites that never moved to .gov.
const OFFICIAL_HOSTS = [
  // Cities
  "malibucity.org", "smgov.net", "beachcities.org", "redondo.org", "torranceca.gov",
  "rpvca.gov", "palosverdes.com", "pvestates.org", "cityofpalosverdes.com",
  "oxnard.org", "cityofventura.ca.gov", "cityofventura.net", "carpinteria.ca.us",
  "sealbeachca.gov", "surfcity-hb.org", "huntingtonbeachca.gov", "newportbeachca.gov",
  "lagunabeachcity.net", "danapoint.org", "san-clemente.org", "cityofsanclemente.org",
  // Counties and their health departments
  "ventura.org", "vcrma.org", "ochealthinfo.com", "ocbeachinfo.com", "ocgov.com", "ocsewers.com", "ocsd.com",
  "lacsd.org", "sbcounty.gov", "countyofsb.org",
  // Further up the coast (lib/countyStatus.ts reads their pages)
  "sfpuc.org", "sfwater.org", "smchealth.org", "scceh.org", "santacruzhealth.org", "ebparks.org",
];

// The local TV newsrooms whose spill reporting is trusted alongside official
// notices: they quote the health department and report closures quickly when
// the official page never reaches the feed (Long Beach, Dec 2026).
const TRUSTED_NEWS_HOSTS = ["abc7.com", "ktla.com"];

function hostOf(url: string): string | null {
  try { return new URL(url).hostname.toLowerCase(); } catch { return null; }
}

const onHost = (host: string, hosts: string[]) => hosts.some((h) => host === h || host.endsWith(`.${h}`));

export function isOfficialSource(url: string): boolean {
  const host = hostOf(url);
  if (!host) return false;
  return /(^|\.)gov$/.test(host)
    || /(^|\.)ca\.us$/.test(host)
    || onHost(host, OFFICIAL_HOSTS);
}

export function isTrustedNews(url: string): boolean {
  const host = hostOf(url);
  return host != null && onHost(host, TRUSTED_NEWS_HOSTS);
}

/**
 * May this page be read as a spill report at all? Official sites always; a
 * trusted newsroom only when the headline itself is about a spill or a
 * reopening, since their pages also carry other stories' headlines in the
 * snippet ("Officers swarm Sherman Oaks ... Massive sewage spill closes ...").
 */
export function isTrustedReport(url: string, title: string): boolean {
  if (isOfficialSource(url)) return true;
  return isTrustedNews(url) && (SEWAGE_RE.test(title) || saysReopened(title));
}

// One item per URL, its snippets combined: the same article in two feeds can
// carry two different excerpts (ABC7's Malibu paragraph in one, its Belmont
// Pier paragraph in the other), and each may name places the other misses.
// The earliest date is kept, as the closest to when it was reported.
export function combineByUrl(items: NewsItem[]): NewsItem[] {
  const byUrl = new Map<string, NewsItem>();
  for (const item of items) {
    if (!item.url) continue;
    const kept = byUrl.get(item.url);
    if (!kept) { byUrl.set(item.url, { ...item }); continue; }
    if (item.snippet && !(kept.snippet ?? "").includes(item.snippet)) {
      kept.snippet = kept.snippet ? `${kept.snippet} … ${item.snippet}` : item.snippet;
    }
    if (item.published && (!kept.published || item.published < kept.published)) kept.published = item.published;
    kept.source ??= item.source;
  }
  return [...byUrl.values()];
}

// An official page → a placed spill or reopening report, or null when it is
// not official, is about something else, or names nowhere we can place.
export function classifyNewsItem(item: NewsItem): SpillReport | null {
  if (!isTrustedReport(item.url, item.title)) return null;
  const official = isOfficialSource(item.url);
  const text = `${item.title} ${item.snippet ?? ""}`;
  // An official closure of the water counts even without the word "sewage":
  // LA County closes (rather than posts an advisory for) ocean water only when
  // sewage has reached it, and Google often cuts a notice's title off right
  // before the cause ("BEACHES CLOSED FROM EL MATADOR ... DUE ...").
  // News must name the sewage itself.
  const sewage = (SEWAGE_RE.test(text) && EVENT_RE.test(text)) || (official && waterClosed(text));
  // An official notice that a beach reopened needs no other word for it
  // ("Capitola Beach Reopens; Public Health Officials Urge Continued Caution").
  const reopen = saysReopened(text) && (sewage || CLOSURE_RE.test(text) || (official && /\bbeach(es)?\b/i.test(text)));
  if (!sewage && !reopen) return null;
  // Lifts some, keeps others: the excerpt can't say which places are which.
  if (reopen && STILL_CLOSED_RE.test(text)) return null;
  const places = extractPlaces(text);
  if (places.length === 0) return null;
  return {
    url: item.url,
    title: item.title,
    source: item.source,
    published: item.published,
    // "Malibu beaches reopen after sewage spill" is about the reopening.
    kind: reopen ? "reopen" : "spill",
    gallons: extractGallons(text),
    places: places.map((place) => place.id),
  };
}

const timeOf = (report: SpillReport) => {
  const t = report.published ? Date.parse(report.published) : NaN;
  return Number.isFinite(t) ? t : 0;
};

// The places a report actually puts the spill at: its specific places when it
// names any, otherwise its vague ones.
function placesOf(report: SpillReport): SpillPlace[] {
  const all = report.places.map((id) => PLACE_BY_ID.get(id)).filter((x): x is SpillPlace => x != null);
  const specific = all.filter((place) => place.specific);
  return specific.length > 0 ? specific : all;
}

// Does this reopening report clear a spill at `place`?
function reopenCovers(reopen: SpillReport, place: SpillPlace): boolean {
  return placesOf(reopen).some((r) =>
    r.id === place.id
    || (!r.specific && r.area === place.area && r.radiusMi != null && distanceMiles(r, place) <= r.radiusMi)
  );
}

export interface ActiveSpill {
  place: SpillPlace;
  report: SpillReport;
  // From the newest uncleared report for this place that gave a volume, which
  // need not be the newest report: follow-ups often drop the number.
  gallons: string | null;
}

// After a beach reopens, news keeps writing about the spill for days ("the
// sewage spill that closed Malibu beaches..."). For this long after a
// reopening, a news article about a spill at that place is taken as a recap,
// not a new closure. An official notice always starts a new closure, and so
// does news from after this window.
export const RECAP_DAYS = 7;
const DAY_MS = 86_400_000;

// The url suffix of an agency's all-clear (lib/countyStatus.ts): a page
// showing no closure, re-dated every day. It ends earlier closures but is not
// a reopening news would retell, so it never makes a new article a recap.
export const ALL_CLEAR = "#all-clear";

// A news article that only retells a spill this place has already reopened from.
function isRecap(report: SpillReport, place: SpillPlace, reopens: SpillReport[]): boolean {
  if (isOfficialSource(report.url)) return false;
  const t = timeOf(report);
  return reopens.some((r) => !r.url.includes(ALL_CLEAR) && t > timeOf(r) && t - timeOf(r) <= RECAP_DAYS * DAY_MS && reopenCovers(r, place));
}

// Each place with a spill still in effect: the newest spill report for it that
// no later reopening report clears. There is no time limit; a closure lasts
// until something says it ended (or scripts/clear-spill.mjs is run).
export function activeSpills(reports: SpillReport[]): ActiveSpill[] {
  const reopens = reports.filter((r) => r.kind === "reopen");
  const byPlace = new Map<string, ActiveSpill>();
  const newer = (a: SpillReport, b: SpillReport | undefined) => !b || timeOf(a) > timeOf(b);
  const withGallons = new Map<string, SpillReport>();
  for (const report of reports) {
    if (report.kind !== "spill") continue;
    for (const place of placesOf(report)) {
      const cleared = reopens.some((r) => timeOf(r) >= timeOf(report) && reopenCovers(r, place));
      if (cleared || isRecap(report, place, reopens)) continue;
      const current = byPlace.get(place.id);
      if (newer(report, current?.report)) byPlace.set(place.id, { place, report, gallons: null });
      if (report.gallons && newer(report, withGallons.get(place.id))) withGallons.set(place.id, report);
    }
  }
  return [...byPlace.values()].map((spill) => ({ ...spill, gallons: withGallons.get(spill.place.id)?.gallons ?? null }));
}

// ── Impact on our beaches ────────────────────────────────────────────────

export type SpillTier = "closure" | "nearby";

export interface SpillImpact {
  tier: SpillTier;
  place: string; // display name of the nearest affected place
  // The place is a whole town or county, not a spot: the notice says "in
  // Malibu" rather than a distance to a centre point nobody would recognise.
  vague: boolean;
  miles: number; // rounded to one decimal
  title: string;
  url: string;
  source: string | null;
  published: string | null;
  gallons: string | null;
}

export function spillImpacts(
  spills: ActiveSpill[],
  beaches: Pick<BeachData, "code" | "latitude" | "longitude">[]
): Record<string, SpillImpact> {
  const out: Record<string, SpillImpact> = {};
  for (const beach of beaches) {
    if (!Number.isFinite(beach.latitude) || !Number.isFinite(beach.longitude)) continue;
    // Closure beats nearby; a named spot beats a vague town; then nearest.
    const rank = (tier: SpillTier, place: SpillPlace) => (tier === "closure" ? 0 : place.specific ? 1 : 2);
    let best: { rank: number; tier: SpillTier; miles: number; spill: ActiveSpill } | null = null;
    const segment = coastSegment(beach);
    for (const spill of spills) {
      if (coastSegment(spill.place) !== segment) continue;
      const miles = distanceMiles(beach, spill.place);
      const tier: SpillTier | null = spill.place.specific && miles <= CLOSURE_MILES
        ? "closure"
        : miles <= (spill.place.specific ? NEARBY_MILES : spill.place.radiusMi ?? NEARBY_MILES) ? "nearby" : null;
      if (!tier) continue;
      const r = rank(tier, spill.place);
      if (!best || r < best.rank || (r === best.rank && miles < best.miles)) best = { rank: r, tier, miles, spill };
    }
    if (best) {
      const { report, place } = best.spill;
      out[beach.code] = {
        tier: best.tier,
        place: place.name,
        vague: !place.specific,
        miles: Math.round(best.miles * 10) / 10,
        title: report.title,
        url: report.url,
        source: report.source,
        published: report.published,
        gallons: best.spill.gallons,
      };
    }
  }
  return out;
}

// ── Override ─────────────────────────────────────────────────────────────

// The factor's explanation under "Top contributing factors".
export function spillNote(spill: SpillImpact): string {
  return spill.gallons
    ? `Reports say ${spill.gallons} of sewage spilled, so the water is closed until tests show it is clean.`
    : "A sewage spill has been reported here, so the water is closed until tests show it is clean.";
}

function withSpillFirst<T>(list: T[] | undefined, first: T, same: (x: T) => boolean): T[] {
  return [first, ...(list ?? []).filter((x) => !same(x))];
}

function raiseDay(day: ForecastDay, driver: Driver): ForecastDay {
  return {
    ...day,
    probability: Math.max(day.probability, SPILL_PROBABILITY),
    status: "Not recommended",
    verdict: "Poor",
    drivers: withSpillFirst(day.drivers, driver, (d) => d.factor === SPILL_FACTOR),
    ...(day.factors ? { factors: withSpillFirst(day.factors, SPILL_FACTOR, (f) => f === SPILL_FACTOR) } : {}),
  };
}

// Closure beaches: today and every forecast day go to high, with the spill as
// the top factor. Past days stay as they were — they were real predictions.
// Nearby beaches only carry the notice; their prediction is the model's.
export function applySpillOverrides(
  beaches: BeachData[],
  impacts: Record<string, SpillImpact>
): BeachData[] {
  return beaches.map((beach) => {
    const spill = impacts[beach.code];
    if (!spill) return beach;
    if (spill.tier === "nearby") return { ...beach, spill };
    const driver: Driver = { factor: SPILL_FACTOR, direction: "increasing risk", note: spillNote(spill) };
    return {
      ...beach,
      spill,
      probability: Math.max(beach.probability, SPILL_PROBABILITY),
      status: "Not recommended",
      verdict: "Poor",
      drivers: withSpillFirst(beach.drivers, driver, (d) => d.factor === SPILL_FACTOR),
      factors: withSpillFirst(beach.factors, SPILL_FACTOR, (f) => f === SPILL_FACTOR),
      forecast: beach.forecast.map((day) => (day.date >= beach.predictionDate ? raiseDay(day, driver) : day)),
    };
  });
}
