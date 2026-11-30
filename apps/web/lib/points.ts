// One point shape for the map and the list, so a pin and its card always share the same id.
import type { Office, Operator, PinType, Point, RecyclingOption, Site } from "./types";

/** Where the point comes from. Drives the label, icon and whether directions are "demo". */
export type PointSource = "demo" | "registry" | "operator" | "office";
export type PinKind = PinType | "office";

export interface MapPoint {
  id: string;
  source: PointSource;
  pinKind: PinKind;
  isDemo: boolean;
  name: string;
  district?: string;
  lat: number;
  lng: number;
  sourceUrl?: string;
  sourceLabel?: string;
  policyUrl?: string;
  project?: string;
  materials?: string[];
  matchedMaterials?: string[];
  telephones?: string[];
  address?: string;
  hours?: string;
  note?: string;
  itemIds?: string[];
  distanceKm?: number;
}

/** Optional fields the BE adds to a drop-off Point beyond the contract; read them only when present. */
interface PointExtras {
  source_url?: string | null;
  district_th?: string | null;
  project?: string | null;
  materials_th?: string[] | null;
  matched_materials_th?: string[] | null;
}

export function fromDropoff(point: Point, district?: string): MapPoint {
  const extra = point as Point & PointExtras;
  return {
    id: point.point_id,
    source: point.is_demo ? "demo" : "registry",
    pinKind: point.pin_type,
    isDemo: point.is_demo,
    name: point.name_th,
    district: extra.district_th ?? district,
    lat: point.lat,
    lng: point.lng,
    sourceUrl: !point.is_demo && extra.source_url ? extra.source_url : undefined,
    sourceLabel: !point.is_demo && extra.source_url ? "ทะเบียน Greener Bangkok" : undefined,
    project: extra.project ?? undefined,
    materials: extra.materials_th?.length ? extra.materials_th : undefined,
    matchedMaterials: extra.matched_materials_th?.length ? extra.matched_materials_th : undefined,
  };
}

const unionList = (a?: string[], b?: string[]) => (a || b ? [...new Set([...(a ?? []), ...(b ?? [])])] : undefined);

/**
 * One card per point id. The same registry site can arrive from /v1/dropoffs, /v1/material-sites and
 * plan.recycling_options; the first entry keeps its identity and later ones only fill what it lacks.
 */
export function mergePoints(points: MapPoint[]): MapPoint[] {
  const byId = new Map<string, MapPoint>();
  for (const point of points) {
    const previous = byId.get(point.id);
    if (!previous) {
      byId.set(point.id, point);
      continue;
    }
    const merged: MapPoint = { ...previous };
    for (const [key, value] of Object.entries(point) as [keyof MapPoint, MapPoint[keyof MapPoint]][]) {
      const current = merged[key];
      const missing = current === undefined || current === null || (Array.isArray(current) && current.length === 0);
      if (missing && value !== undefined) (merged as unknown as Record<string, unknown>)[key] = value;
    }
    merged.itemIds = unionList(previous.itemIds, point.itemIds);
    merged.matchedMaterials = unionList(previous.matchedMaterials, point.matchedMaterials);
    byId.set(point.id, merged);
  }
  return [...byId.values()];
}

export function fromOperator(operator: Operator, district?: string): MapPoint {
  return {
    id: operator.point_id,
    source: operator.is_demo ? "demo" : "operator",
    pinKind: operator.pin_type,
    isDemo: operator.is_demo,
    name: operator.name_th,
    district,
    lat: operator.lat,
    lng: operator.lng,
    sourceUrl: operator.source_url,
    sourceLabel: "ช่องทางรับของผู้ให้บริการ",
    policyUrl: operator.policy_url,
    address: operator.address_th,
    hours: operator.opening_hours_th,
    note: operator.note_th,
  };
}

export function fromSite(site: Site): MapPoint {
  return {
    id: site.id,
    source: "registry",
    pinKind: "recycling",
    isDemo: false,
    name: site.name_th,
    district: site.district_th,
    lat: site.lat,
    lng: site.lng,
    sourceUrl: site.source_url,
    sourceLabel: "ทะเบียน Greener Bangkok",
    project: site.project,
    materials: site.materials_th,
  };
}

export function fromRecycling(option: RecyclingOption, site: Site | undefined, matched: string[]): MapPoint {
  return {
    id: option.point_id,
    source: "registry",
    pinKind: "recycling",
    isDemo: false,
    name: option.name_th,
    district: site?.district_th,
    lat: option.lat,
    lng: option.lng,
    sourceUrl: option.source_url,
    sourceLabel: "ทะเบียน Greener Bangkok",
    project: option.project,
    materials: site?.materials_th,
    matchedMaterials: matched,
    itemIds: option.item_ids,
  };
}

/** "0 2437 5279, 0 2437 2309" -> one entry per number so long lists wrap cleanly. */
export function splitPhones(raw: string): string[] {
  return raw
    .split(/[,/]|\s{2,}/)
    .map((part) => part.trim())
    .filter(Boolean);
}

export function fromOffice(office: Office): MapPoint {
  return {
    id: office.id,
    source: "office",
    pinKind: "office",
    isDemo: false,
    name: office.name_th,
    district: office.district_th,
    lat: office.lat,
    lng: office.lng,
    sourceUrl: office.source_url,
    sourceLabel: "แผนที่กรุงเทพมหานคร",
    telephones: splitPhones(office.telephone),
  };
}

/** Digits only, keeping a leading +, for tel: links. "02-397 3705-6" -> "023973705". */
export function telHref(phone: string): string {
  const main = phone.split(/-(?=\d{1,2}$)/)[0];
  return `tel:${main.replace(/[^\d+]/g, "")}`;
}
