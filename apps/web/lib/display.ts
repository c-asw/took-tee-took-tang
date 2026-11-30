// Reading preferences (text size, colour palette) kept on this device and applied as <html> attributes.
// The same keys are read by DISPLAY_BOOT_SCRIPT before first paint, so a reload never flashes the defaults.

export type TextSize = "sm" | "md" | "lg" | "xl";
export type Palette = "default" | "redgreen" | "blueyellow";

export interface DisplayPrefs {
  text: TextSize;
  palette: Palette;
}

export const TEXT_SIZES: readonly TextSize[] = ["sm", "md", "lg", "xl"];
export const PALETTES: readonly Palette[] = ["default", "redgreen", "blueyellow"];
export const DEFAULT_PREFS: DisplayPrefs = { text: "md", palette: "default" };

const STORAGE_KEY = "ttt:display";

function isTextSize(value: unknown): value is TextSize {
  return typeof value === "string" && (TEXT_SIZES as readonly string[]).includes(value);
}

function isPalette(value: unknown): value is Palette {
  return typeof value === "string" && (PALETTES as readonly string[]).includes(value);
}

export function loadPrefs(): DisplayPrefs {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Partial<DisplayPrefs> | null;
    return {
      text: isTextSize(parsed?.text) ? parsed.text : DEFAULT_PREFS.text,
      palette: isPalette(parsed?.palette) ? parsed.palette : DEFAULT_PREFS.palette,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function applyPrefs(prefs: DisplayPrefs) {
  const root = document.documentElement;
  root.dataset.text = prefs.text;
  root.dataset.palette = prefs.palette;
}

export function savePrefs(prefs: DisplayPrefs) {
  applyPrefs(prefs);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    /* storage unavailable: the choice still applies until the tab closes */
  }
}

/**
 * Inline <head> script: applies saved preferences before first paint and keeps the browser's
 * install prompt, which can fire before React has mounted.
 */
export const DISPLAY_BOOT_SCRIPT = `(function(){try{var p=JSON.parse(localStorage.getItem(${JSON.stringify(
  STORAGE_KEY,
)})||"null")||{};var r=document.documentElement;var t=${JSON.stringify(TEXT_SIZES)};var c=${JSON.stringify(
  PALETTES,
)};if(t.indexOf(p.text)>-1)r.dataset.text=p.text;if(c.indexOf(p.palette)>-1)r.dataset.palette=p.palette;}catch(e){}window.addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.__tttInstallPrompt=e;});})();`;
