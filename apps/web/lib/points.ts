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

export function fromDropoff(point: Point, district?: string): MapPoint {
  return {
    id: point.point_id,
    source: point.is_demo ? "demo" : "registry",
    pinKind: point.pin_type,
    isDemo: point.is_demo,
    name: point.name_th,
    district,
    lat: point.lat,
    lng: point.lng,
  };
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
