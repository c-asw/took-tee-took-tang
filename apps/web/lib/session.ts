// Keeps the photo, job and selection alive across /map and back.
// Memory snapshot = instant restore on client-side navigation; IndexedDB + URL = restore after a reload.
import type { BBox, WasteCode } from "./types";

export interface PhotoState {
  url: string;
  blob: Blob;
  name: string;
  /** EXIF-corrected pixel size, as the browser renders the photo. */
  width: number;
  height: number;
}

// ---------- In-memory snapshot (survives client-side navigation, not reloads) ----------

let memory: unknown = null;
let homeHref: string | null = null;

export function rememberHome<T>(snapshot: T) {
  memory = snapshot;
}

export function recallHome<T>(): T | null {
  return memory as T | null;
}

/** The home URL the person left from, so /map can step back to it instead of pushing a new entry. */
export function rememberHomeHref(href: string | null) {
  homeHref = href;
}

export function recallHomeHref(): string | null {
  return homeHref;
}

// ---------- IndexedDB photo slot ----------

interface StoredPhoto {
  blob: Blob;
  name: string;
  width: number;
  height: number;
  analysisId: string;
}

const DB_NAME = "ttt-web";
const STORE = "photos";
const KEY = "current";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("no indexedDB"));
      return;
    }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = run(tx.objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

export async function savePhoto(photo: PhotoState, analysisId: string) {
  const record: StoredPhoto = {
    blob: photo.blob,
    name: photo.name,
    width: photo.width,
    height: photo.height,
    analysisId,
  };
  try {
    await withStore("readwrite", (store) => store.put(record, KEY));
  } catch {
    // Private mode or quota: the in-memory snapshot still covers back navigation.
  }
}

/** Photo saved for this analysis, or null when this device no longer has it. */
export async function loadPhoto(analysisId: string): Promise<PhotoState | null> {
  try {
    const record = await withStore<StoredPhoto | undefined>("readonly", (store) => store.get(KEY));
    if (!record || record.analysisId !== analysisId) return null;
    return {
      url: URL.createObjectURL(record.blob),
      blob: record.blob,
      name: record.name,
      width: record.width,
      height: record.height,
    };
  } catch {
    return null;
  }
}

// ---------- Small key/value state ----------

const AREA_KEY = "ttt:area";
const DRAFT_KEY = "ttt:manual-draft";
const ORIGINAL_KEY = "ttt:original-types";

export function rememberArea(areaId: string) {
  try {
    localStorage.setItem(AREA_KEY, areaId);
  } catch {
    /* storage unavailable */
  }
}

export function recallArea(): string | null {
  try {
    return localStorage.getItem(AREA_KEY);
  } catch {
    return null;
  }
}

/** A manual item the person is adding. The UUID lives here until the PUT succeeds or they cancel. */
export interface ManualDraft {
  analysisId: string;
  clientUuid: string;
  corner: { x: number; y: number } | null;
  bbox: BBox | null;
  wasteType: WasteCode | "";
}

export function saveDraft(draft: ManualDraft | null) {
  try {
    if (draft) sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    else sessionStorage.removeItem(DRAFT_KEY);
  } catch {
    /* storage unavailable */
  }
}

export function loadDraft(analysisId: string): ManualDraft | null {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const draft = JSON.parse(raw) as ManualDraft;
    return draft.analysisId === analysisId ? draft : null;
  } catch {
    return null;
  }
}

/** First type the model proposed per item, so a later edit can still show what AI said. */
export function saveOriginalTypes(analysisId: string, types: Record<string, WasteCode>) {
  try {
    sessionStorage.setItem(ORIGINAL_KEY, JSON.stringify({ analysisId, types }));
  } catch {
    /* storage unavailable */
  }
}

export function loadOriginalTypes(analysisId: string): Record<string, WasteCode> {
  try {
    const raw = sessionStorage.getItem(ORIGINAL_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as { analysisId: string; types: Record<string, WasteCode> };
    return parsed.analysisId === analysisId ? parsed.types : {};
  } catch {
    return {};
  }
}
