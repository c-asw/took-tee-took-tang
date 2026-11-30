// Normalized bbox helpers. Pure and import-free so tests can load them with Node directly.

export type Box = [number, number, number, number];

/** Smallest side, as a fraction of the image, accepted for a hand-drawn box. */
export const MIN_BOX_SIDE = 0.01;

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

export function isValidBox(box: unknown): box is Box {
  if (!Array.isArray(box) || box.length !== 4) return false;
  if (!box.every((value) => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1)) {
    return false;
  }
  return box[2] > box[0] && box[3] > box[1];
}

/** Two taps at opposite corners -> [left, top, right, bottom], clamped to the image. */
export function boxFromCorners(a: { x: number; y: number }, b: { x: number; y: number }): Box {
  const x1 = clamp01(Math.min(a.x, b.x));
  const y1 = clamp01(Math.min(a.y, b.y));
  const x2 = clamp01(Math.max(a.x, b.x));
  const y2 = clamp01(Math.max(a.y, b.y));
  return [round4(x1), round4(y1), round4(x2), round4(y2)];
}

export function boxLargeEnough(box: Box, min = MIN_BOX_SIDE): boolean {
  return box[2] - box[0] >= min && box[3] - box[1] >= min;
}

function round4(value: number) {
  return Math.round(value * 10000) / 10000;
}

/** Point inside an element, normalized to 0..1. */
export function normalizedPoint(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
) {
  return {
    x: clamp01((clientX - rect.left) / rect.width),
    y: clamp01((clientY - rect.top) / rect.height),
  };
}

export interface CropLayout {
  /** Display size of the crop frame in CSS px, keeping the region's real aspect ratio. */
  width: number;
  height: number;
  /** The full image placed inside the frame, as percentages of the frame. */
  imageWidth: number;
  imageHeight: number;
  imageLeft: number;
  imageTop: number;
  /** Region size in source pixels (after EXIF orientation). */
  sourceWidth: number;
  sourceHeight: number;
}

/**
 * Layout for showing exactly the bbox region of an image inside a frame of max size maxW x maxH.
 * natural = EXIF-corrected pixel size of the photo.
 */
export function cropLayout(box: Box, natural: { width: number; height: number }, maxW: number, maxH: number): CropLayout {
  const [x1, y1, x2, y2] = box;
  const bw = Math.max(x2 - x1, 1e-6);
  const bh = Math.max(y2 - y1, 1e-6);
  const sourceWidth = bw * natural.width;
  const sourceHeight = bh * natural.height;
  const ratio = sourceWidth / sourceHeight;
  let width = maxW;
  let height = maxW / ratio;
  if (height > maxH) {
    height = maxH;
    width = maxH * ratio;
  }
  return {
    width: Math.max(1, Math.round(width)),
    height: Math.max(1, Math.round(height)),
    imageWidth: 100 / bw,
    imageHeight: 100 / bh,
    imageLeft: (-x1 / bw) * 100,
    imageTop: (-y1 / bh) * 100,
    sourceWidth: Math.round(sourceWidth),
    sourceHeight: Math.round(sourceHeight),
  };
}
