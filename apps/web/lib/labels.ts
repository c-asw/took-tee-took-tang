// Thai labels. Waste type names prefer the BE vocabulary (/v1/waste-types); these are fallbacks and short forms.
import type { BinCode, Condition, SceneObjectCode, WasteCode, WasteType } from "./types";

export const WASTE_LABELS: Record<WasteCode, string> = {
  food_waste: "เศษอาหาร",
  fruit_peel: "เปลือกผลไม้",
  plastic_bottle: "ขวดพลาสติก",
  aluminum_can: "กระป๋องอะลูมิเนียม",
  snack_wrapper: "ซองขนม",
  plastic_bag: "ถุงพลาสติก",
  battery_unknown: "ถ่านหรือแบตเตอรี่ที่ยังไม่ทราบชนิด",
  battery_other_unknown: "ถ่านชนิดอื่น / อ่านฉลากไม่ออก",
  battery_alkaline: "ถ่านอัลคาไลน์",
  battery_rechargeable: "ถ่านชาร์จ",
  battery_lithium: "แบตเตอรี่ลิเธียม",
  mobile_phone: "โทรศัพท์มือถือ",
  light_bulb: "หลอดไฟ",
};

/** Short forms for the pin page header and chips. */
export const SHORT_WASTE_LABELS: Record<WasteCode, string> = {
  food_waste: "เศษอาหาร",
  fruit_peel: "เปลือกผลไม้",
  plastic_bottle: "ขวดพลาสติก",
  aluminum_can: "กระป๋อง",
  snack_wrapper: "ซองขนม",
  plastic_bag: "ถุงพลาสติก",
  battery_unknown: "ถ่านไม่ทราบชนิด",
  battery_other_unknown: "ถ่านอ่านฉลากไม่ออก",
  battery_alkaline: "ถ่านอัลคาไลน์",
  battery_rechargeable: "ถ่านชาร์จ",
  battery_lithium: "แบตลิเธียม",
  mobile_phone: "มือถือ",
  light_bulb: "หลอดไฟ",
};

export const CONDITION_LABELS: Record<Condition, string> = {
  normal: "ปกติ",
  swollen: "บวม",
  broken: "แตกหรือชำรุด",
  clean_dry: "สะอาดและแห้ง",
  soiled: "เปื้อน",
};

/** Choices offered when someone changes a condition they already answered. BE still decides validity. */
export const CONDITION_OPTIONS: Partial<Record<WasteCode, Condition[]>> = {
  battery_lithium: ["normal", "swollen", "broken"],
  mobile_phone: ["normal", "swollen", "broken"],
  plastic_bag: ["clean_dry", "soiled"],
  light_bulb: ["normal", "broken"],
};

export interface BinInfo {
  name: string;
  meaning: string;
}

export const BIN_INFO: Record<BinCode, BinInfo> = {
  green: { name: "ถังเขียว", meaning: "ขยะอินทรีย์ เศษอาหาร" },
  yellow: { name: "ถังเหลือง", meaning: "ขยะรีไซเคิล" },
  blue: { name: "ถังน้ำเงิน", meaning: "ขยะทั่วไป" },
  red: { name: "ถังแดง", meaning: "ขยะอันตราย" },
};

export const SCENE_LABELS: Record<SceneObjectCode, string> = {
  plate: "จาน",
  bowl: "ชาม",
  cup: "แก้ว",
  utensil: "ช้อนส้อม",
  table: "โต๊ะ",
  hand: "มือ",
  container: "ภาชนะ",
  other_object: "วัตถุอื่น",
};

export function wasteLabel(code: WasteCode, vocabulary?: WasteType[]): string {
  return vocabulary?.find((entry) => entry.waste_type_code === code)?.name_th ?? WASTE_LABELS[code] ?? code;
}

export function conditionLabel(condition: Condition | null): string {
  return condition ? CONDITION_LABELS[condition] : "ยังไม่ระบุสภาพ";
}

/** Registry material that a recyclable item matches (Greener Bangkok categories). */
export function registryMaterialFor(code: WasteCode): string | null {
  if (code === "plastic_bottle" || code === "plastic_bag" || code === "snack_wrapper") return "พลาสติก";
  if (code === "aluminum_can") return "โลหะ";
  return null;
}
