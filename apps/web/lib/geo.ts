// Straight-line distance and district-name helpers. Pure and import-free for Node tests.

export interface LatLng {
  lat: number;
  lng: number;
}

const EARTH_KM = 6371.0088;

export function haversineKm(a: LatLng, b: LatLng): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** "0.8 กม." under 10 km, whole kilometres above. */
export function formatKm(km: number): string {
  if (km < 10) return `${km.toFixed(1)} กม.`;
  return `${Math.round(km)} กม.`;
}

/** "เขตบางนา" and "บางนา" name the same district. */
export function normalizeDistrict(name: string): string {
  return name.trim().replace(/^เขต\s*/, "").replace(/\s+/g, "");
}

export function sameDistrict(a: string, b: string): boolean {
  return normalizeDistrict(a) === normalizeDistrict(b);
}

export function nearestByCentroid<T extends { centroid: LatLng }>(items: T[], from: LatLng): T | null {
  let best: T | null = null;
  let bestKm = Infinity;
  for (const item of items) {
    const km = haversineKm(from, item.centroid);
    if (km < bestKm) {
      best = item;
      bestKm = km;
    }
  }
  return best;
}

/**
 * Points closest to `from`, nearest first, each with distanceKm.
 * Keeps everything within radiusKm (up to max), and at least `min` points even when they are farther.
 */
export function nearestPoints<T extends LatLng>(
  points: T[],
  from: LatLng,
  { radiusKm = 5, min = 3, max = 12 }: { radiusKm?: number; min?: number; max?: number } = {},
): (T & { distanceKm: number })[] {
  const sorted = points
    .map((point) => ({ ...point, distanceKm: haversineKm(from, point) }))
    .sort((a, b) => a.distanceKm - b.distanceKm);
  const inside = sorted.filter((point) => point.distanceKm <= radiusKm);
  const count = Math.min(max, Math.max(min, inside.length));
  return sorted.slice(0, count);
}

/** Beyond this distance from every district office, the person is treated as outside Bangkok. */
export const OUTSIDE_BANGKOK_KM = 12;

export interface DistrictGuess {
  /** e.g. "คลองเตย"; null when every office is far away (likely outside Bangkok). */
  district: string | null;
  officeKm: number;
}

/**
 * The repository has no district polygons, so the district is estimated from the nearest of the
 * 50 BMA district offices. Always present it as approximate.
 */
export function estimateDistrict(offices: { district_th: string; lat: number; lng: number }[], from: LatLng): DistrictGuess {
  let best: { district_th: string; km: number } | null = null;
  for (const office of offices) {
    const km = haversineKm(from, office);
    if (!best || km < best.km) best = { district_th: office.district_th, km };
  }
  if (!best) return { district: null, officeKm: Infinity };
  return {
    district: best.km <= OUTSIDE_BANGKOK_KM ? normalizeDistrict(best.district_th) : null,
    officeKm: best.km,
  };
}

export interface AreaSuggestion<A> {
  area: A;
  areaKm: number;
  /** True when the estimated district is itself one of the service areas. */
  inServiceArea: boolean;
  guess: DistrictGuess;
}

/** Service area to pre-select for someone standing at `from`: their own district if covered, else the nearest. */
export function suggestArea<A extends { district_th: string; centroid: LatLng }>(
  areas: A[],
  offices: { district_th: string; lat: number; lng: number }[],
  from: LatLng,
): AreaSuggestion<A> | null {
  if (!areas.length) return null;
  const guess = estimateDistrict(offices, from);
  const own = guess.district ? areas.find((area) => sameDistrict(area.district_th, guess.district as string)) : undefined;
  const area = own ?? nearestByCentroid(areas, from);
  if (!area) return null;
  return { area, areaKm: haversineKm(from, area.centroid), inServiceArea: Boolean(own), guess };
}

/** Search key for Thai names: case-folded, no spaces or zero-width characters. */
export function searchKey(text: string): string {
  return text.toLocaleLowerCase("th").replace(/[\s\u200b-\u200d]+/g, "");
}

/** Google Maps directions to the exact coordinates of the listed point. */
export function directionsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
}
