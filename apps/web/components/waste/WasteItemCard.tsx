"use client";

import { ActionLink } from "@/components/ui/ActionButton";
import { Chip, ChipButton } from "@/components/ui/Chip";
import { Icon } from "@/components/ui/Icon";
import { Select } from "@/components/ui/Select";
import { BinBadge } from "./BinBadge";
import { ItemCrop } from "./ItemCrop";
import { BIN_INFO, CONDITION_LABELS, CONDITION_OPTIONS, conditionLabel, WASTE_LABELS, wasteLabel } from "@/lib/labels";
import { splitPhones, telHref } from "@/lib/points";
import type { PhotoState } from "@/lib/session";
import { WASTE_CODES, type Condition, type Item, type Office, type Question, type WasteCode, type WasteType } from "@/lib/types";

export interface WasteItemCardProps {
  item: Item;
  number: number;
  photo: PhotoState | null;
  selected: boolean;
  onSelect: (itemId: string) => void;
  onCropClick: (itemId: string) => void;
  wasteTypes: WasteType[];
  /** First type the model proposed, shown when the person changed it. */
  originalType?: WasteCode;
  busy?: boolean;
  error?: string | null;
  onSetType: (itemId: string, code: WasteCode) => void;
  onSetCondition: (itemId: string, condition: Condition) => void;
  onAnswer: (itemId: string, question: Question, value: string) => void;
  /** Link to this item's drop-off page; null hides the button. */
  findHref: string | null;
  /** True when the item already has a bin but plan.recycling_options lists it too. */
  recyclingOnly?: boolean;
  onFindDropoff?: (itemId: string) => void;
  office?: Office | null;
  districtName?: string;
}

function typeOptions(wasteTypes: WasteType[]) {
  if (wasteTypes.length) return wasteTypes.map((entry) => ({ value: entry.waste_type_code, label: entry.name_th }));
  return WASTE_CODES.map((code) => ({ value: code, label: WASTE_LABELS[code] }));
}

