"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Hero } from "./Hero";
import { useAnalysis, useElapsed, type AnalysisState } from "./useAnalysis";
import { ActionButton } from "@/components/ui/ActionButton";
import { Icon } from "@/components/ui/Icon";
import { BinGuide } from "@/components/waste/BinGuide";
import { ManualAddPanel } from "@/components/waste/ManualAddPanel";
import { PlanSummary } from "@/components/waste/PlanSummary";
import { ScanCard, type Sample } from "@/components/waste/ScanCard";
import { WasteItemCard } from "@/components/waste/WasteItemCard";
import { WasteOverlay } from "@/components/waste/WasteOverlay";
import { GeoProblem } from "@/components/geo/GeoProblem";
import { LocationSuggestion } from "@/components/geo/LocationSuggestion";
import { useGeolocation } from "@/components/geo/useGeolocation";
import { api, describeError, isNetworkError } from "@/lib/api";
import { boxFromCorners, boxLargeEnough } from "@/lib/bbox";
import { sameDistrict, suggestArea } from "@/lib/geo";
import { describePrepared, photoProblemText, PhotoPrepareError, prepareUpload, type PreparedPhoto } from "@/lib/image";
import { SCENE_LABELS, wasteLabel } from "@/lib/labels";
import { toProxyPath } from "@/lib/proxy-path";
import * as session from "@/lib/session";
import type { ManualDraft, PhotoState } from "@/lib/session";
import {
  isCondition,
  isWasteCode,
  type Area,
  type Condition,
  type Item,
  type ItemPatch,
  type Office,
  type Plan,
  type Question,
  type Ready,
  type WasteCode,
  type WasteType,
} from "@/lib/types";
import { uuidv4 } from "@/lib/uuid";
import "@/styles/home.css";
import "@/styles/results.css";

// Bang Na and the Chao Phraya bend, so the preview card always shows roads and the river.
const PREVIEW_CENTER: [number, number] = [100.572, 13.684];

