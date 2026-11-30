"use client";

import { useState, type DragEvent, type ReactNode } from "react";
import { ActionButton, ActionLink } from "@/components/ui/ActionButton";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { Select } from "@/components/ui/Select";
import type { AnalysisState } from "@/components/home/useAnalysis";
import type { PhotoState } from "@/lib/session";
import type { Area, Ready } from "@/lib/types";

export interface Sample {
  src: string;
  label: string;
}

interface ScanCardProps {
  areas: Area[] | null;
  areasError: string | null;
  onRetryAreas: () => void;
  areaId: string;
  onAreaChange: (areaId: string) => void;
  ready: Ready | null;
  photo: PhotoState | null;
  photoError: string | null;
  photoNote: string | null;
  /** True while the photo is being scaled to 1280 px and re-encoded. */
  preparing: boolean;
  /** e.g. "ย่อจาก 4032 × 3024 เป็น 1280 × 960 · PNG 1.9 MB"; null before a photo is ready. */
  preparedNote: string | null;
  onBrowse: () => void;
  onCamera: () => void;
  onDropFile: (file: File) => void;
  /** Removes the photo and its results so a new piece can be scanned. */
  onClearPhoto: () => void;
  samples: Sample[];
  onSample: (sample: Sample) => void;
  analysis: AnalysisState;
  elapsed: number;
  itemCount: number;
  /** Items the model found; user-added items never count toward AI results. */
  aiCount: number;
  onAnalyze: () => void;
  onRetry: () => void;
  onRecheck: () => void;
  /** Photo with result boxes; replaces the plain preview once a job exists. */
  resultView: ReactNode;
  /** "Use my current location" control and its note, under the area select. */
  areaExtra?: ReactNode;
  mapHref: string;
}

function seconds(value: number) {
  return `${value.toFixed(1)} วินาที`;
}

