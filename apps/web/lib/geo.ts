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

/** Search key for Thai names: case-folded, no spaces or zero-width characters. */
export function searchKey(text: string): string {
  return text.toLocaleLowerCase("th").replace(/[\s\u200b-\u200d]+/g, "");
}

/** Google Maps directions to the exact coordinates of the listed point. */
export function directionsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
}
