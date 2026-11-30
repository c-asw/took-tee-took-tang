"use client";

import Link from "next/link";
import { PinGlyph } from "@/components/map/PinGlyph";
import { Icon } from "@/components/ui/Icon";
import { BinBadge } from "./BinBadge";
import { conditionLabel } from "@/lib/labels";
import type { Item, Plan } from "@/lib/types";

interface PlanSummaryProps {
  plan: Plan;
  numbers: Map<string, number>;
  labels: Map<string, string>;
  itemsById: Map<string, Item>;
  districtName: string;
  mapHrefFor: (itemId: string, pointId?: string) => string;
  onSelectItem: (itemId: string) => void;
}

function itemNumbers(ids: string[], numbers: Map<string, number>) {
  const list = ids
    .map((id) => numbers.get(id))
    .filter((value): value is number => typeof value === "number")
    .sort((a, b) => a - b);
  return list.length ? `ชิ้นที่ ${list.join(", ")}` : "";
}

/** Deterministic plan from BE, grouped by destination: bins, stops, registry options, then open items. */
export function PlanSummary({ plan, numbers, labels, itemsById, districtName, mapHrefFor, onSelectItem }: PlanSummaryProps) {
  const empty =
    !plan.bins.length &&
    !plan.stops.length &&
    !plan.recycling_options.length &&
    !plan.needs_answer.length &&
    !plan.unmatched.length;

  return (
    <section className="plan card" aria-labelledby="plan-title" data-testid="plan">
      <h3 id="plan-title" className="plan__title">
        แผนทิ้งรวม
      </h3>
      {empty && <p className="plan__empty">ยังไม่มีชิ้นที่ต้องจัดการในแผนนี้</p>}

      {plan.bins.length > 0 && (
        <div className="plan__group">
          <h4 className="plan__label">ทิ้งลงถังได้เลย</h4>
          <ul className="plan__rows">
            {plan.bins.map((bin) => (
              <li key={bin.bin_code} className="plan-row">
                <BinBadge binCode={bin.bin_code} size="sm" />
                <span className="plan-row__items">{itemNumbers(bin.item_ids, numbers)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {plan.stops.length > 0 && (
        <div className="plan__group">
          <h4 className="plan__label">นำไปส่งจุดรับ</h4>
          <ul className="plan__rows">
            {plan.stops.map((stop) => (
              <li key={stop.point_id} className="plan-row">
                <PinGlyph kind="hazardous" size={30} />
                <div className="plan-row__body">
                  <p className="plan-row__name">{stop.name_th}</p>
                  <p className="plan-row__items">{itemNumbers(stop.item_ids, numbers)}</p>
                </div>
                <Link className="text-link plan-row__link" href={mapHrefFor(stop.item_ids[0], stop.point_id)}>
                  ดูจุด
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {plan.recycling_options.length > 0 && (
        <div className="plan__group">
          <h4 className="plan__label">จุดรีไซเคิลตามทะเบียน Greener Bangkok ใน{districtName}</h4>
          <ul className="plan__rows">
            {plan.recycling_options.map((option) => (
              <li key={option.point_id} className="plan-row">
                <PinGlyph kind="recycling" size={30} />
                <div className="plan-row__body">
                  <p className="plan-row__name">{option.name_th}</p>
                  <p className="plan-row__items">
                    {option.project} · {itemNumbers(option.item_ids, numbers)}
                  </p>
                </div>
                <Link className="text-link plan-row__link" href={mapHrefFor(option.item_ids[0], option.point_id)}>
                  ดูจุด
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {plan.needs_answer.length > 0 && (
        <div className="plan__group">
          <h4 className="plan__label">รอคำตอบก่อน</h4>
          <ul className="plan__rows">
            {plan.needs_answer.map((id) => (
              <li key={id} className="plan-row">
                <Icon name="info" />
                <button type="button" className="plan-row__button" onClick={() => onSelectItem(id)}>
                  ชิ้นที่ {numbers.get(id) ?? "?"} {labels.get(id) ?? ""} · ตอบคำถามในการ์ด
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {plan.unmatched.length > 0 && (
        <div className="plan__group">
          <h4 className="plan__label">ยังไม่มีจุดรับที่ตรงเงื่อนไขใน{districtName}</h4>
          <ul className="plan__rows">
            {plan.unmatched.map((id) => {
              const item = itemsById.get(id);
              return (
                <li key={id} className="plan-row">
                  <Icon name="alert" />
                  <button type="button" className="plan-row__button" onClick={() => onSelectItem(id)}>
                    ชิ้นที่ {numbers.get(id) ?? "?"} {labels.get(id) ?? ""} · สภาพ{" "}
                    {item ? conditionLabel(item.condition) : "-"} · แตะเพื่อแก้ข้อมูล
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