export function ScanCard(props: ScanCardProps) {
  const {
    areas,
    areasError,
    onRetryAreas,
    areaId,
    onAreaChange,
    ready,
    photo,
    photoError,
    photoNote,
    preparing,
    preparedNote,
    onBrowse,
    onCamera,
    onDropFile,
    onClearPhoto,
    samples,
    onSample,
    analysis,
    elapsed,
    itemCount,
    aiCount,
    onAnalyze,
    onRetry,
    onRecheck,
    resultView,
    areaExtra,
    mapHref,
  } = props;
  const [dragging, setDragging] = useState(false);
  const busy = analysis.phase === "uploading" || analysis.phase === "polling";
  const area = areas?.find((entry) => entry.area_id === areaId);

  const onDrop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) onDropFile(file);
  };

  let analyzeHint: string | null = null;
  if (!areaId) analyzeHint = "เลือกเขตในขั้นที่ 1 ก่อน";
  else if (!photo) analyzeHint = "ถ่ายหรือเลือกรูปในขั้นที่ 2 ก่อน";

  return (
    <Card className="scan" id="scan" aria-labelledby="scan-title">
      <div className="scan__head">
        <h2 id="scan-title" className="scan__title">
          ส่องสิ่งที่กำลังจะทิ้ง
        </h2>
        <p className="scan__intro">ถ่ายหรือเลือกรูปที่เห็นของชัด ๆ ระบบจะแยกให้ทีละชิ้น พร้อมบอกถังหรือจุดรับในเขตของคุณ</p>
      </div>

      {ready && !ready.model_available && (
        <p className="status status--info scan__notice">
          <Icon name="info" />
          <span>
            บริการวิเคราะห์ภาพยังไม่พร้อมในตอนนี้ ส่งรูปได้แต่อาจไม่สำเร็จ ระหว่างนี้{" "}
            <a href={mapHref}>ค้นจุดรับจากแผนที่</a> ได้ตามปกติ
          </span>
        </p>
      )}

      <ol className="steps">
        <li className="step">
          <span className="step__num" aria-hidden="true">
            1
          </span>
          <div className="step__body">
            {areasError ? (
              <div className="status status--error" role="alert">
                <Icon name="alert" />
                <div>
                  <p>{areasError}</p>
                  <ActionButton variant="quiet" icon={<Icon name="refresh" />} onClick={onRetryAreas}>
                    โหลดรายชื่อเขตอีกครั้ง
                  </ActionButton>
                </div>
              </div>
            ) : (
              <Select
                label="ขั้นที่ 1 · เขตที่จะทิ้ง"
                data-testid="area"
                value={areaId}
                placeholder={areas ? "เลือกเขตของคุณ" : "กำลังโหลดรายชื่อเขต…"}
                options={(areas ?? []).map((entry) => ({ value: entry.area_id, label: entry.district_th }))}
                onChange={(event) => onAreaChange(event.target.value)}
                disabled={!areas || busy}
                hint={area ? `กฎจุดรับและแผนเดินทางจะใช้ข้อมูลของ${area.district_th}` : "จุดรับสาธิตมีใน 5 เขตนี้"}
              />
            )}
            {areaExtra}
          </div>
        </li>

        <li className="step" id="scan-step-photo">
          <span className="step__num" aria-hidden="true">
            2
          </span>
          <div className="step__body">
            <h3 className="step__title">ขั้นที่ 2 · รูปของที่จะทิ้ง</h3>
            {photo ? (
              <div className="scan__photo">
                {resultView}
                <div className="scan__photo-actions">
                  <ActionButton variant="quiet" icon={<Icon name="camera" />} onClick={onCamera} disabled={busy}>
                    ถ่ายใหม่
                  </ActionButton>
                  <ActionButton variant="quiet" icon={<Icon name="image" />} onClick={onBrowse} disabled={busy}>
                    เลือกรูปอื่น
                  </ActionButton>
                  <ActionButton
                    variant="quiet"
                    icon={<Icon name="close" />}
                    onClick={onClearPhoto}
                    disabled={busy}
                    data-testid="clear-photo"
                  >
                    ล้างรูปและเริ่มใหม่
                  </ActionButton>
                </div>
              </div>
            ) : (
              <button
                type="button"
                className={`dropzone${dragging ? " is-dragging" : ""}`}
                onClick={onBrowse}
                onDragOver={(event) => {
                  event.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={onDrop}
              >
                <Icon name="image" size={30} strokeWidth={1.8} />
                <span className="dropzone__title">แตะตรงนี้เพื่อเลือกรูปจากเครื่อง</span>
                <span className="dropzone__hint">หรือลากไฟล์รูปมาวาง</span>
              </button>
            )}
            {preparing && (
              <p className="status status--info" role="status" data-testid="photo-preparing">
                <Icon name="refresh" className="spin-slow" />
                <span>กำลังหมุนรูปให้ตั้งตรงและย่อเป็นไม่เกิน 1280 พิกเซล…</span>
              </p>
            )}
            {photo && preparedNote && !preparing && (
              <p className="field__hint" data-testid="photo-prepared">
                {preparedNote}
              </p>
            )}
            {photoNote && <p className="field__hint">{photoNote}</p>}
            {photoError && (
              <p className="status status--error" role="alert">
                <Icon name="alert" />
                <span>{photoError}</span>
              </p>
            )}
            {samples.length > 0 && !photo && (
              <div className="samples">
                <p className="samples__label">หรือลองกับรูปตัวอย่าง (ส่งวิเคราะห์จริงแบบเดียวกับรูปของคุณ)</p>
                <div className="samples__list">
                  {samples.map((sample) => (
                    <ActionButton
                      key={sample.src}
                      variant="quiet"
                      icon={<Icon name="image" />}
                      onClick={() => onSample(sample)}
                    >
                      {sample.label}
                    </ActionButton>
                  ))}
                </div>
              </div>
            )}
            <p className="field__hint">
              รับ JPEG, PNG, WebP และ HEIC ก่อนส่ง ระบบหมุนรูปให้ตั้งตรง ย่อให้ไม่เกิน 1280 × 1280 พิกเซล แล้วแปลงเป็น PNG
            </p>
          </div>
        </li>

        <li className="step">
          <span className="step__num" aria-hidden="true">
            3
          </span>
          <div className="step__body">
            <h3 className="step__title">ขั้นที่ 3 · ให้ AI แยกชิ้น</h3>
            <ActionButton
              variant="analyze"
              block
              data-testid="submit"
              icon={<Icon name="search" />}
              disabled={!photo || !areaId || preparing}
              loading={busy}
              onClick={onAnalyze}
            >
              {busy ? "กำลังวิเคราะห์…" : analysis.phase === "completed" ? "วิเคราะห์รูปนี้อีกครั้ง" : "วิเคราะห์รูปนี้"}
            </ActionButton>
            {analyzeHint && <p className="field__hint">{analyzeHint}</p>}
            <StatusLine
              analysis={analysis}
              elapsed={elapsed}
              itemCount={itemCount}
              aiCount={aiCount}
              onRetry={onRetry}
              onRecheck={onRecheck}
              mapHref={mapHref}
            />
          </div>
        </li>
      </ol>
    </Card>
  );
}

function StatusLine({
  analysis,
  elapsed,
  itemCount,
  aiCount,
  onRetry,
  onRecheck,
  mapHref,
}: {
  analysis: AnalysisState;
  elapsed: number;
  itemCount: number;
  aiCount: number;
  onRetry: () => void;
  onRecheck: () => void;
  mapHref: string;
}) {
  const { phase } = analysis;
  let tone: "plain" | "info" | "error" = "plain";
  let body: ReactNode = null;

  if (phase === "uploading") {
    tone = "info";
    body = (
      <span>
        กำลังส่งรูปไปวิเคราะห์… <span className="num">{seconds(elapsed)}</span>
      </span>
    );
  } else if (phase === "polling") {
    tone = "info";
    const step = analysis.job?.status === "processing" ? "โมเดลกำลังอ่านภาพจริง" : "ส่งรูปแล้ว รอคิววิเคราะห์";
    body = (
      <span>
        {step}… รอมาแล้ว <span className="num">{seconds(elapsed)}</span>
        {analysis.connectionIssue && <> · การเชื่อมต่อสะดุด กำลังดึงงานเดิมอีกครั้ง</>}
      </span>
    );
  } else if (phase === "completed") {
    body =
      itemCount > 0 ? (
        <span>
          วิเคราะห์เสร็จใน <span className="num">{seconds(elapsed)}</span> · AI พบ {aiCount} ชิ้น
          {itemCount > aiCount ? ` และผู้ใช้เพิ่ม ${itemCount - aiCount} ชิ้น` : ""} แตะเลขบนภาพหรือการ์ดเพื่อดูทีละชิ้น
        </span>
      ) : (
        <span>
          วิเคราะห์เสร็จใน <span className="num">{seconds(elapsed)}</span> · ไม่พบขยะในภาพนี้
        </span>
      );
  } else if (phase === "failed" || phase === "error" || phase === "timeout") {
    tone = "error";
    body = (
      <div className="status__stack">
        <p>
          {analysis.error}
          {analysis.startedAt && (
            <>
              {" "}
              (<span className="num">{seconds(elapsed)}</span>)
            </>
          )}
        </p>
        {analysis.errorDetail && <p className="status__detail">รายละเอียดจากระบบ: {analysis.errorDetail}</p>}
        <div className="status__actions">
          {phase === "timeout" && (
            <ActionButton variant="quiet" icon={<Icon name="refresh" />} onClick={onRecheck}>
              ตรวจสถานะงานเดิม
            </ActionButton>
          )}
          {(phase === "timeout" || analysis.retryable) && (
            <ActionButton variant="quiet" icon={<Icon name="refresh" />} onClick={onRetry}>
              ลองใหม่ด้วยการส่งรูปอีกครั้ง
            </ActionButton>
          )}
          <ActionLink href={mapHref} variant="quiet" icon={<Icon name="pin" />}>
            เปิดแผนที่จุดรับ
          </ActionLink>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`status scan__status${tone === "info" ? " status--info" : ""}${tone === "error" ? " status--error" : ""}${body ? "" : " is-empty"}`}
      data-testid="region"
      role="status"
      aria-live="polite"
    >
      {body && <Icon name={tone === "error" ? "alert" : tone === "info" ? "refresh" : "check"} className={tone === "info" ? "spin-slow" : undefined} />}
      {body}
    </div>
  );
}
