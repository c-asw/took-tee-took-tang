"use client";

import { useCallback, useEffect, useState } from "react";

/** Chromium's install event; not in the DOM typings yet. */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

declare global {
  interface Window {
    /** Set by DISPLAY_BOOT_SCRIPT when the event fires before React mounts. */
    __tttInstallPrompt?: BeforeInstallPromptEvent | null;
  }
}

/**
 * - `available`: the browser offered an install prompt (Chrome, Edge, Samsung Internet).
 * - `ios`: iPhone/iPad, where installing is a manual "Add to Home Screen" from the share sheet.
 * - `installed`: already running as the installed app.
 * - `dismissed`: the person closed the browser's install dialog; the browser decides when to offer it again.
 * - `unsupported`: no install path in this browser right now.
 */
export type InstallState = "checking" | "available" | "ios" | "installed" | "dismissed" | "unsupported";

function standalone() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function appleTouchDevice() {
  const ua = navigator.userAgent;
  return /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
}

export function useInstallPrompt() {
  const [prompt, setPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [state, setState] = useState<InstallState>("checking");

  useEffect(() => {
    if (standalone()) {
      setState("installed");
      return;
    }
    const early = window.__tttInstallPrompt ?? null;
    if (early) {
      setPrompt(early);
      setState("available");
    } else {
      setState(appleTouchDevice() ? "ios" : "unsupported");
    }
    const onPrompt = (event: Event) => {
      event.preventDefault();
      window.__tttInstallPrompt = event as BeforeInstallPromptEvent;
      setPrompt(event as BeforeInstallPromptEvent);
      setState("available");
    };
    const onInstalled = () => {
      window.__tttInstallPrompt = null;
      setPrompt(null);
      setState("installed");
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  /** Opens the browser's install dialog. The event works once; a dismissal waits for the browser to offer it again. */
  const install = useCallback(async () => {
    if (!prompt) return;
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    window.__tttInstallPrompt = null;
    setPrompt(null);
    setState(outcome === "accepted" ? "installed" : "dismissed");
  }, [prompt]);

  return { state, install };
}
