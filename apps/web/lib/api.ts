// Browser HTTP client. Every call goes to the web origin under /api; the Next route handler forwards to BE_ORIGIN.
import { toProxyPath } from "./proxy-path";
import type {
  AnalysisCreated,
  Area,
  DropoffQuery,
  DropoffsResponse,
  Item,
  ItemPatch,
  Job,
  ManualItemInput,
  Office,
  Plan,
  Ready,
  Site,
  WasteType,
} from "./types";

export class ApiError extends Error {
  readonly status: number;
  readonly detail: string;

  constructor(status: number, detail: string) {
    super(detail || `HTTP ${status}`);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

function detailText(body: unknown): string {
  if (!body || typeof body !== "object") return "";
  const detail = (body as { detail?: unknown }).detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((entry) => {
        if (entry && typeof entry === "object" && "msg" in entry) return String((entry as { msg: unknown }).msg);
        return typeof entry === "string" ? entry : JSON.stringify(entry);
      })
      .join("; ");
  }
  return "";
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    ...init,
    cache: "no-store",
    headers: { Accept: "application/json", ...(init.headers ?? {}) },
  });
  const text = await response.text();
  let body: unknown = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
  }
  if (!response.ok) throw new ApiError(response.status, detailText(body));
  return body as T;
}

const enc = encodeURIComponent;

function jsonInit(method: string, payload: unknown, signal?: AbortSignal): RequestInit {
  return {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
  };
}

export const api = {
  ready: () => request<Ready>("/api/health/ready"),

  areas: () => request<{ items: Area[] }>("/api/v1/areas").then((body) => body.items ?? []),

  wasteTypes: () => request<{ items: WasteType[] }>("/api/v1/waste-types").then((body) => body.items ?? []),

  createAnalysis(image: Blob, fileName: string, areaId: string, signal?: AbortSignal) {
    const form = new FormData();
    form.append("image", image, fileName);
    form.append("area_id", areaId);
    return request<AnalysisCreated>("/api/v1/analyses", { method: "POST", body: form, signal });
  },

  /** Accepts the status_url from BE (prefixed once) or a bare analysis id. */
  job(statusUrlOrId: string, signal?: AbortSignal) {
    const path = statusUrlOrId.includes("/")
      ? toProxyPath(statusUrlOrId)
      : `/api/v1/analyses/${enc(statusUrlOrId)}`;
    return request<Job>(path, { signal });
  },

  patchItem: (analysisId: string, itemId: string, patch: ItemPatch) =>
    request<Item>(`/api/v1/analyses/${enc(analysisId)}/items/${enc(itemId)}`, jsonInit("PATCH", patch)),

  putManualItem: (analysisId: string, clientUuid: string, input: ManualItemInput, signal?: AbortSignal) =>
    request<Item>(
      `/api/v1/analyses/${enc(analysisId)}/manual-items/${enc(clientUuid)}`,
      jsonInit("PUT", input, signal),
    ),

  plan: (analysisId: string) => request<Plan>(`/api/v1/analyses/${enc(analysisId)}/plan`),

  dropoffs(query: DropoffQuery, signal?: AbortSignal) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || value === null || value === "") continue;
      params.set(key, String(value));
    }
    return request<DropoffsResponse>(`/api/v1/dropoffs?${params.toString()}`, { signal });
  },

  directory: () => request<{ points: Office[] }>("/api/v1/directory").then((body) => body.points ?? []),

  materialSites: () => request<{ points: Site[] }>("/api/v1/material-sites").then((body) => body.points ?? []),
};

export function isNetworkError(error: unknown): boolean {
  return error instanceof TypeError || (error instanceof ApiError && error.status >= 502 && error.status <= 504);
}

/** Thai message for the person, naming the problem and what to do next. */
export function describeError(error: unknown, context: "upload" | "load" | "save" = "load"): string {
  if (error instanceof DOMException && error.name === "AbortError") return "ยกเลิกคำขอแล้ว";
  if (error instanceof ApiError) {
    switch (error.status) {
      case 400:
        return "ระบบอ่านรูปนี้ไม่ได้ ลองถ่ายใหม่หรือเลือกไฟล์ JPEG หรือ PNG";
      case 404:
        return "ไม่พบงานวิเคราะห์หรือชิ้นนี้แล้ว เริ่มด้วยรูปใหม่ได้เลย";
      case 409:
        return "งานวิเคราะห์ยังไม่เสร็จ รอให้ผลขึ้นก่อนแล้วลองอีกครั้ง";
      case 413:
        return "รูปใหญ่เกินกำหนด รับไม่เกิน 10 MiB และ 24 ล้านพิกเซล";
      case 422:
        return error.detail ? `ข้อมูลที่ส่งไม่ผ่านการตรวจ: ${error.detail}` : "ข้อมูลที่ส่งไม่ผ่านการตรวจ";
      case 502:
      case 503:
      case 504:
        return "เชื่อมต่อบริการหลังบ้านไม่ได้ในขณะนี้ ลองอีกครั้งในอีกสักครู่";
      default:
        return `บริการตอบกลับผิดพลาด (HTTP ${error.status}) ลองอีกครั้ง`;
    }
  }
  if (error instanceof TypeError) {
    return context === "upload"
      ? "ส่งรูปไม่สำเร็จเพราะการเชื่อมต่อขาด ตรวจสัญญาณแล้วลองอีกครั้ง"
      : "การเชื่อมต่อขาด ตรวจสัญญาณแล้วลองอีกครั้ง";
  }
  return "เกิดข้อผิดพลาดที่ไม่คาดคิด ลองอีกครั้ง";
}
