import { cropLayout } from "@/lib/bbox";
import type { PhotoState } from "@/lib/session";
import type { BBox } from "@/lib/types";

interface ItemCropProps {
  photo: PhotoState;
  bbox: BBox;
  number: number;
  label: string;
  onClick?: () => void;
  maxWidth?: number;
  maxHeight?: number;
}

/**
 * Shows exactly the bbox region of the EXIF-corrected photo (the browser applies orientation to <img>),
 * in a frame with the region's own aspect ratio. Tapping it jumps back to the matching box on the photo.
 */
export function ItemCrop({ photo, bbox, number, label, onClick, maxWidth = 104, maxHeight = 104 }: ItemCropProps) {
  const layout = cropLayout(bbox, { width: photo.width, height: photo.height }, maxWidth, maxHeight);
  return (
    <button
      type="button"
      className="item-crop"
      data-testid="item-crop"
      data-crop-px={`${layout.sourceWidth}x${layout.sourceHeight}`}
      onClick={onClick}
      aria-label={`ภาพครอปชิ้นที่ ${number} ${label} แตะเพื่อดูกรอบบนภาพ`}
      style={{ width: layout.width, height: layout.height }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={photo.url}
        alt=""
        draggable={false}
        style={{
          width: `${layout.imageWidth}%`,
          height: `${layout.imageHeight}%`,
          left: `${layout.imageLeft}%`,
          top: `${layout.imageTop}%`,
        }}
      />
    </button>
  );
}