interface Snapshot {
  areaId: string;
  photo: PhotoState | null;
  analysis: AnalysisState;
  plan: Plan | null;
  selectedItemId: string | null;
  originalTypes: Record<string, WasteCode>;
  draft: ManualDraft | null;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function smooth(): ScrollBehavior {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
}

function uploadName(blob: Blob) {
  // The file name never reaches the model's decision; send a neutral one.
  if (blob.type === "image/png") return "photo.png";
  if (blob.type === "image/webp") return "photo.webp";
  return "photo.jpg";
}

function omit<T extends Record<string, unknown>>(record: T, key: string): T {
  if (!(key in record)) return record;
  const next = { ...record };
  delete next[key];
  return next;
}

function cardSelector(itemId: string) {
  return `[data-testid="item-card"][data-item-id="${CSS.escape(itemId)}"]`;
}

export function HomeClient({ samples }: { samples: Sample[] }) {
  const [restored] = useState(() => session.recallHome<Snapshot>());
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const browseInputRef = useRef<HTMLInputElement>(null);

  // Reference data
  const [areas, setAreas] = useState<Area[] | null>(null);
  const [areasError, setAreasError] = useState<string | null>(null);
  const [wasteTypes, setWasteTypes] = useState<WasteType[]>([]);
  const [ready, setReady] = useState<Ready | null>(null);
  const [offices, setOffices] = useState<Office[]>([]);
  const [officesReady, setOfficesReady] = useState(false);
  const geo = useGeolocation({ auto: true });

  // Work state
  const [areaId, setAreaId] = useState(restored?.areaId ?? "");
  const [photo, setPhoto] = useState<PhotoState | null>(restored?.photo ?? null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [photoNote, setPhotoNote] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [preparedNote, setPreparedNote] = useState<string | null>(null);
  const [plan, setPlan] = useState<Plan | null>(restored?.plan ?? null);
  const [planError, setPlanError] = useState<string | null>(null);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(restored?.selectedItemId ?? null);
  const [focusRequest, setFocusRequest] = useState<{ itemId: string; at: number } | null>(null);
  const [itemBusy, setItemBusy] = useState<Record<string, boolean>>({});
  const [itemErrors, setItemErrors] = useState<Record<string, string>>({});
  const [originalTypes, setOriginalTypes] = useState<Record<string, WasteCode>>(restored?.originalTypes ?? {});
  const [draft, setDraft] = useState<ManualDraft | null>(restored?.draft ?? null);
  const [draftSaving, setDraftSaving] = useState(false);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [draftTooSmall, setDraftTooSmall] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [urlReady, setUrlReady] = useState(false);

  const photoRef = useRef(photo);
  photoRef.current = photo;

  const onCreated = useCallback((analysisId: string) => {
    if (photoRef.current) void session.savePhoto(photoRef.current, analysisId);
  }, []);
  const analysis = useAnalysis(onCreated, restored?.analysis ?? null);
  const { state } = analysis;
  const job = state.job;
  const analysisId = state.analysisId;
  const busy = state.phase === "uploading" || state.phase === "polling";
  const elapsed = useElapsed(state.startedAt, state.finishedAt, busy);

  // ---------- Plan ----------
  const planRun = useRef(0);
  const refreshPlan = useCallback(async (id: string) => {
    const run = ++planRun.current;
    try {
      const next = await api.plan(id);
      if (run !== planRun.current) return;
      setPlan(next);
      setPlanError(null);
    } catch (error) {
      if (run !== planRun.current) return;
      setPlanError(describeError(error));
    }
  }, []);

  // ---------- Reference data ----------
  const loadAreas = useCallback(() => {
    setAreasError(null);
    api
      .areas()
      .then(setAreas)
      .catch((error) => setAreasError(`โหลดรายชื่อเขตไม่สำเร็จ: ${describeError(error)}`));
  }, []);

  // ---------- Mount: restore from memory, or from the URL after a reload ----------
  useEffect(() => {
    loadAreas();
    api.wasteTypes().then(setWasteTypes).catch(() => undefined);
    api.ready().then(setReady).catch(() => setReady(null));
    api
      .directory()
      .then(setOffices)
      .catch(() => undefined)
      .finally(() => setOfficesReady(true));

    if (restored) {
      if (restored.analysis.phase === "polling" && restored.analysis.statusPath) analysis.recheck();
      else if (restored.analysis.phase === "uploading") analysis.reset();
      setUrlReady(true);
      if (restored.selectedItemId) {
        const id = restored.selectedItemId;
        requestAnimationFrame(() => document.querySelector(cardSelector(id))?.scrollIntoView({ block: "center" }));
      }
      return;
    }

    const params = new URLSearchParams(window.location.search);
    const queryArea = params.get("area");
    const queryAnalysis = params.get("analysis");
    const queryItem = params.get("item");
    const initialArea = queryArea || session.recallArea() || "";
    setAreaId(initialArea);

    if (!queryAnalysis) {
      setUrlReady(true);
      return;
    }
    // Read synchronous storage before any state effect can overwrite it.
    const storedDraft = session.loadDraft(queryAnalysis);
    const storedTypes = session.loadOriginalTypes(queryAnalysis);
    (async () => {
      try {
        const loaded = await api.job(queryAnalysis);
        const statusPath = toProxyPath(`/v1/analyses/${encodeURIComponent(queryAnalysis)}`);
        setAreaId(loaded.area_id);
        const storedPhoto = await session.loadPhoto(queryAnalysis);
        if (storedPhoto) setPhoto(storedPhoto);
        else setPhotoNote("รูปต้นฉบับของงานนี้ไม่ได้อยู่ในเครื่องนี้ จึงแสดงผลรายชิ้นโดยไม่มีภาพครอป");
        setOriginalTypes(storedTypes);
        if (storedDraft) setDraft(storedDraft);
        analysis.adopt(loaded, statusPath);
        if (queryItem && loaded.items.some((item) => item.item_id === queryItem)) {
          setSelectedItemId(queryItem);
          requestAnimationFrame(() =>
            document.querySelector(cardSelector(queryItem))?.scrollIntoView({ block: "center" }),
          );
        }
        if (loaded.status === "completed") void refreshPlan(loaded.analysis_id);
      } catch (error) {
        setRestoreError(`เปิดงานวิเคราะห์เดิมไม่ได้: ${describeError(error)}`);
      } finally {
        setUrlReady(true);
      }
    })();
    // Mount-only: restores once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Drop an area the registry does not know.
  useEffect(() => {
    if (!areas || !areaId) return;
    if (!areas.some((area) => area.area_id === areaId)) {
      setPhotoNote(`ไม่พบเขตรหัส “${areaId}” ในรายการ เลือกเขตอีกครั้ง`);
      setAreaId("");
    }
  }, [areas, areaId]);

  // Keep the URL in step so a reload or the back button lands on the same job and item.
  useEffect(() => {
    if (!urlReady) return;
    const params = new URLSearchParams();
    if (areaId) params.set("area", areaId);
    if (analysisId) params.set("analysis", analysisId);
    if (analysisId && selectedItemId) params.set("item", selectedItemId);
    const query = params.toString();
    const href = query ? `/?${query}` : "/";
    if (window.location.pathname + window.location.search !== href) {
      window.history.replaceState(window.history.state, "", href);
    }
    session.rememberHomeHref(href);
  }, [urlReady, areaId, analysisId, selectedItemId]);

  // In-memory snapshot for instant restore after visiting /map.
  useEffect(() => {
    session.rememberHome<Snapshot>({ areaId, photo, analysis: state, plan, selectedItemId, originalTypes, draft });
  }, [areaId, photo, state, plan, selectedItemId, originalTypes, draft]);

  useEffect(() => {
    if (!urlReady) return;
    session.saveDraft(draft);
  }, [urlReady, draft]);

  useEffect(() => {
    if (analysisId && Object.keys(originalTypes).length) session.saveOriginalTypes(analysisId, originalTypes);
  }, [analysisId, originalTypes]);

  // When a job completes: remember the model's first types and load the plan.
  const completedId = state.phase === "completed" ? analysisId : null;
  useEffect(() => {
    if (!completedId || !job) return;
    setOriginalTypes((previous) => {
      let changed = false;
      const next = { ...previous };
      for (const item of job.items) {
        if (item.origin === "model" && !(item.item_id in next)) {
          next[item.item_id] = item.waste_type_code;
          changed = true;
        }
      }
      return changed ? next : previous;
    });
    if (!plan) void refreshPlan(completedId);
    // Runs once per completed job.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [completedId]);

  // ---------- Derived ----------
  const items = useMemo(() => job?.items ?? [], [job]);
  const numbers = useMemo(() => new Map(items.map((item, index) => [item.item_id, index + 1])), [items]);
  const labels = useMemo(
    () => new Map(items.map((item) => [item.item_id, wasteLabel(item.waste_type_code, wasteTypes)])),
    [items, wasteTypes],
  );
  const itemsById = useMemo(() => new Map(items.map((item) => [item.item_id, item])), [items]);
  const area = areas?.find((entry) => entry.area_id === (job?.area_id ?? areaId)) ?? null;
  const districtName = area?.district_th ?? "เขตที่เลือก";
  const office = area ? offices.find((entry) => sameDistrict(entry.district_th, area.district_th)) ?? null : null;
  const recyclingIds = useMemo(
    () => new Set(plan?.recycling_options.flatMap((option) => option.item_ids) ?? []),
    [plan],
  );
  const aiCount = items.filter((item) => item.origin === "model").length;
  const userCount = items.length - aiCount;
  const completed = state.phase === "completed" && Boolean(job);

  // ---------- Actions ----------
  const clearJob = useCallback(() => {
    analysis.reset();
    planRun.current += 1;
    setPlan(null);
    setPlanError(null);
    setSelectedItemId(null);
    setDraft(null);
    setDraftError(null);
    setDraftSaving(false);
    setItemBusy({});
    setItemErrors({});
    setOriginalTypes({});
    setRestoreError(null);
  }, [analysis]);

  const acceptPhoto = useCallback(
    async (file: Blob, name: string) => {
      setPhotoError(null);
      setPreparing(true);
      // Upright, fitted inside 1280 x 1280, PNG. The prepared image is both uploaded and shown.
      let prepared: PreparedPhoto;
      try {
        prepared = await prepareUpload(file, name);
      } catch (error) {
        setPhotoError(photoProblemText(error instanceof PhotoPrepareError ? error.problem : "decode", file));
        return;
      } finally {
        setPreparing(false);
      }
      setPreparedNote(describePrepared(prepared));
      const url = URL.createObjectURL(prepared.blob);
      const hadWork = state.phase !== "idle";
      clearJob();
      setPhoto((previous) => {
        if (previous) URL.revokeObjectURL(previous.url);
        return { url, blob: prepared.blob, name, width: prepared.width, height: prepared.height };
      });
      setPhotoNote(hadWork ? "เปลี่ยนรูปแล้ว ผลวิเคราะห์เดิมถูกล้าง" : null);
      requestAnimationFrame(() =>
        document.getElementById("scan-step-photo")?.scrollIntoView({ block: "start", behavior: smooth() }),
      );
    },
    [clearJob, state.phase],
  );

  // Drop the photo and its results so the person can start a new piece; the district stays.
  const clearPhoto = useCallback(() => {
    clearJob();
    setPhoto((previous) => {
      if (previous) URL.revokeObjectURL(previous.url);
      return null;
    });
    setPhotoError(null);
    setPhotoNote(null);
    setFocusRequest(null);
    requestAnimationFrame(() => {
      const step = document.getElementById("scan-step-photo");
      step?.scrollIntoView({ block: "start", behavior: smooth() });
      // The clear button is gone now; keep keyboard focus on the drop zone that replaced it.
      step?.querySelector<HTMLElement>(".dropzone")?.focus({ preventScroll: true });
    });
  }, [clearJob]);

  const onPhotoFile = useCallback((file: File) => void acceptPhoto(file, file.name || "photo.jpg"), [acceptPhoto]);

  const onSample = useCallback(
    async (sample: Sample) => {
      setPhotoError(null);
      try {
        const response = await fetch(sample.src, { cache: "no-store" });
        if (!response.ok) throw new Error(String(response.status));
        const blob = await response.blob();
        await acceptPhoto(blob.type ? blob : new Blob([blob], { type: "image/jpeg" }), "sample.jpg");
      } catch {
        setPhotoError("โหลดรูปตัวอย่างไม่สำเร็จ ลองถ่ายหรือเลือกรูปจากเครื่องแทน");
      }
    },
    [acceptPhoto],
  );

  const changeArea = useCallback(
    (next: string) => {
      if (next === areaId) return;
      const hadWork = state.phase !== "idle";
      clearJob();
      setAreaId(next);
      if (next) session.rememberArea(next);
      setPhotoNote(hadWork ? "เปลี่ยนเขตแล้ว ผลวิเคราะห์เดิมถูกล้าง กดวิเคราะห์อีกครั้งเพื่อใช้ข้อมูลของเขตใหม่" : null);
    },
    [areaId, clearJob, state.phase],
  );

  // ---------- Real location -> suggested area ----------
  const suggestion = useMemo(
    () => (geo.fix && areas && officesReady ? suggestArea(areas, offices, geo.fix) : null),
    [geo.fix, areas, offices, officesReady],
  );
  const areaIdRef = useRef(areaId);
  areaIdRef.current = areaId;
  const appliedFixRef = useRef<number | null>(null);
  useEffect(() => {
    if (!suggestion || !geo.fix || !urlReady || appliedFixRef.current === geo.fix.at) return;
    appliedFixRef.current = geo.fix.at;
    // A tap on the button always applies; a silent fix (permission already granted) only fills an empty choice.
    const explicit = geo.source === "user";
    if ((explicit || !areaIdRef.current) && suggestion.area.area_id !== areaIdRef.current) {
      changeArea(suggestion.area.area_id);
    }
  }, [suggestion, geo.fix, geo.source, urlReady, changeArea]);

  const analyze = useCallback(() => {
    if (!photo || !areaId) return;
    clearJob();
    setPhotoNote(null);
    void analysis.start({ blob: photo.blob, name: uploadName(photo.blob), areaId });
  }, [analysis, areaId, clearJob, photo]);

  const selectFromPhoto = useCallback((itemId: string) => {
    setSelectedItemId(itemId);
    requestAnimationFrame(() =>
      document.querySelector(cardSelector(itemId))?.scrollIntoView({ block: "center", behavior: smooth() }),
    );
  }, []);

  const selectFromCrop = useCallback((itemId: string) => {
    setSelectedItemId(itemId);
    setFocusRequest({ itemId, at: Date.now() });
  }, []);

  const selectFromList = useCallback((itemId: string) => {
    setSelectedItemId(itemId);
    requestAnimationFrame(() =>
      document.querySelector(cardSelector(itemId))?.scrollIntoView({ block: "center", behavior: smooth() }),
    );
  }, []);

  const patchItem = useCallback(
    async (itemId: string, patch: ItemPatch) => {
      if (!analysisId) return;
      setSelectedItemId(itemId);
      setItemBusy((current) => ({ ...current, [itemId]: true }));
      setItemErrors((current) => omit(current, itemId));
      try {
        const updated = await api.patchItem(analysisId, itemId, patch);
        analysis.updateItems((list) => list.map((item) => (item.item_id === itemId ? updated : item)));
        await refreshPlan(analysisId);
      } catch (error) {
        setItemErrors((current) => ({ ...current, [itemId]: `บันทึกไม่สำเร็จ: ${describeError(error, "save")}` }));
      } finally {
        setItemBusy((current) => omit(current, itemId));
      }
    },
    [analysis, analysisId, refreshPlan],
  );

  const onSetType = useCallback(
    (itemId: string, code: WasteCode) => void patchItem(itemId, { action: "set_type", waste_type_code: code }),
    [patchItem],
  );
  const onSetCondition = useCallback(
    (itemId: string, condition: Condition) => void patchItem(itemId, { action: "set_condition", condition }),
    [patchItem],
  );
  const onAnswer = useCallback(
    (itemId: string, question: Question, value: string) => {
      if (isWasteCode(value) && (question.key === "chemistry" || !isCondition(value))) {
        void patchItem(itemId, { action: "set_type", waste_type_code: value });
      } else if (isCondition(value)) {
        void patchItem(itemId, { action: "set_condition", condition: value });
      } else {
        setItemErrors((current) => ({ ...current, [itemId]: "ตัวเลือกนี้ยังบันทึกไม่ได้ ลองแก้ชนิดด้านล่างแทน" }));
      }
    },
    [patchItem],
  );

  // ---------- Manual item ----------
  const startDraw = useCallback(() => {
    if (!analysisId) return;
    setDraftError(null);
    setDraftTooSmall(false);
    setDraft((current) =>
      current && current.analysisId === analysisId
        ? current
        : { analysisId, clientUuid: uuidv4(), corner: null, bbox: null, wasteType: "" },
    );
    requestAnimationFrame(() =>
      document.getElementById("scan-step-photo")?.scrollIntoView({ block: "start", behavior: smooth() }),
    );
  }, [analysisId]);

  const onDrawTap = useCallback((point: { x: number; y: number }) => {
    setDraftTooSmall(false);
    setDraft((current) => {
      if (!current) return current;
      if (!current.corner || current.bbox) return { ...current, corner: point, bbox: null };
      const box = boxFromCorners(current.corner, point);
      if (!boxLargeEnough(box)) {
        setDraftTooSmall(true);
        return current;
      }
      return { ...current, bbox: box };
    });
  }, []);

  const cancelDraw = useCallback(() => {
    setDraft(null);
    setDraftError(null);
    setDraftTooSmall(false);
  }, []);

  const confirmDraw = useCallback(async () => {
    if (!draft?.bbox || !draft.wasteType || !analysisId || !state.statusPath) return;
    const input = { waste_type_code: draft.wasteType, bbox: draft.bbox };
    setDraftSaving(true);
    setDraftError(null);
    let lastError: unknown = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        // Same client UUID on every attempt: the PUT is idempotent, so a lost response never duplicates.
        const saved = await api.putManualItem(analysisId, draft.clientUuid, input);
        let canonical: Item[] | null = null;
        try {
          canonical = (await api.job(state.statusPath)).items;
        } catch {
          canonical = null;
        }
        analysis.updateItems((list) => {
          if (canonical) return canonical;
          return list.some((item) => item.item_id === saved.item_id)
            ? list.map((item) => (item.item_id === saved.item_id ? saved : item))
            : [...list, saved];
        });
        setDraft(null);
        setDraftSaving(false);
        setSelectedItemId(saved.item_id);
        void refreshPlan(analysisId);
        requestAnimationFrame(() =>
          document.querySelector(cardSelector(saved.item_id))?.scrollIntoView({ block: "center", behavior: smooth() }),
        );
        return;
      } catch (error) {
        lastError = error;
        if (!isNetworkError(error)) break;
        await sleep(700 * (attempt + 1));
      }
    }
    setDraftSaving(false);
    setDraftError(`บันทึกชิ้นที่เพิ่มไม่สำเร็จ: ${describeError(lastError, "save")}`);
  }, [analysis, analysisId, draft, refreshPlan, state.statusPath]);

  // ---------- Links ----------
  const exploreHref = areaId ? `/map?near=1&area=${encodeURIComponent(areaId)}` : "/map?near=1";
  const mapHref = areaId ? `/map?area=${encodeURIComponent(areaId)}` : "/map";
  const itemMapHref = useCallback(
    (itemId: string, pointId?: string) => {
      const params = new URLSearchParams({ analysis_id: analysisId ?? "", item_id: itemId });
      if (pointId) params.set("point", pointId);
      return `/map?${params.toString()}`;
    },
    [analysisId],
  );

  // ---------- Render ----------
  const scene = job?.scene_objects ?? [];
  const sceneCounts = scene.reduce<Record<string, number>>((counts, object) => {
    counts[object.object_code] = (counts[object.object_code] ?? 0) + 1;
    return counts;
  }, {});
  const sceneText = Object.entries(sceneCounts)
    .map(([code, count]) => `${SCENE_LABELS[code as keyof typeof SCENE_LABELS] ?? code} ${count}`)
    .join(" · ");

  const resultView = photo ? (
    <div className="photo-stage">
      {completed ? (
        <WasteOverlay
          photo={photo}
          items={items}
          numbers={numbers}
          labels={labels}
          selectedItemId={selectedItemId}
          onSelect={selectFromPhoto}
          focusRequest={focusRequest}
          drawMode={Boolean(draft)}
          draw={draft}
          onDrawTap={onDrawTap}
        />
      ) : (
        <figure className={`overlay${busy ? " is-scanning" : ""}`}>
          <div className="overlay__frame">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="overlay__photo" src={photo.url} alt="รูปที่เลือกไว้" width={photo.width} height={photo.height} />
          </div>
        </figure>
      )}
      {completed && sceneText && (
        <p className="scene-note">
          <Icon name="info" size={18} />
          <span>สิ่งที่เห็นในภาพแต่ไม่ใช่ขยะ: {sceneText}</span>
        </p>
      )}
      {completed &&
        (draft ? (
          <ManualAddPanel
            draft={draft}
            wasteTypes={wasteTypes}
            saving={draftSaving}
            error={draftError}
            tooSmall={draftTooSmall}
            onTypeChange={(code) => setDraft((current) => (current ? { ...current, wasteType: code } : current))}
            onConfirm={() => void confirmDraw()}
            onCancel={cancelDraw}
          />
        ) : (
          <ActionButton variant="secondary" block icon={<Icon name="plus" />} onClick={startDraw} data-testid="manual-add">
            เพิ่มชิ้นที่ตกหล่น
          </ActionButton>
        ))}
    </div>
  ) : null;

  return (
    <main id="main" className="home">
      <Hero
        onPhoto={onPhotoFile}
        mapHref={mapHref}
        exploreHref={exploreHref}
        mapCenter={PREVIEW_CENTER}
        cameraInputRef={cameraInputRef}
        browseInputRef={browseInputRef}
      />

      <div className={`workspace${completed ? " has-results" : ""}`}>
        <ScanCard
          areas={areas}
          areasError={areasError}
          onRetryAreas={loadAreas}
          areaId={areaId}
          onAreaChange={changeArea}
          ready={ready}
          photo={photo}
          photoError={photoError ?? restoreError}
          photoNote={photoNote}
          preparing={preparing}
          preparedNote={preparedNote}
          onBrowse={() => browseInputRef.current?.click()}
          onCamera={() => cameraInputRef.current?.click()}
          onDropFile={onPhotoFile}
          onClearPhoto={clearPhoto}
          samples={samples}
          onSample={(sample) => void onSample(sample)}
          analysis={state}
          elapsed={elapsed}
          itemCount={items.length}
          aiCount={aiCount}
          onAnalyze={analyze}
          onRetry={analyze}
          onRecheck={analysis.recheck}
          resultView={resultView}
          areaExtra={
            <div className="locate">
              <ActionButton
                variant="quiet"
                icon={<Icon name="locate" />}
                loading={geo.status === "asking"}
                disabled={busy}
                onClick={() => void geo.locate("user")}
                data-testid="locate"
              >
                {geo.fix ? "อัปเดตตำแหน่งปัจจุบัน" : "ใช้ตำแหน่งปัจจุบันเลือกเขต"}
              </ActionButton>
              {geo.fix && suggestion && (
                <LocationSuggestion
                  fix={geo.fix}
                  suggestion={suggestion}
                  selectedAreaId={areaId}
                  onUseArea={changeArea}
                  nearHref="/map?near=1"
                  disabled={busy}
                />
              )}
              <GeoProblem status={geo.status} />
            </div>
          }
          mapHref={mapHref}
        />

        {completed && job ? (
          <section className="results" id="results" aria-labelledby="results-title">
            <div className="results__head">
              <h2 id="results-title" className="results__title">
                {items.length ? `ผลการแยก ${items.length} ชิ้น` : "ไม่พบขยะในภาพนี้"}
              </h2>
              <p className="results__meta">
                AI พบ {aiCount} ชิ้น{userCount ? ` · ผู้ใช้เพิ่ม ${userCount} ชิ้น` : ""} · {districtName}
              </p>
            </div>

            {items.length === 0 && (
              <div className="empty card">
                <p className="empty__lead">
                  โมเดลไม่เห็นขยะในรูปนี้{sceneText ? ` (เห็น ${sceneText} ซึ่งเป็นวัตถุประกอบ)` : ""}
                </p>
                <p>ถ้ามีของที่จะทิ้งแต่ไม่ถูกจับ แตะ “เพิ่มชิ้นที่ตกหล่น” ใต้ภาพแล้ววาดกรอบเอง หรือถ่ายใหม่ให้เห็นของชัดขึ้น</p>
                <div className="empty__actions">
                  {!draft && (
                    <ActionButton variant="secondary" icon={<Icon name="plus" />} onClick={startDraw}>
                      เพิ่มชิ้นที่ตกหล่น
                    </ActionButton>
                  )}
                  <ActionButton variant="quiet" icon={<Icon name="camera" />} onClick={() => cameraInputRef.current?.click()}>
                    ถ่ายรูปใหม่
                  </ActionButton>
                </div>
              </div>
            )}

            {items.length > 0 && (
              <ol className="item-list">
                {items.map((item) => {
                  const inRecycling = recyclingIds.has(item.item_id);
                  const showFind =
                    item.guidance.kind === "dropoff" || (inRecycling && item.guidance.kind !== "no_guidance");
                  return (
                    <li key={item.item_id}>
                      <WasteItemCard
                        item={item}
                        number={numbers.get(item.item_id) ?? 0}
                        photo={photo}
                        selected={item.item_id === selectedItemId}
                        onSelect={setSelectedItemId}
                        onCropClick={selectFromCrop}
                        wasteTypes={wasteTypes}
                        originalType={originalTypes[item.item_id]}
                        busy={Boolean(itemBusy[item.item_id])}
                        error={itemErrors[item.item_id] ?? null}
                        onSetType={onSetType}
                        onSetCondition={onSetCondition}
                        onAnswer={onAnswer}
                        findHref={showFind ? itemMapHref(item.item_id) : null}
                        recyclingOnly={inRecycling && item.guidance.kind === "bin"}
                        onFindDropoff={setSelectedItemId}
                        office={office}
                        districtName={districtName}
                      />
                    </li>
                  );
                })}
              </ol>
            )}

            {plan ? (
              <PlanSummary
                plan={plan}
                numbers={numbers}
                labels={labels}
                itemsById={itemsById}
                districtName={districtName}
                mapHrefFor={itemMapHref}
                onSelectItem={selectFromList}
              />
            ) : planError ? (
              <div className="status status--error" role="alert">
                <Icon name="alert" />
                <div className="status__stack">
                  <p>โหลดแผนทิ้งรวมไม่สำเร็จ: {planError}</p>
                  <div className="status__actions">
                    <ActionButton
                      variant="quiet"
                      icon={<Icon name="refresh" />}
                      onClick={() => analysisId && void refreshPlan(analysisId)}
                    >
                      โหลดแผนอีกครั้ง
                    </ActionButton>
                  </div>
                </div>
              </div>
            ) : (
              items.length > 0 && <p className="results__loading">กำลังรวมแผนทิ้ง…</p>
            )}
          </section>
        ) : (
          <BinGuide />
        )}
      </div>
    </main>
  );
}
