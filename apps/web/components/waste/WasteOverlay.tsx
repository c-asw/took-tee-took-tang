"use client";

import { useEffect, useRef, type MouseEvent } from "react";
import { normalizedPoint } from "@/lib/bbox";
import type { PhotoState } from "@/lib/session";
import type { BBox, Item } from "@/lib/types";

export interface DrawState {
  corner: { x: number; y: number } | null;
  bbox: BBox | null;
}

interface WasteOverlayProps {
  photo: PhotoState;
  items: Item[];
  numbers: Map<string, number>;
  labels: Map<string, string>;
  selectedItemId: string | null;
  onSelect: (itemId: string) => void;
  /** Box the page asked to focus (e.g. after tapping a crop). Changes to `focusRequest.at` trigger it. */
  focusRequest?: { itemId: string; at: number } | null;
  drawMode?: boolean;
  draw?: DrawState | null;
  onDrawTap?: (point: { x: number; y: number }) => void;
  busy?: boolean;
}

const pct = (value: number) => `${(value * 100).toFixed(3)}%`;

function boxStyle([x1, y1, x2, y2]: BBox) {
  return { left: pct(x1), top: pct(y1), width: pct(x2 - x1), height: pct(y2 - y1) };
}

/**
 * The photo with one button per detected item, positioned from the job's normalized bbox.
 * In draw mode every tap anywhere on the photo, including over existing boxes, goes to the drawing layer.
 */
export function WasteOverlay({
  photo,
  items,
  numbers,
  labels,
  selectedItemId,
  onSelect,
  focusRequest,
  drawMode = false,
  draw,
  onDrawTap,
  busy,
}: WasteOverlayProps) {
  const boxRefs = useRef(new Map<string, HTMLButtonElement>());

  useEffect(() => {
    if (!focusRequest) return;
    const el = boxRefs.current.get(focusRequest.itemId);
    if (!el) return;
    el.focus({ preventScroll: true });
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ block: "center", behavior: smooth ? "smooth" : "auto" });
  }, [focusRequest]);

  const handleDrawClick = (event: MouseEvent<HTMLDivElement>) => {
    if (!onDrawTap) return;
    const rect = event.currentTarget.getBoundingClientRect();
    onDrawTap(normalizedPoint(event.clientX, event.clientY, rect));
  };

  return (
    <figure className={`overlay${drawMode ? " is-drawing" : ""}${busy ? " is-busy" : ""}`}>
      <div className="overlay__frame">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          className="overlay__photo"
          src={photo.url}
          alt="รูปที่ส่งวิเคราะห์"
          width={photo.width}
          height={photo.height}
          draggable={false}
        />
        <div className="overlay__boxes">
          {items.map((item) => {
            const number = numbers.get(item.item_id) ?? 0;
            const selected = item.item_id === selectedItemId;
            const [, y1] = item.bbox;
            return (
              <button
                key={item.item_id}
                ref={(el) => {
                  if (el) boxRefs.current.set(item.item_id, el);
                  else boxRefs.current.delete(item.item_id);
                }}
                type="button"
                className={`rbox${selected ? " is-selected" : ""}${item.origin === "user" ? " rbox--user" : ""}`}
                data-testid="result-box"
                data-item-id={item.item_id}
                style={boxStyle(item.bbox)}
                aria-pressed={selected}
                aria-label={`ชิ้นที่ ${number} ${labels.get(item.item_id) ?? ""}${item.origin === "user" ? " (ผู้ใช้เพิ่ม)" : ""}`}
                tabIndex={drawMode ? -1 : 0}
                onClick={() => onSelect(item.item_id)}
              >
                <span className={`rbox__num${y1 < 0.06 ? " rbox__num--inside" : ""}`} aria-hidden="true">
                  {number}
                </span>
              </button>
            );
          })}
        </div>

        {drawMode && (
          <div
            className="overlay__draw"
            data-testid="draw-layer"
            onClick={handleDrawClick}
            role="presentation"
          >
            {draw?.bbox && <span className="draft-box" style={boxStyle(draw.bbox)} aria-hidden="true" />}
            {draw?.corner && !draw.bbox && (
              <span
                className="draft-corner"
                style={{ left: pct(draw.corner.x), top: pct(draw.corner.y) }}
                aria-hidden="true"
              />
            )}
          </div>
        )}
      </div>
    </figure>
  );
}
