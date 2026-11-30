// Photo preparation before upload. Every photo is decoded upright (EXIF orientation applied by the browser),
// scaled to fit inside 1280 x 1280 and re-encoded as PNG. The model reads at most 1280 px on the long side,
// so sending more pixels only costs upload time. The prepared image is also what the page shows, so boxes and
// crops come from exactly the pixels the model saw.

/** Contract limits for what reaches the API. */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const MAX_UPLOAD_PIXELS = 24_000_000;

/** Long-side limit of the uploaded image. */
export const UPLOAD_MAX_SIDE = 1280;
export const UPLOAD_TYPE = "image/png";

/** Largest original we try to decode on a phone; larger files are refused before decoding. */
export const MAX_SOURCE_BYTES = 40 * 1024 * 1024;

/** Size that fits inside max x max with the same aspect ratio. Never upscales. */
export function fitWithin(width: number, height: number, max: number = UPLOAD_MAX_SIDE) {
  const scale = Math.min(1, max / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
    scale,
  };
}

export type PhotoProblem = "type" | "size" | "pixels" | "decode" | "heic";

export class PhotoPrepareError extends Error {
  readonly problem: PhotoProblem;

  constructor(problem: PhotoProblem) {
    super(problem);
    this.name = "PhotoPrepareError";
    this.problem = problem;
  }
}

export function photoProblemText(problem: PhotoProblem, file?: { size: number }): string {
  switch (problem) {
    case "type":
      return "ไฟล์นี้ไม่ใช่รูปภาพ เลือกไฟล์ JPEG, PNG, WebP หรือ HEIC";
    case "size":
      return `ไฟล์ใหญ่ ${file ? (file.size / 1024 / 1024).toFixed(1) : "?"} MiB เกินกว่าที่เครื่องจะย่อได้ (40 MiB) ลองถ่ายใหม่`;
    case "pixels":
      return "รูปที่ย่อแล้วยังเกินขนาดที่ระบบรับ ลองถ่ายใหม่หรือเลือกรูปอื่น";
    case "heic":
      return "เบราว์เซอร์นี้แปลงไฟล์ HEIC ไม่ได้ ลองถ่ายผ่านปุ่มกล้อง หรือเลือกรูปแบบ JPEG";
    case "decode":
      return "เบราว์เซอร์อ่านรูปนี้ไม่ได้ ลองถ่ายผ่านปุ่มกล้องหรือเลือกไฟล์ JPEG";
  }
}

export interface PreparedPhoto {
  blob: Blob;
  /** Size of the image that is uploaded and shown. */
  width: number;
  height: number;
  /** Upright size of the original. */
  sourceWidth: number;
  sourceHeight: number;
  sourceBytes: number;
  sourceType: string;
  /** Time spent decoding, scaling and encoding, in ms. */
  ms: number;
}

function megabytes(bytes: number) {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** One-line Thai summary of what will be sent, for the person and for demo checks. */
export function describePrepared(photo: PreparedPhoto): string {
  const format = photo.blob.type === "image/png" ? "PNG" : "JPEG";
  const size =
    photo.width === photo.sourceWidth && photo.height === photo.sourceHeight
      ? `ขนาด ${photo.width} × ${photo.height} พิกเซล ไม่ต้องย่อ`
      : `ย่อจาก ${photo.sourceWidth} × ${photo.sourceHeight} เป็น ${photo.width} × ${photo.height} พิกเซล`;
  return `${size} · ส่งเป็น ${format} ${megabytes(photo.blob.size)} (ต้นฉบับ ${megabytes(photo.sourceBytes)}) · เตรียมใน ${(photo.ms / 1000).toFixed(1)} วินาที`;
}

export function isHeic(file: { type: string; name?: string }, name: string = file.name ?? ""): boolean {
  return /image\/hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(name);
}

/** Decodes like an <img>: modern browsers apply EXIF orientation to naturalWidth/Height and to drawImage. */
async function decode(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.decoding = "async";
    image.src = url;
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight) throw new Error("empty");
    return image;
  } finally {
    // A decoded image stays drawable after its object URL is revoked.
    URL.revokeObjectURL(url);
  }
}

