import Link from "next/link";
import { ActionButton } from "@/components/ui/ActionButton";
import { Icon } from "@/components/ui/Icon";
import { formatKm, type AreaSuggestion } from "@/lib/geo";
import type { Area } from "@/lib/types";
import { COARSE_ACCURACY_M, formatAccuracy, type GeoFix } from "./useGeolocation";

interface LocationSuggestionProps {
  fix: GeoFix;
  suggestion: AreaSuggestion<Area>;
  selectedAreaId: string;
  onUseArea: (areaId: string) => void;
  nearHref: string;
  disabled?: boolean;
}

/** Where the person is (approximate district) and which service area fits, with a one-tap way to use it. */
export function LocationSuggestion({ fix, suggestion, selectedAreaId, onUseArea, nearHref, disabled }: LocationSuggestionProps) {
  const { area, areaKm, inServiceArea, guess } = suggestion;
  const using = selectedAreaId === area.area_id;
  const where = guess.district ? `คุณอยู่แถวเขต${guess.district} (โดยประมาณ)` : "ตำแหน่งของคุณอยู่นอกกรุงเทพฯ";
  const fit = inServiceArea
    ? `${area.district_th}มีกฎจุดรับให้ใช้`
    : `เขตที่มีกฎจุดรับใกล้คุณที่สุดคือ${area.district_th} ห่างประมาณ ${formatKm(areaKm)}`;

  return (
    <div className="geo-suggest" role="status" data-testid="location-note" data-suggested-area={area.area_id}>
      <p className="geo-note">
        <Icon name="locate" size={18} />
        <span>
          {where} · {fit}
          {using ? " · ใช้เขตนี้อยู่" : ""}
          <span className="geo-note__meta">
            {" "}
            · ความแม่นยำ <span className="num">{formatAccuracy(fix.accuracy)}</span>
            {fix.accuracy > COARSE_ACCURACY_M ? " ตำแหน่งอาจคลาดเคลื่อน เลือกเขตเองได้" : ""}
          </span>
        </span>
      </p>
      <div className="geo-suggest__actions">
        {!using && (
          <ActionButton variant="quiet" icon={<Icon name="check" />} onClick={() => onUseArea(area.area_id)} disabled={disabled} data-testid="use-suggested-area">
            ใช้{area.district_th}
          </ActionButton>
        )}
        <Link href={nearHref} className="text-link geo-suggest__link" data-testid="near-link">
          ดูจุดรับรอบตัวคุณ ↗
        </Link>
      </div>
    </div>
  );
}
