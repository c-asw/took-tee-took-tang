"use client";

import { useRef, type ChangeEvent, type RefObject } from "react";
import { ActionButton } from "@/components/ui/ActionButton";
import { Icon } from "@/components/ui/Icon";

interface PhotoActionsProps {
  /** Photo taken with the rear camera input. */
  onCapture: (file: File) => void;
  /** Photo picked with the normal file picker. */
  onBrowse: (file: File) => void;
  disabled?: boolean;
  /** Optional refs so other triggers (e.g. the drop zone) open the same inputs. */
  cameraInputRef?: RefObject<HTMLInputElement | null>;
  browseInputRef?: RefObject<HTMLInputElement | null>;
  className?: string;
}

function takeFile(event: ChangeEvent<HTMLInputElement>, handler: (file: File) => void) {
  const file = event.target.files?.[0];
  // Reset so choosing the same file again still fires change.
  event.target.value = "";
  if (file) handler(file);
}

/**
 * Camera and file-picker buttons. The two hidden inputs are separate: one requests the rear camera
 * (capture="environment"), the other is a plain picker. Their accessible names differ from the visible
 * buttons, so the tappable button is the only control named "ถ่ายรูปขยะ" / "เลือกรูปจากเครื่อง".
 */
export function PhotoActions({
  onCapture,
  onBrowse,
  disabled,
  cameraInputRef,
  browseInputRef,
  className,
}: PhotoActionsProps) {
  const ownCamera = useRef<HTMLInputElement>(null);
  const ownBrowse = useRef<HTMLInputElement>(null);
  const cameraRef = cameraInputRef ?? ownCamera;
  const browseRef = browseInputRef ?? ownBrowse;

  return (
    <div className={["photo-actions", className].filter(Boolean).join(" ")}>
      <ActionButton
        variant="primary"
        icon={<Icon name="camera" />}
        disabled={disabled}
        onClick={() => cameraRef.current?.click()}
      >
        ถ่ายรูปขยะ
      </ActionButton>
      <ActionButton
        variant="secondary"
        icon={<Icon name="image" />}
        disabled={disabled}
        onClick={() => browseRef.current?.click()}
      >
        เลือกรูปจากเครื่อง
      </ActionButton>
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="visually-hidden"
        tabIndex={-1}
        aria-label="ไฟล์ภาพจากกล้องหลัง"
        data-testid="upload-camera"
        onChange={(event) => takeFile(event, onCapture)}
      />
      <input
        ref={browseRef}
        type="file"
        accept="image/*,image/heic,image/heif,.heic,.heif"
        className="visually-hidden"
        tabIndex={-1}
        aria-label="ไฟล์ภาพที่เลือกจากเครื่อง"
        data-testid="upload"
        onChange={(event) => takeFile(event, onBrowse)}
      />
    </div>
  );
}