function context2d(canvas: HTMLCanvasElement) {
  const context = canvas.getContext("2d");
  if (!context) throw new PhotoPrepareError("decode");
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  return context;
}

/**
 * Scales in halving steps first: one large drawImage reduction aliases fine textures (plastic film, labels),
 * and halving also keeps every canvas small enough for iOS's canvas area limit.
 */
function drawScaled(image: HTMLImageElement, width: number, height: number): HTMLCanvasElement {
  let source: HTMLImageElement | HTMLCanvasElement = image;
  let sourceWidth = image.naturalWidth;
  let sourceHeight = image.naturalHeight;
  while (sourceWidth / 2 >= width && sourceHeight / 2 >= height) {
    const step = document.createElement("canvas");
    step.width = Math.round(sourceWidth / 2);
    step.height = Math.round(sourceHeight / 2);
    context2d(step).drawImage(source, 0, 0, step.width, step.height);
    if (source instanceof HTMLCanvasElement) source.width = source.height = 0;
    source = step;
    sourceWidth = step.width;
    sourceHeight = step.height;
  }
  const out = document.createElement("canvas");
  out.width = width;
  out.height = height;
  context2d(out).drawImage(source, 0, 0, width, height);
  if (source instanceof HTMLCanvasElement) source.width = source.height = 0;
  return out;
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new PhotoPrepareError("decode"))), type, quality),
  );
}

/**
 * Converts HEIC/HEIF when the browser cannot decode it natively (Safari can; Chrome and Firefox cannot).
 * The decoder (~2.7 MB, WebAssembly) is downloaded only in that case.
 */
async function heicToPng(file: Blob): Promise<Blob> {
  try {
    const { default: heic2any } = await import("heic2any");
    const converted = await heic2any({ blob: file, toType: "image/png" });
    return Array.isArray(converted) ? converted[0] : converted;
  } catch {
    throw new PhotoPrepareError("heic");
  }
}

/** Upright, fitted inside 1280 x 1280, re-encoded as PNG. Throws PhotoPrepareError with a reason. */
export async function prepareUpload(file: Blob, name = ""): Promise<PreparedPhoto> {
  const started = performance.now();
  const heic = isHeic(file, name || (file as Blob & { name?: string }).name || "");
  if (file.type && !file.type.startsWith("image/") && !heic) throw new PhotoPrepareError("type");
  if (file.size > MAX_SOURCE_BYTES) throw new PhotoPrepareError("size");

  let image: HTMLImageElement;
  try {
    image = await decode(file);
  } catch {
    if (!heic) throw new PhotoPrepareError("decode");
    image = await decode(await heicToPng(file)).catch(() => {
      throw new PhotoPrepareError("heic");
    });
  }

  const { width, height } = fitWithin(image.naturalWidth, image.naturalHeight);
  if (width * height > MAX_UPLOAD_PIXELS) throw new PhotoPrepareError("pixels");
  const canvas = drawScaled(image, width, height);
  let blob = await toBlob(canvas, UPLOAD_TYPE);
  // PNG of a busy photo stays far below the cap at 1280 px; JPEG is only a guard for the contract limit.
  if (blob.size > MAX_UPLOAD_BYTES) blob = await toBlob(canvas, "image/jpeg", 0.92);
  canvas.width = canvas.height = 0;

  return {
    blob,
    width,
    height,
    sourceWidth: image.naturalWidth,
    sourceHeight: image.naturalHeight,
    sourceBytes: file.size,
    sourceType: file.type || (heic ? "image/heic" : "unknown"),
    ms: Math.round(performance.now() - started),
  };
}
