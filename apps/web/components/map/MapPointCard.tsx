"use client";

import { forwardRef } from "react";
import { ActionLink } from "@/components/ui/ActionButton";
import { Chip } from "@/components/ui/Chip";
import { Icon } from "@/components/ui/Icon";
import { directionsUrl, formatKm } from "@/lib/geo";
import { telHref, type MapPoint } from "@/lib/points";
import { PinGlyph } from "./PinGlyph";
import { PIN_KIND_LABEL, SOURCE_LABEL } from "./pins";

interface MapPointCardProps {
  point: MapPoint;
  selected: boolean;
  onSelect: (id: string) => void;
  /** e.g. "ชิ้นที่ 2, 5" when the point serves items from an analysis. */
  itemsText?: string;
  /** Directions are withheld for contact-only rows (district offices on an item page). */
  allowDirections?: boolean;
}

/**
 * One drop-off point. Real and demo points look different (dashed acid "จุดสาธิต" chip, same as the pin).
 * The selected card shows its source and a Google Maps link built from this point's own coordinates.
 */
export const MapPointCard = forwardRef<HTMLElement, MapPointCardProps>(function MapPointCard(
  { point, selected, onSelect, itemsText, allowDirections = true },
  ref,
) {
  const sourceTone = point.isDemo ? "demo" : point.source === "office" ? "plain" : "cobalt";
  const matched = new Set(point.matchedMaterials ?? []);
  const nameId = `point-${point.id}-name`;

  return (
    <article
      ref={ref}
      className={`point-card point-card--${point.source}${selected ? " is-selected" : ""}`}
      data-testid="dropoff-card"
      data-point-id={point.id}
      data-demo={point.isDemo ? "true" : "false"}
      aria-labelledby={nameId}
    >
      <button type="button" className="point-card__select" aria-pressed={selected} onClick={() => onSelect(point.id)}>
        <PinGlyph kind={point.pinKind} demo={point.isDemo} size={36} />
        <span className="point-card__name" id={nameId}>
          {point.name}
        </span>
      </button>

      <div className="point-card__chips">
        <Chip tone={sourceTone}>{SOURCE_LABEL[point.source]}</Chip>
        <Chip>{PIN_KIND_LABEL[point.pinKind]}</Chip>
        {typeof point.distanceKm === "number" && (
          <Chip icon={<Icon name="locate" />}>
            <span className="num">ห่าง {formatKm(point.distanceKm)}</span>
          </Chip>
        )}
      </div>

      <dl className="point-card__facts">
        {point.district && (
          <div>
            <dt>เขต</dt>
            <dd>{point.district.replace(/^เขต/, "")}</dd>
          </div>
        )}
        {itemsText && (
          <div>
            <dt>สำหรับ</dt>
            <dd>{itemsText}</dd>
          </div>
        )}
        {point.project && (
          <div>
            <dt>โครงการ</dt>
            <dd>{point.project}</dd>
          </div>
        )}
        {point.materials && point.materials.length > 0 && (
          <div>
            <dt>{matched.size ? "หมวดที่ตรงเงื่อนไข" : "วัสดุที่รับ"}</dt>
            <dd className="point-card__materials">
              {point.materials.map((material) => (
                <span key={material} className={matched.has(material) ? "material is-match" : "material"}>
                  {matched.has(material) && <Icon name="check" size={14} strokeWidth={2.6} />}
                  {material}
                </span>
              ))}
            </dd>
          </div>
        )}
        {point.address && (
          <div>
            <dt>ที่อยู่</dt>
            <dd>{point.address}</dd>
          </div>
        )}
        {point.hours && (
          <div>
            <dt>เวลา</dt>
            <dd>{point.hours}</dd>
          </div>
        )}
        {point.telephones && point.telephones.length > 0 && (
          <div>
            <dt>โทร</dt>
            <dd className="phones">
              {point.telephones.map((phone) => (
                <a key={phone} className="phone" href={telHref(phone)}>
                  <Icon name="phone" size={16} />
                  <span className="num">{phone}</span>
                </a>
              ))}
            </dd>
          </div>
        )}
      </dl>

      {point.note && <p className="point-card__note">{point.note}</p>}
      {point.isDemo && (
        <p className="point-card__note point-card__note--demo">
          จุดสาธิตสำหรับการเดโม ข้อมูลและเงื่อนไขเป็นตัวอย่าง ไม่ใช่จุดรับจริง
        </p>
      )}
      {point.source === "office" && (
        <p className="point-card__note">ช่องทางติดต่อสอบถาม ไม่ได้ยืนยันว่ารับขยะแต่ละชนิด โทรถามก่อนนำไปส่ง</p>
      )}

      {point.sourceUrl && (
        <a className="point-card__source" data-testid="source-link" href={point.sourceUrl} target="_blank" rel="noopener noreferrer">
          <Icon name="link" size={16} />
          แหล่งข้อมูล: {point.sourceLabel ?? "ทะเบียน"}
        </a>
      )}
      {point.policyUrl && (
        <a className="point-card__source" href={point.policyUrl} target="_blank" rel="noopener noreferrer">
          <Icon name="link" size={16} />
          เงื่อนไขการรับของผู้ให้บริการ
        </a>
      )}

      {selected && allowDirections && (
        <div className="point-card__actions">
          {point.isDemo ? (
            <ActionLink
              external
              href={directionsUrl(point.lat, point.lng)}
              variant="secondary"
              block
              data-testid="demo-directions"
              data-lat={point.lat}
              data-lng={point.lng}
              icon={<Icon name="route" />}
            >
              ดูเส้นทางสาธิต
            </ActionLink>
          ) : (
            <ActionLink
              external
              href={directionsUrl(point.lat, point.lng)}
              variant="primary"
              block
              data-testid="directions"
              data-lat={point.lat}
              data-lng={point.lng}
              icon={<Icon name="route" />}
            >
              ดูเส้นทางใน Google Maps
            </ActionLink>
          )}
        </div>
      )}
    </article>
  );
});