export function WasteItemCard({
  item,
  number,
  photo,
  selected,
  onSelect,
  onCropClick,
  wasteTypes,
  originalType,
  busy,
  error,
  onSetType,
  onSetCondition,
  onAnswer,
  findHref,
  recyclingOnly,
  onFindDropoff,
  office,
  districtName,
}: WasteItemCardProps) {
  const label = wasteLabel(item.waste_type_code, wasteTypes);
  const guidance = item.guidance;
  const question = guidance.question ?? item.question;
  const conditionChoices = CONDITION_OPTIONS[item.waste_type_code];
  const changedFromAi = item.origin === "model" && originalType && originalType !== item.waste_type_code;
  const headingId = `item-${item.item_id}-title`;

  return (
    <article
      className={`item-card${selected ? " is-selected" : ""}${item.origin === "user" ? " item-card--user" : ""}`}
      data-testid="item-card"
      data-item-id={item.item_id}
      aria-labelledby={headingId}
      aria-busy={busy || undefined}
    >
      <div className="item-card__top">
        {photo ? (
          <ItemCrop
            photo={photo}
            bbox={item.bbox}
            number={number}
            label={label}
            onClick={() => onCropClick(item.item_id)}
          />
        ) : (
          <span className="item-card__nocrop" aria-hidden="true">
            <Icon name="crop" size={22} />
          </span>
        )}
        <div className="item-card__id">
          <button
            type="button"
            className="item-card__select"
            aria-pressed={selected}
            onClick={() => onSelect(item.item_id)}
          >
            <span className="item-num" aria-hidden="true">
              {number}
            </span>
            <span id={headingId} className="item-card__title">
              <span className="visually-hidden">ชิ้นที่ {number} </span>
              {label}
            </span>
          </button>
          <div className="item-card__chips">
            {item.origin === "user" && (
              <Chip tone="terra" icon={<Icon name="plus" />}>
                ผู้ใช้เพิ่ม
              </Chip>
            )}
            {item.condition && <Chip>สภาพ: {conditionLabel(item.condition)}</Chip>}
          </div>
          {changedFromAi && <p className="item-card__was">AI เสนอครั้งแรก: {wasteLabel(originalType, wasteTypes)}</p>}
        </div>
      </div>

      <div className="item-card__guide">
        {guidance.kind === "bin" && guidance.bin_code && (
          <div className="guide guide--bin">
            <BinBadge binCode={guidance.bin_code} label={`ทิ้งลง${BIN_INFO[guidance.bin_code].name}`} />
          </div>
        )}

        {guidance.kind === "needs_answer" && question && (
          <fieldset className="guide guide--question" disabled={busy}>
            <legend className="guide__question">
              <Icon name="info" />
              <span>{question.text_th}</span>
            </legend>
            <div className="choices">
              {question.choices.map((choice) => (
                <ChipButton key={choice.value} onClick={() => onAnswer(item.item_id, question, choice.value)}>
                  {choice.label_th}
                </ChipButton>
              ))}
            </div>
            <p className="guide__hint">ตอบก่อน ระบบจึงจะบอกได้ว่าชิ้นนี้ลงถังไหนหรือต้องไปจุดรับใด</p>
          </fieldset>
        )}

        {guidance.kind === "needs_answer" && !question && (
          <p className="guide guide--note">ชิ้นนี้ต้องยืนยันข้อมูลเพิ่ม ลองแก้ชนิดด้านล่างให้ตรงกับของจริง</p>
        )}

        {guidance.kind === "dropoff" && (
          <div className="guide guide--dropoff">
            <p className="guide__text">
              <Icon name="hazard" />
              <span>ต้องนำไปส่งจุดรับเฉพาะ ห้ามทิ้งรวมกับขยะทั่วไป</span>
            </p>
          </div>
        )}

        {guidance.kind === "no_guidance" && (
          <div className="guide guide--none">
            <p className="guide__text">
              <Icon name="alert" />
              <span>ยังบอกถังหรือจุดรับไม่ได้ เพราะยังไม่รู้ชนิดของถ่านก้อนนี้</span>
            </p>
            <ul className="guide__list">
              <li>ถ่ายฉลากบนตัวถ่านให้ชัดแล้วส่งรูปใหม่ หรือแก้ชนิดด้านล่างเมื่ออ่านฉลากได้</li>
              <li>
                สอบถามวิธีทิ้งกับ{office ? office.name_th : `สำนักงานเขต${districtName ? districtName.replace(/^เขต/, "") : ""}`}
                {office && (
                  <span className="phones">
                    {splitPhones(office.telephone).map((phone) => (
                      <a key={phone} href={telHref(phone)} className="phone">
                        <Icon name="phone" size={16} />
                        <span className="num">{phone}</span>
                      </a>
                    ))}
                  </span>
                )}
                {office && (
                  <a href={office.source_url} target="_blank" rel="noopener noreferrer" className="guide__source">
                    แหล่งข้อมูลสำนักงานเขต
                  </a>
                )}
              </li>
            </ul>
          </div>
        )}

        {findHref && guidance.kind !== "no_guidance" && (
          <ActionLink
            href={findHref}
            variant="primary"
            block
            className="item-card__find"
            data-testid="find-dropoff"
            icon={<Icon name="pin" />}
            onClick={() => onFindDropoff?.(item.item_id)}
          >
            {recyclingOnly ? "ดูจุดรับรีไซเคิลตามทะเบียน" : "ค้นหาจุดรับของชิ้นนี้"}
          </ActionLink>
        )}
      </div>

      <details className="item-card__edit" open={item.waste_type_code === "battery_other_unknown" || undefined}>
        <summary>แก้ชนิดหรือสภาพ</summary>
        <div className="item-card__edit-body">
          <Select
            label="ชนิดของชิ้นนี้"
            data-testid="edit-type"
            value={item.waste_type_code}
            options={typeOptions(wasteTypes)}
            disabled={busy}
            onChange={(event) => onSetType(item.item_id, event.target.value as WasteCode)}
          />
          {conditionChoices && item.condition && (
            <Select
              label="สภาพตอนนี้"
              data-testid="edit-condition"
              value={item.condition}
              options={conditionChoices.map((value) => ({ value, label: CONDITION_LABELS[value] }))}
              disabled={busy}
              onChange={(event) => onSetCondition(item.item_id, event.target.value as Condition)}
            />
          )}
        </div>
      </details>

      {(busy || error) && (
        <p className={`status item-card__status${error ? " status--error" : " status--info"}`} role="status">
          <Icon name={error ? "alert" : "refresh"} />
          <span>{error ?? "กำลังบันทึกและคำนวณคำแนะนำใหม่…"}</span>
        </p>
      )}
    </article>
  );
}
