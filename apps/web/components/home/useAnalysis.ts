"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, describeError } from "@/lib/api";
import { toProxyPath } from "@/lib/proxy-path";
import type { Item, Job } from "@/lib/types";

export const POLL_LIMIT_MS = 180_000;
const POLL_EVERY_MS = 1000;

export type Phase = "idle" | "uploading" | "polling" | "completed" | "failed" | "timeout" | "error";

export interface AnalysisState {
  phase: Phase;
  analysisId: string | null;
  statusPath: string | null;
  job: Job | null;
  startedAt: number | null;
  finishedAt: number | null;
  /** Thai message for the person. */
  error: string | null;
  /** Detail from BE for a failed job, shown in small print. */
  errorDetail: string | null;
  retryable: boolean;
  /** A poll request failed; we keep fetching the same job. */
  connectionIssue: boolean;
}

const IDLE: AnalysisState = {
  phase: "idle",
  analysisId: null,
  statusPath: null,
  job: null,
  startedAt: null,
  finishedAt: null,
  error: null,
  errorDetail: null,
  retryable: false,
  connectionIssue: false,
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

interface StartInput {
  blob: Blob;
  name: string;
  areaId: string;
}

/**
 * Upload -> 202 -> poll the same status_url (prefixed with /api once) until completed/failed or 180 s.
 * A dropped poll keeps fetching the same job; a failed job is retried with a new POST.
 */
export function useAnalysis(
  onCreated?: (analysisId: string, statusPath: string, startedAt: number) => void,
  initial?: AnalysisState | null,
) {
  const [state, setState] = useState<AnalysisState>(() => initial ?? IDLE);
  const stateRef = useRef(state);
  stateRef.current = state;
  const runRef = useRef(0);
  const onCreatedRef = useRef(onCreated);
  onCreatedRef.current = onCreated;

  useEffect(
    () => () => {
      runRef.current += 1;
    },
    [],
  );

  const poll = useCallback(async (run: number, statusPath: string, startedAt: number) => {
    let failures = 0;
    while (runRef.current === run) {
      if (Date.now() - startedAt > POLL_LIMIT_MS) {
        setState((current) => ({
          ...current,
          phase: "timeout",
          connectionIssue: false,
          error: "รอผลเกิน 180 วินาทีแล้ว ตรวจสถานะงานเดิมอีกครั้งหรือส่งรูปใหม่",
        }));
        return;
      }
      try {
        const job = await api.job(statusPath);
        if (runRef.current !== run) return;
        failures = 0;
        if (job.status === "completed") {
          setState((current) => ({
            ...current,
            phase: "completed",
            job,
            finishedAt: Date.now(),
            connectionIssue: false,
            error: null,
          }));
          return;
        }
        if (job.status === "failed") {
          setState((current) => ({
            ...current,
            phase: "failed",
            job,
            finishedAt: Date.now(),
            connectionIssue: false,
            error: job.error?.message || "วิเคราะห์รูปไม่สำเร็จ",
            errorDetail: job.error?.detail || null,
            retryable: job.error?.retryable ?? true,
          }));
          return;
        }
        setState((current) => ({ ...current, phase: "polling", job, connectionIssue: false }));
      } catch (error) {
        if (runRef.current !== run) return;
        if (error instanceof ApiError && error.status === 404) {
          setState((current) => ({ ...current, phase: "error", error: describeError(error), retryable: true }));
          return;
        }
        failures += 1;
        setState((current) => ({ ...current, connectionIssue: true }));
      }
      await sleep(failures ? Math.min(POLL_EVERY_MS * 2 ** failures, 5000) : POLL_EVERY_MS);
    }
  }, []);

  const start = useCallback(
    async ({ blob, name, areaId }: StartInput) => {
      const run = ++runRef.current;
      const startedAt = Date.now();
      setState({ ...IDLE, phase: "uploading", startedAt });
      try {
        const created = await api.createAnalysis(blob, name, areaId);
        if (runRef.current !== run) return;
        const statusPath = toProxyPath(created.status_url || `/v1/analyses/${created.analysis_id}`);
        setState((current) => ({ ...current, phase: "polling", analysisId: created.analysis_id, statusPath }));
        onCreatedRef.current?.(created.analysis_id, statusPath, startedAt);
        await poll(run, statusPath, startedAt);
      } catch (error) {
        if (runRef.current !== run) return;
        setState((current) => ({
          ...current,
          phase: "error",
          finishedAt: Date.now(),
          error: describeError(error, "upload"),
          retryable: !(error instanceof ApiError && (error.status === 400 || error.status === 413)),
        }));
      }
    },
    [poll],
  );

  /** Continue an existing job (after back navigation or reload). */
  const resume = useCallback(
    (analysisId: string, statusPath: string, startedAt: number, job: Job | null, finishedAt: number | null) => {
      const run = ++runRef.current;
      if (job && (job.status === "completed" || job.status === "failed")) {
        setState({
          ...IDLE,
          phase: job.status,
          analysisId,
          statusPath,
          job,
          startedAt,
          finishedAt,
          error: job.status === "failed" ? job.error?.message || "วิเคราะห์รูปไม่สำเร็จ" : null,
          errorDetail: job.status === "failed" ? job.error?.detail || null : null,
          retryable: job.status === "failed" ? job.error?.retryable ?? true : false,
        });
        return;
      }
      setState({ ...IDLE, phase: "polling", analysisId, statusPath, job, startedAt });
      void poll(run, statusPath, startedAt);
    },
    [poll],
  );

  /** Fetch the same job again (after the 180 s limit or a lost connection). Gives it a fresh 180 s window. */
  const recheck = useCallback(() => {
    const statusPath = stateRef.current.statusPath;
    if (!statusPath) return;
    const run = ++runRef.current;
    setState((current) => ({ ...current, phase: "polling", error: null, connectionIssue: false }));
    void poll(run, statusPath, Date.now());
  }, [poll]);

  const reset = useCallback(() => {
    runRef.current += 1;
    setState(IDLE);
  }, []);

  const replaceJob = useCallback((job: Job) => {
    setState((current) => ({ ...current, job }));
  }, []);

  /** Apply an item change to the latest job without a stale closure. */
  const updateItems = useCallback((change: (items: Item[]) => Item[]) => {
    setState((current) => (current.job ? { ...current, job: { ...current.job, items: change(current.job.items) } } : current));
  }, []);

  /** Restore a job loaded by id (reload with ?analysis=). Keeps polling when it is still running. */
  const adopt = useCallback(
    (job: Job, statusPath: string) => {
      const run = ++runRef.current;
      const now = Date.now();
      if (job.status === "completed" || job.status === "failed") {
        setState({
          ...IDLE,
          phase: job.status,
          analysisId: job.analysis_id,
          statusPath,
          job,
          error: job.status === "failed" ? job.error?.message || "วิเคราะห์รูปไม่สำเร็จ" : null,
          errorDetail: job.status === "failed" ? job.error?.detail || null : null,
          retryable: job.status === "failed" ? job.error?.retryable ?? true : false,
        });
        return;
      }
      setState({ ...IDLE, phase: "polling", analysisId: job.analysis_id, statusPath, job, startedAt: now });
      void poll(run, statusPath, now);
    },
    [poll],
  );

  return { state, start, resume, recheck, reset, replaceJob, updateItems, adopt };
}

/** Elapsed seconds from the real clock, ticking while work is in flight. */
export function useElapsed(startedAt: number | null, finishedAt: number | null, running: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 200);
    return () => window.clearInterval(timer);
  }, [running]);
  if (!startedAt) return 0;
  return Math.max(0, ((finishedAt ?? (running ? now : Date.now())) - startedAt) / 1000);
}
