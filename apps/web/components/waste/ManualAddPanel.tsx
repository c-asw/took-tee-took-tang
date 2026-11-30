"use client";

import { ActionButton } from "@/components/ui/ActionButton";
import { Icon } from "@/components/ui/Icon";
import { Select } from "@/components/ui/Select";
import { WASTE_LABELS } from "@/lib/labels";
import type { ManualDraft } from "@/lib/session";
import { WASTE_CODES, type WasteCode, type WasteType } from "@/lib/types";

interface ManualAddPanelProps {
  draft: ManualDraft;
  wasteTypes: WasteType[];
  saving: boolean;
  error: string | null;
  tooSmall: boolean;
  onTypeChange: (code: WasteCode | "") => void;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Controls for adding an item the model missed: two taps on the photo, a type, then confirm or cancel. */
export function ManualAddPanel({
  draft,
  wasteTypes,
  saving,
  error,
  tooSmall,
  onTypeChange,
  onConfirm,
  onCancel,
}: ManualAddPanelProps) {
  let instruction = "แตะมุมหนึ่งของชิ้นที่ตกหล่นบนภาพ แตะทับกรอบเดิมได้";
  if (draft.corner && !draft.bbox) instruction = "แตะมุมตรงข้ามเพื่อปิดกรอบ";
  if (draft.bbox) instruction = "ได้กรอบแล้ว ถ้าไม่ตรงให้แตะภาพอีกครั้งเพื่อเริ่มกรอบใหม่";
  if (tooSmall) instruction = "กรอบเล็กเกินไป แตะมุมตรงข้ามให้ห่างจากมุมแรกมากขึ้น";

  const options = wasteTypes.length
    ? wasteTypes.map((entry) => ({ value: entry.waste_type_code, label: entry.name_th }))
    : WASTE_CODES.map((code) => ({ value: code, label: WASTE_LABELS[code] }));

  return (
    <div className="manual card" role="group" aria-labelledby="manual-title" data-testid="manual-panel">
      <div className="manual__head">
        <h3 id="manual-title" className="manual__title">
          เพิ่มชิ้นที่ตกหล่น
        </h3>
        <p className="manual__step" aria-live="polite">
          <Icon name="crop" />
          <span>{instruction}</span>
        </p>
      </div>
      <Select
        label="ชนิดของชิ้นนี้"
        data-testid="manual-type"
        value={draft.wasteType}
        placeholder="เลือกชนิดจากรายการ"
        options={options}
        disabled={saving}
        onChange={(event) => onTypeChange(event.target.value as WasteCode)}
      />
      {error && (
        <p className="status status--error" role="alert">
          <Icon name="alert" />
          <span>{error} กดยืนยันอีกครั้งเพื่อส่งซ้ำ ระบบใช้รหัสชิ้นเดิมจึงไม่เพิ่มซ้ำ</span>
        </p>
      )}
      <div className="manual__actions">
        <ActionButton
          variant="primary"
          icon={<Icon name="check" />}
          disabled={!draft.bbox || !draft.wasteType}
          loading={saving}
          data-testid="manual-confirm"
          onClick={onConfirm}
        >
          {saving ? "กำลังบันทึก…" : error ? "ส่งอีกครั้ง" : "ยืนยันเพิ่มชิ้นนี้"}
        </ActionButton>
        <ActionButton variant="quiet" icon={<Icon name="close" />} disabled={saving} onClick={onCancel}>
          ยกเลิก
        </ActionButton>
      </div>
    </div>
  );
}
