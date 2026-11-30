// Types mirror contracts/openapi.yaml (ถูกที่ถูกทาง API 1.1.0). Field names and enums are verbatim.

export const WASTE_CODES = [
  "food_waste",
  "fruit_peel",
  "plastic_bottle",
  "aluminum_can",
  "snack_wrapper",
  "plastic_bag",
  "battery_unknown",
  "battery_other_unknown",
  "battery_alkaline",
  "battery_rechargeable",
  "battery_lithium",
  "mobile_phone",
  "light_bulb",
] as const;
export type WasteCode = (typeof WASTE_CODES)[number];

export const CONDITIONS = ["normal", "swollen", "broken", "clean_dry", "soiled"] as const;
export type Condition = (typeof CONDITIONS)[number];

export type BinCode = "green" | "yellow" | "blue" | "red";
export type PinType = "hazardous" | "recycling" | "mixed_collection";

/** EXIF-corrected normalized [left, top, right, bottom]. */
export type BBox = [number, number, number, number];

export interface Ready {
  ready: boolean;
  search_available: boolean;
  model_available: boolean;
  model: string;
}

export interface Area {
  area_id: string;
  name_th: string;
  district_th: string;
  centroid: { lat: number; lng: number };
}

export interface WasteType {
  waste_type_code: WasteCode;
  name_th: string;
}

export interface Choice {
  value: string;
  label_th: string;
}

export interface Question {
  key: string;
  text_th: string;
  choices: Choice[];
}

export interface Guidance {
  kind: "bin" | "needs_answer" | "dropoff" | "no_guidance";
  bin_code: BinCode | null;
  question: Question | null;
}

export interface Item {
  item_id: string;
  waste_type_code: WasteCode;
  condition: Condition | null;
  bbox: BBox;
  origin: "model" | "user";
  question: Question | null;
  guidance: Guidance;
}

export type SceneObjectCode = "plate" | "bowl" | "cup" | "utensil" | "table" | "hand" | "container" | "other_object";

export interface SceneObject {
  object_code: SceneObjectCode;
  bbox: BBox | null;
}

export type JobStatus = "queued" | "processing" | "completed" | "failed";

export interface JobError {
  message: string;
  retryable: boolean;
  detail: string;
}

export interface Job {
  analysis_id: string;
  status: JobStatus;
  items: Item[];
  area_id: string;
  scene_objects: SceneObject[];
  error?: JobError;
}

export interface AnalysisCreated {
  analysis_id: string;
  status_url: string;
}

export type ItemPatch =
  | { action: "set_type"; waste_type_code: WasteCode }
  | { action: "set_condition"; condition: Condition };

export interface ManualItemInput {
  waste_type_code: WasteCode;
  bbox: BBox;
}

export interface PlanStop {
  point_id: string;
  name_th: string;
  item_ids: string[];
}

export interface PlanBin {
  bin_code: BinCode;
  item_ids: string[];
}

export interface RecyclingOption {
  point_id: string;
  name_th: string;
  item_ids: string[];
  lat: number;
  lng: number;
  project: string;
  source_url: string;
}

export interface Plan {
  stops: PlanStop[];
  bins: PlanBin[];
  needs_answer: string[];
  unmatched: string[];
  recycling_options: RecyclingOption[];
}

export interface Point {
  point_id: string;
  name_th: string;
  area_id: string;
  lat: number;
  lng: number;
  is_demo: boolean;
  pin_type: PinType;
}

export interface Operator extends Point {
  address_th: string;
  source_url: string;
  policy_url: string;
  note_th: string;
  opening_hours_th: string;
}

export interface DropoffsResponse {
  items: Point[];
  phone_battery_options: Operator[];
}

export interface DropoffQuery {
  area_id: string;
  analysis_id?: string;
  item_id?: string;
  waste_type_code?: WasteCode;
  condition?: string;
  name?: string;
  phone_battery_confirmed?: boolean;
}

export interface Office {
  id: string;
  name_th: string;
  district_th: string;
  lat: number;
  lng: number;
  telephone: string;
  source_url: string;
  type: "district_office";
}

export interface Site {
  id: string;
  name_th: string;
  district_th: string;
  lat: number;
  lng: number;
  materials_th: string[];
  project: string;
  source_url: string;
  type: "material_site";
}

export function isWasteCode(value: string): value is WasteCode {
  return (WASTE_CODES as readonly string[]).includes(value);
}

export function isCondition(value: string): value is Condition {
  return (CONDITIONS as readonly string[]).includes(value);
}
