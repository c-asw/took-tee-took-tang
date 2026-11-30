"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { useInstallPrompt, type InstallState } from "@/components/pwa/useInstallPrompt";
import { DEFAULT_PREFS, loadPrefs, savePrefs, type DisplayPrefs, type Palette, type TextSize } from "@/lib/display";

const TEXT_OPTIONS: { value: TextSize; label: string }[] = [
  { value: "sm", label: "เล็ก" },
  { value: "md", label: "ปกติ" },
  { value: "lg", label: "ใหญ่" },
  { value: "xl", label: "ใหญ่มาก" },
];

const PALETTE_OPTIONS: { value: Palette; label: string; hint: string }[] = [
  { value: "default", label: "สีปกติ", hint: "สีถังตามที่กรุงเทพฯ ใช้" },
  { value: "redgreen", label: "ตาบอดสีแดง–เขียว", hint: "ให้ถังเขียวกับถังแดงต่างกันชัดขึ้น" },
  { value: "blueyellow", label: "ตาบอดสีน้ำเงิน–เหลือง", hint: "ให้ถังน้ำเงินกับถังเขียวต่างกันชัดขึ้น" },
];

const BINS = ["green", "yellow", "blue", "red"] as const;

function installText(state: InstallState): string {
  switch (state) {
    case "available":
      return "เปิดจากหน้าจอโฮมได้เหมือนแอปทั่วไป และเปิดหน้าหลักได้แม้สัญญาณหลุด";
    case "ios":
      return "บน iPhone หรือ iPad แตะปุ่มแชร์ของเบราว์เซอร์ แล้วเลือก “เพิ่มไปยังหน้าจอโฮม”";
    case "installed":
      return "ติดตั้งแล้ว ตอนนี้กำลังใช้งานเป็นแอป";
    case "dismissed":
      return "ยกเลิกการติดตั้งแล้ว ติดตั้งภายหลังได้จากเมนูของเบราว์เซอร์";
    case "unsupported":
      return "เบราว์เซอร์นี้ยังไม่เปิดให้ติดตั้งจากปุ่มนี้ ลองหาเมนู “ติดตั้งแอป” ของเบราว์เซอร์ หรือเปิดด้วย Chrome, Edge หรือ Safari";
    default:
      return "กำลังตรวจว่าเบราว์เซอร์นี้ติดตั้งแอปได้ไหม…";
  }
}

interface SiteToolsProps {
  /** Icon-only buttons for tight bars; names stay available to screen readers. */
  compact?: boolean;
  /** Which edge the panel lines up with. */
  align?: "start" | "end";
  className?: string;
}

/** Install button and the reading-preferences panel (text size, colour-blind palettes). */
export function SiteTools({ compact = false, align = "start", className }: SiteToolsProps) {
  const [open, setOpen] = useState(false);
  const [prefs, setPrefs] = useState<DisplayPrefs>(DEFAULT_PREFS);
  const { state: installState, install } = useInstallPrompt();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const panelId = useId();
  const headingId = useId();

  useEffect(() => setPrefs(loadPrefs()), []);

  const update = useCallback((next: Partial<DisplayPrefs>) => {
    setPrefs((current) => {
      const merged = { ...current, ...next };
      savePrefs(merged);
      return merged;
    });
  }, []);

  const close = useCallback((returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    headingRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close(true);
    };
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) close(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open, close]);

  const onInstallClick = () => {
    if (installState === "available") void install();
    else setOpen(true);
  };
  const showInstallButton = installState === "available" || installState === "ios";

  return (
    <div
      ref={rootRef}
      className={["site-tools", `site-tools--${align}`, compact ? "site-tools--compact" : "", className ?? ""]
        .filter(Boolean)
        .join(" ")}
    >
      {showInstallButton && (
        <button type="button" className="tool-btn" onClick={onInstallClick} data-testid="install-app">
          <Icon name="download" />
          <span className={compact ? "visually-hidden" : undefined}>ติดตั้งแอป</span>
        </button>
      )}
      <button
        ref={triggerRef}
        type="button"
        className="tool-btn"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => (open ? close(false) : setOpen(true))}
        data-testid="display-settings"
      >
        <Icon name="text-size" />
        <span className={compact ? "visually-hidden" : undefined}>ตัวอักษรและสี</span>
      </button>

      <section id={panelId} className="display-panel" aria-labelledby={headingId} hidden={!open}>
        <div className="display-panel__head">
          <h2 id={headingId} ref={headingRef} tabIndex={-1} className="display-panel__title">
            ตัวอักษรและสี
          </h2>
          <button type="button" className="display-panel__close" aria-label="ปิด" onClick={() => close(true)}>
            <Icon name="close" />
          </button>
        </div>

        <fieldset className="pref">
          <legend className="pref__legend">ขนาดตัวอักษร</legend>
          <div className="text-steps">
            {TEXT_OPTIONS.map((option) => (
              <label key={option.value} className="text-step" data-size={option.value}>
                <input
                  type="radio"
                  name={`${panelId}-text`}
                  value={option.value}
                  checked={prefs.text === option.value}
                  onChange={() => update({ text: option.value })}
                />
                <span className="text-step__glyph" aria-hidden="true">
                  ก
                </span>
                <span className="text-step__label">{option.label}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="pref">
          <legend className="pref__legend">สีถังและหมุดบนแผนที่</legend>
          <div className="palette-list">
            {PALETTE_OPTIONS.map((option) => (
              <label key={option.value} className="palette-option">
                <input
                  type="radio"
                  name={`${panelId}-palette`}
                  value={option.value}
                  checked={prefs.palette === option.value}
                  onChange={() => update({ palette: option.value })}
                />
                <span className="palette-option__text">
                  <span className="palette-option__label">{option.label}</span>
                  <span className="palette-option__hint">{option.hint}</span>
                </span>
                {/* The swatches take this option's palette from the same CSS tokens the app uses. */}
                <span className="palette-option__swatches" data-palette={option.value} aria-hidden="true">
                  {BINS.map((bin) => (
                    <span key={bin} className={`swatch swatch--${bin}`} />
                  ))}
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="pref pref--install">
          <h3 className="pref__legend">ติดตั้งแอป</h3>
          <p className="pref__note" aria-live="polite">
            {installText(installState)}
          </p>
          {installState === "available" && (
            <button type="button" className="btn btn--primary btn--block" onClick={() => void install()}>
              <Icon name="download" />
              ติดตั้งลงเครื่อง
            </button>
          )}
        </div>

        <button
          type="button"
          className="btn btn--quiet display-panel__reset"
          onClick={() => update(DEFAULT_PREFS)}
          disabled={prefs.text === DEFAULT_PREFS.text && prefs.palette === DEFAULT_PREFS.palette}
        >
          คืนค่าเริ่มต้น
        </button>
      </section>
    </div>
  );
}
