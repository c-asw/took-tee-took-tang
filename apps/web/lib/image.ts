// Client-side checks before upload. The original file is sent untouched; BE applies EXIF transpose.

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const MAX_UPLOAD_PIXELS = 24_000_000;

export interface PhotoMeta {
  /** EXIF-corrected size as the browser renders the photo. */
  width: number;
  height: number;
}

/** Decodes the image the way an <img> renders it (EXIF orientation applied by the browser). */
export function readPhotoMeta(url: string): Promise<PhotoMeta> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = "async";
    image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
    image.onerror = () => reject(new Error("decode"));
    image.src = url;
  });
}

export type PhotoProblem = "type" | "size" | "pixels" | "decode";

export function photoProblemText(problem: PhotoProblem, file?: { size: number }, meta?: PhotoMeta): string {
  switch (problem) {
    case "type":
      return "ไฟล์นี้ไม่ใช่รูปภาพ เลือกไฟล์ JPEG, PNG หรือ WebP";
    case "size":
      return `ไฟล์ใหญ่ ${file ? (file.size / 1024 / 1024).toFixed(1) : "?"} MiB เกินกำหนด 10 MiB ลองถ่ายใหม่หรือย่อรูปก่อน`;
    case "pixels":
      return `รูปมี ${meta ? ((meta.width * meta.height) / 1_000_000).toFixed(1) : "?"} ล้านพิกเซล เกินกำหนด 24 ล้านพิกเซล`;
    case "decode":
      return "เบราว์เซอร์อ่านรูปนี้ไม่ได้ (เช่นไฟล์ HEIC) ลองถ่ายผ่านปุ่มกล้องหรือเลือกไฟล์ JPEG";
  }
}

export function checkFile(file: Blob): PhotoProblem | null {
  if (file.type && !file.type.startsWith("image/")) return "type";
  if (file.size > MAX_UPLOAD_BYTES) return "size";
  return null;
}

export function checkPixels(meta: PhotoMeta): PhotoProblem | null {
  return meta.width * meta.height > MAX_UPLOAD_PIXELS ? "pixels" : null;
}
