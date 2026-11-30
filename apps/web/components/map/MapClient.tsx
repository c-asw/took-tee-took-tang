"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ActionButton } from "@/components/ui/ActionButton";
import { Chip, ChipButton } from "@/components/ui/Chip";
import { Icon } from "@/components/ui/Icon";
import { Select } from "@/components/ui/Select";
import { api, describeError } from "@/lib/api";
import { GeoProblem } from "@/components/geo/GeoProblem";
import { COARSE_ACCURACY_M, formatAccuracy, useGeolocation, type GeoFix, type GeoStatus } from "@/components/geo/useGeolocation";
import {
  estimateDistrict,
  formatKm,
  haversineKm,
  nearestPoints,
  sameDistrict,
  searchKey,
  suggestArea,
  type DistrictGuess,
  type LatLng,
} from "@/lib/geo";
import { PinGlyph } from "./PinGlyph";
import { SOURCE_LABEL } from "./pins";
import { conditionLabel, registryMaterialFor, SHORT_WASTE_LABELS } from "@/lib/labels";
import {
  fromDropoff,
  fromOffice,
  fromOperator,
  fromRecycling,
  fromSite,
  mergePoints,
  telHref,
  type MapPoint,
} from "@/lib/points";
import { BIN_INFO } from "@/lib/labels";
import * as session from "@/lib/session";
import type { Area, DropoffsResponse, Item, Job, Office, Plan, Site } from "@/lib/types";
import { BangkokMap, type MapStatus } from "./BangkokMap";
import { MapPointCard } from "./MapPointCard";
import { SiteTools } from "@/components/ui/SiteTools";
import "@/styles/mappage.css";

type Mode = { kind: "loading" } | { kind: "explore" } | { kind: "item"; analysisId: string; itemId: string };
type Filter = "all" | "registry" | "demo" | "office";

/** Explore scope value for "points around me, any district". */
const NEAR = "near";
/** Demo points only make sense when a service area is this close to the person. */
const DEMO_AREA_RADIUS_KM = 10;

interface Section {
  key: Exclude<Filter, "all"> | "operator";
  title: string;
  note: string;
  points: MapPoint[];
  allowDirections: boolean;
}

const BANGKOK_CENTER: [number, number] = [100.523, 13.742];

function smooth(): ScrollBehavior {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
}

function withDistance(points: MapPoint[], from: LatLng | null): MapPoint[] {
  if (!from) return points;
  return points
    .map((point) => ({ ...point, distanceKm: haversineKm(from, point) }))
    .sort((a, b) => (a.distanceKm ?? 0) - (b.distanceKm ?? 0));
}

function matchesQuery(point: MapPoint, key: string) {
  return !key || searchKey(point.name).includes(key);
}

export function MapClient() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>({ kind: "loading" });
  const [urlArea, setUrlArea] = useState<string | null>(null);

  // Reference data
  const [areas, setAreas] = useState<Area[] | null>(null);
  const [sites, setSites] = useState<Site[] | null>(null);
  const [offices, setOffices] = useState<Office[] | null>(null);
  const [refError, setRefError] = useState<string | null>(null);

  // Explore
  const [areaId, setAreaId] = useState("");
  const [areaPicked, setAreaPicked] = useState(false);
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const geo = useGeolocation({ auto: true });
  const userLoc: LatLng | null = useMemo(() => (geo.fix ? { lat: geo.fix.lat, lng: geo.fix.lng } : null), [geo.fix]);

  // Item
  const [job, setJob] = useState<Job | null>(null);
  const [jobError, setJobError] = useState<string | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [phoneConfirmed, setPhoneConfirmed] = useState(false);

  // Shared
  const [dropoffs, setDropoffs] = useState<DropoffsResponse | null>(null);
  const [dropoffsError, setDropoffsError] = useState<string | null>(null);
  const [loadingPoints, setLoadingPoints] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [, setMapStatus] = useState<MapStatus>("loading");
  const [planReady, setPlanReady] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const cardRefs = useRef(new Map<string, HTMLElement>());
  const searchRef = useRef<HTMLInputElement>(null);
  const areaSelectRef = useRef<HTMLSelectElement>(null);

  const loadReference = useCallback(() => {
    setRefError(null);
    Promise.all([api.areas(), api.materialSites(), api.directory()])
      .then(([areaList, siteList, officeList]) => {
        setAreas(areaList);
        setSites(siteList);
        setOffices(officeList);
      })
      .catch((error) => setRefError(`โหลดทะเบียนจุดรับไม่สำเร็จ: ${describeError(error)}`));
  }, []);

  const { locate } = geo;
  const requestLocation = useCallback(() => {
    void locate("user").then((fix) => {
      if (fix) {
        // A tap on "my location" means: show what is around me.
        setAreaPicked(false);
        return;
      }
      requestAnimationFrame(() => areaSelectRef.current?.focus());
    });
  }, [locate]);

  // Mount: read the URL once (works with a statically prerendered page).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const analysisId = params.get("analysis_id");
    const itemId = params.get("item_id");
    setUrlArea(params.get("area"));
    // An area named in the link is a choice; a silent location fix must not replace it.
    if (params.get("area") && params.get("near") !== "1") setAreaPicked(true);
    setSelectedId(params.get("point"));
    const q = params.get("q") ?? "";
    setQuery(q);
    setDebounced(q.trim());
    if (analysisId && itemId) {
      setMode({ kind: "item", analysisId, itemId });
    } else {
      setMode({ kind: "explore" });
      if (params.get("near") === "1") requestLocation();
    }
    loadReference();
  }, [loadReference, requestLocation]);

  // ---------- Item mode: the job decides the area ----------
  useEffect(() => {
    if (mode.kind !== "item") return;
    let cancelled = false;
    setJobError(null);
    api
      .job(mode.analysisId)
      .then((loaded) => {
        if (cancelled) return;
        setJob(loaded);
        if (!loaded.items.some((entry) => entry.item_id === mode.itemId)) {
          setJobError("ไม่พบชิ้นนี้ในงานวิเคราะห์แล้ว อาจถูกแก้ไขหรือเป็นลิงก์เก่า");
        }
      })
      .catch((error) => !cancelled && setJobError(describeError(error)));
    api
      .plan(mode.analysisId)
      .then((loaded) => !cancelled && setPlan(loaded))
      .catch(() => !cancelled && setPlan(null))
      .finally(() => !cancelled && setPlanReady(true));
    return () => {
      cancelled = true;
    };
  }, [mode, reloadKey]);

  const item: Item | null =
    mode.kind === "item" ? job?.items.find((entry) => entry.item_id === mode.itemId) ?? null : null;
  const itemNumber = item && job ? job.items.indexOf(item) + 1 : 0;

  // ---------- Explore mode: pick the area ----------
  useEffect(() => {
    if (mode.kind !== "explore" || !areas || areaId) return;
    const known = (id: string | null) => (id && areas.some((area) => area.area_id === id) ? id : null);
    setAreaId(known(urlArea) ?? known(session.recallArea()) ?? areas[0]?.area_id ?? "");
  }, [mode, areas, areaId, urlArea]);

  // With a real location and no explicit pick on this page, list what is around the person, any district.
  useEffect(() => {
    if (mode.kind !== "explore" || !userLoc || areaPicked) return;
    setAreaId(NEAR);
  }, [mode, userLoc, areaPicked]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(query.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  const nearScope = mode.kind === "explore" && areaId === NEAR && Boolean(userLoc);
  const guess: DistrictGuess | null = useMemo(
    () => (userLoc && offices?.length ? estimateDistrict(offices, userLoc) : null),
    [userLoc, offices],
  );
  // Service area whose demo points are worth showing next to the person (their own, or one close by).
  const nearDemoArea = useMemo(() => {
    if (!nearScope || !areas || !userLoc) return null;
    const suggestion = suggestArea(areas, offices ?? [], userLoc);
    return suggestion && (suggestion.inServiceArea || suggestion.areaKm <= DEMO_AREA_RADIUS_KM) ? suggestion.area : null;
  }, [nearScope, areas, offices, userLoc]);

  const activeAreaId = mode.kind === "item" ? job?.area_id ?? "" : nearScope ? nearDemoArea?.area_id ?? "" : areaId === NEAR ? "" : areaId;
  const area = areas?.find((entry) => entry.area_id === activeAreaId) ?? null;

  // ---------- Drop-off query (strict BE matching) ----------
  const needsDropoffQuery = mode.kind === "explore" || (mode.kind === "item" && item?.guidance.kind === "dropoff");
  useEffect(() => {
    if (nearScope && !activeAreaId) {
      // Around the person but far from every demo area: registry and offices only.
      setDropoffs({ items: [], phone_battery_options: [] });
      setDropoffsError(null);
      setLoadingPoints(false);
      return;
    }
    if (!activeAreaId || !needsDropoffQuery) {
      setDropoffs(null);
      return;
    }
    const controller = new AbortController();
    // Never leave pins from a previous search on screen while the next one runs or after it fails.
    setDropoffs(null);
    setDropoffsError(null);
    setLoadingPoints(true);
    const request =
      mode.kind === "item"
        ? api.dropoffs(
            {
              area_id: activeAreaId,
              analysis_id: mode.analysisId,
              item_id: mode.itemId,
              phone_battery_confirmed: phoneConfirmed,
            },
            controller.signal,
          )
        : api.dropoffs({ area_id: activeAreaId, name: debounced || undefined }, controller.signal);
    request
      .then((response) => {
        if (!controller.signal.aborted) setDropoffs(response);
      })
      .catch((error) => {
        if (!controller.signal.aborted) setDropoffsError(describeError(error));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingPoints(false);
      });
    return () => controller.abort();
    // item identity is captured by mode + item guidance + condition
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeAreaId, nearScope, needsDropoffQuery, debounced, phoneConfirmed, reloadKey, mode, item?.condition, item?.waste_type_code]);

  // ---------- Sections ----------
  const districtOf = useCallback(
    (id: string) => areas?.find((entry) => entry.area_id === id)?.district_th,
    [areas],
  );

  const sections: Section[] = useMemo(() => {
    const key = searchKey(debounced);
    if (nearScope && userLoc) {
      const listed = (dropoffs?.items ?? []).map((point) => fromDropoff(point, districtOf(point.area_id)));
      const registry = nearestPoints(
        mergePoints([...listed.filter((point) => !point.isDemo), ...(sites ?? []).map(fromSite)]).filter((point) =>
          matchesQuery(point, key),
        ),
        userLoc,
        { radiusKm: 5, min: 3, max: 12 },
      );
      const demo = withDistance(mergePoints(listed.filter((point) => point.isDemo && matchesQuery(point, key))), userLoc);
      const officeRows = nearestPoints((offices ?? []).map(fromOffice).filter((point) => matchesQuery(point, key)), userLoc, {
        radiusKm: 0,
        min: 2,
        max: 2,
      });
      const all: Section[] = [
        {
          key: "registry",
          title: "จุดรับตามทะเบียนใกล้คุณ",
          note: "Greener Bangkok ทุกเขต ในรัศมี 5 กม. เรียงตามระยะทางแนวตรง ตรวจหมวดวัสดุที่รับก่อนนำไปส่ง",
          points: registry,
          allowDirections: true,
        },
        {
          key: "demo",
          title: nearDemoArea ? `จุดสาธิต · ${nearDemoArea.district_th}` : "จุดสาธิต",
          note: "ข้อมูลตัวอย่างสำหรับเดโม ไม่ใช่จุดรับจริง",
          points: demo,
          allowDirections: true,
        },
        {
          key: "office",
          title: "สำนักงานเขตที่ใกล้คุณ",
          note: "ช่องทางติดต่อสอบถาม ไม่ได้ยืนยันว่ารับขยะแต่ละชนิด",
          points: officeRows,
          allowDirections: true,
        },
      ];
      return all.filter((section) => (filter === "all" || section.key === filter) && section.points.length > 0);
    }
    if (!area) return [];
    if (mode.kind === "item") {
      if (!item) return [];
      const recyclingOptions = (plan?.recycling_options ?? []).filter((option) => option.item_ids.includes(item.item_id));
      const material = registryMaterialFor(item.waste_type_code);
      const recycling = item.guidance.kind === "no_guidance" || item.guidance.kind === "needs_answer"
        ? []
        : recyclingOptions.map((option) => {
            const site = sites?.find((entry) => entry.id === option.point_id);
            const matched = material ? (site ? site.materials_th.filter((entry) => entry === material) : [material]) : [];
            return fromRecycling(option, site, matched);
          });
      const listed = dropoffs?.items ?? [];
      // A registry site can be both a /v1/dropoffs match and a plan recycling option: one card for it.
      const registry = mergePoints([
        ...listed.filter((point) => !point.is_demo).map((point) => fromDropoff(point, districtOf(point.area_id))),
        ...recycling,
      ]);
      const demo = mergePoints(listed.filter((point) => point.is_demo).map((point) => fromDropoff(point, districtOf(point.area_id))));
      const operators = mergePoints(
        (dropoffs?.phone_battery_options ?? []).map((operator) => fromOperator(operator, districtOf(operator.area_id))),
      );
      return [
        {
          key: "registry" as const,
          title: "จุดรับตามทะเบียน",
          note: "เผยแพร่ตามทะเบียนของหน่วยงาน ตรวจเงื่อนไขกับจุดก่อนนำไปส่ง",
          points: withDistance(registry, userLoc),
          allowDirections: true,
        },
        {
          key: "operator" as const,
          title: "โครงการรับแบตโทรศัพท์ของผู้ให้บริการ",
          note: "แสดงเพราะคุณยืนยันว่าเป็นแบตโทรศัพท์ ตามเงื่อนไขที่ผู้ให้บริการเผยแพร่",
          points: withDistance(operators, userLoc),
          allowDirections: true,
        },
        {
          key: "demo" as const,
          title: "จุดสาธิต",
          note: "ข้อมูลตัวอย่างสำหรับเดโม ไม่ใช่จุดรับจริง",
          points: withDistance(demo, userLoc),
          allowDirections: true,
        },
      ].filter((section) => section.points.length > 0);
    }

    const listed = (dropoffs?.items ?? []).map((point) => fromDropoff(point, districtOf(point.area_id)));
    // The BE's browse list already contains the district's registry sites; merge them with /v1/material-sites.
    const registry = mergePoints([
      ...listed.filter((point) => !point.isDemo),
      ...(sites ?? []).filter((site) => sameDistrict(site.district_th, area.district_th)).map(fromSite),
    ]).filter((point) => matchesQuery(point, key));
    const demo = mergePoints(listed.filter((point) => point.isDemo && matchesQuery(point, key)));
    const officeRows = (offices ?? [])
      .filter((office) => sameDistrict(office.district_th, area.district_th))
      .map(fromOffice)
      .filter((point) => matchesQuery(point, key));
    const all: Section[] = [
      {
        key: "registry",
        title: "จุดรับตามทะเบียน Greener Bangkok",
        note: "เผยแพร่ตามทะเบียน ตรวจหมวดวัสดุที่รับก่อนนำไปส่ง",
        points: withDistance(registry, userLoc),
        allowDirections: true,
      },
      {
        key: "demo",
        title: "จุดสาธิต",
        note: "ข้อมูลตัวอย่างสำหรับเดโม ไม่ใช่จุดรับจริง",
        points: withDistance(demo, userLoc),
        allowDirections: true,
      },
      {
        key: "office",
        title: "สำนักงานเขต",
        note: "ช่องทางติดต่อสอบถาม ไม่ได้ยืนยันว่ารับขยะแต่ละชนิด",
        points: withDistance(officeRows, userLoc),
        allowDirections: true,
      },
    ];
    return all.filter((section) => (filter === "all" || section.key === filter) && section.points.length > 0);
  }, [area, debounced, mode, item, plan, sites, dropoffs, offices, districtOf, userLoc, filter, nearScope, nearDemoArea]);

  // Closest drop-off point on screen (district offices are contacts, so they are not suggested).
  const nearest = useMemo(() => {
    if (!userLoc) return null;
    let best: MapPoint | null = null;
    for (const section of sections) {
      if (section.key === "office") continue;
      for (const point of section.points) {
        const km = point.distanceKm ?? haversineKm(userLoc, point);
        if (!best || km < (best.distanceKm ?? Infinity)) best = { ...point, distanceKm: km };
      }
    }
    return best;
  }, [sections, userLoc]);

  const points = useMemo(() => {
    const seen = new Set<string>();
    return sections.flatMap((section) => section.points).filter((point) => !seen.has(point.id) && seen.add(point.id));
  }, [sections]);

  // Drop a selection that is no longer listed, so no stale directions remain.
  useEffect(() => {
    if (selectedId && !loadingPoints && dropoffs !== null && !points.some((point) => point.id === selectedId)) {
      setSelectedId(null);
    }
  }, [points, selectedId, loadingPoints, dropoffs]);

  // Keep the URL shareable without adding history entries.
  useEffect(() => {
    if (mode.kind === "loading") return;
    const params = new URLSearchParams();
    if (mode.kind === "item") {
      params.set("analysis_id", mode.analysisId);
      params.set("item_id", mode.itemId);
    } else {
      if (areaId === NEAR) params.set("near", "1");
      else if (areaId) params.set("area", areaId);
      if (debounced) params.set("q", debounced);
    }
    if (selectedId) params.set("point", selectedId);
    const href = `/map?${params.toString()}`;
    if (window.location.pathname + window.location.search !== href) {
      window.history.replaceState(window.history.state, "", href);
    }
  }, [mode, areaId, debounced, selectedId]);

  const selectFromMap = useCallback((id: string) => {
    setSelectedId(id);
    requestAnimationFrame(() => cardRefs.current.get(id)?.scrollIntoView({ block: "nearest", behavior: smooth() }));
  }, []);

  const selectFromList = useCallback((id: string) => {
    setSelectedId((current) => (current === id ? current : id));
  }, []);

  const showNearest = useCallback((id: string) => {
    setSelectedId(id);
    requestAnimationFrame(() => cardRefs.current.get(id)?.scrollIntoView({ block: "center", behavior: smooth() }));
  }, []);

  const homeArea = areaId === NEAR ? nearDemoArea?.area_id ?? "" : areaId;
  const homeHref =
    mode.kind === "item"
      ? `/?${new URLSearchParams({ ...(job ? { area: job.area_id } : {}), analysis: mode.analysisId, item: mode.itemId }).toString()}`
      : homeArea
        ? `/?area=${encodeURIComponent(homeArea)}`
        : "/";

  const goBack = useCallback(() => {
    if (session.recallHomeHref()) router.back();
    else router.push(homeHref);
  }, [router, homeHref]);

  const clearSearch = () => {
    setQuery("");
    setDebounced("");
    searchRef.current?.focus();
  };

  const fitKey = `${areaId}|${activeAreaId}|${points.map((point) => point.id).join(",")}|${geo.fix?.at ?? ""}`;
  const center: [number, number] =
    nearScope && userLoc ? [userLoc.lng, userLoc.lat] : area ? [area.centroid.lng, area.centroid.lat] : BANGKOK_CENTER;
  const areaMismatch = mode.kind === "item" && job && urlArea && urlArea !== job.area_id;
  // In item mode the job's district rules; say so when the person is standing somewhere else.
  const itemElsewhere =
    mode.kind === "item" && area && guess?.district && !sameDistrict(guess.district, area.district_th) ? guess.district : null;

  // ---------- Render ----------
  const mapFallback = (
    <div className="map-fallback" role="note">
      <Icon name="pin" size={28} />
      <p className="map-fallback__title">แสดงแผนที่บนอุปกรณ์นี้ไม่ได้</p>
      <p>เบราว์เซอร์นี้ไม่รองรับ WebGL หรือโหลดแผนที่ไม่สำเร็จ เลือกจุดจากรายการได้ตามปกติ และเปิดเส้นทางผ่าน Google Maps ได้</p>
    </div>
  );

  let emptyState: ReactNode = null;
  if (mode.kind === "item" && item && job && area && !loadingPoints && !dropoffsError) {
    const typeText = SHORT_WASTE_LABELS[item.waste_type_code];
    if (item.guidance.kind === "needs_answer") {
      emptyState = (
        <div className="map-empty card">
          <p className="map-empty__lead">ต้องตอบคำถามของชิ้นนี้ก่อน</p>
          <p>ระบบยังค้นจุดรับไม่ได้จนกว่าจะรู้ชนิดหรือสภาพ กลับไปตอบคำถามในการ์ดของชิ้นนี้</p>
          <ActionButton variant="primary" icon={<Icon name="arrow-left" />} onClick={goBack}>
            กลับไปตอบคำถาม
          </ActionButton>
        </div>
      );
    } else if (item.guidance.kind === "no_guidance") {
      emptyState = (
        <div className="map-empty card">
          <p className="map-empty__lead">ยังไม่มีปลายทางสำหรับ{typeText}</p>
          <p>ถ่ายฉลากให้ชัดหรือแก้ชนิดเมื่ออ่านฉลากได้ หรือโทรสอบถามสำนักงานเขต</p>
          <ActionButton variant="primary" icon={<Icon name="arrow-left" />} onClick={goBack}>
            กลับไปแก้ข้อมูลชิ้นนี้
          </ActionButton>
        </div>
      );
    } else if (item.guidance.kind === "bin" && item.guidance.bin_code && planReady && points.length === 0) {
      emptyState = (
        <div className="map-empty card">
          <p className="map-empty__lead">
            {typeText}ชิ้นนี้ทิ้งลง{BIN_INFO[item.guidance.bin_code].name}ได้เลย ไม่ต้องไปจุดรับ
          </p>
          <p>ทะเบียนใน{area.district_th}ไม่มีจุดรีไซเคิลที่ตรงกับชิ้นนี้</p>
          <ActionButton variant="primary" icon={<Icon name="arrow-left" />} onClick={goBack}>
            กลับไปผลวิเคราะห์
          </ActionButton>
        </div>
      );
    } else if (item.guidance.kind === "dropoff" && dropoffs !== null && points.length === 0) {
      const office = offices?.find((entry) => sameDistrict(entry.district_th, area.district_th));
      emptyState = (
        <div className="map-empty card" data-testid="no-dropoff">
          <p className="map-empty__lead">
            ไม่มีจุดรับที่ยืนยันรับ{typeText} สภาพ{conditionLabel(item.condition)} ใน{area.district_th}
          </p>
          <p>ถ้าชนิดหรือสภาพไม่ตรงกับของจริง กลับไปแก้แล้วค้นใหม่ได้ ระบบไม่แสดงจุดที่ไม่ได้ยืนยันว่ารับชิ้นนี้</p>
          <div className="map-empty__actions">
            <ActionButton variant="primary" icon={<Icon name="arrow-left" />} onClick={goBack}>
              กลับไปแก้ข้อมูลชิ้นนี้
            </ActionButton>
          </div>
          {office && (
            <p className="map-empty__contact">
              สอบถามช่องทางทิ้งกับ{office.name_th} (ช่องทางติดต่อ ไม่ได้ยืนยันว่ารับชิ้นนี้):{" "}
              {fromOffice(office).telephones?.map((phone) => (
                <a key={phone} className="phone" href={telHref(phone)}>
                  <Icon name="phone" size={16} />
                  <span className="num">{phone}</span>
                </a>
              ))}
            </p>
          )}
        </div>
      );
    }
  }

  const searchEmpty = mode.kind === "explore" && debounced && !loadingPoints && dropoffs !== null && points.length === 0;

  return (
    <main id="main" className="mappage">
      <div className="mappage__bar">
        <button type="button" className="back-button" onClick={goBack}>
          <Icon name="arrow-left" />
          <span>{mode.kind === "item" ? "กลับไปผลวิเคราะห์" : "กลับหน้าแรก"}</span>
        </button>
        <div className="mappage__bar-end">
          <Link href="/" className="brand brand--small" aria-label="ถูกที่ถูกทาง หน้าแรก">
            <span className="brand__mark" aria-hidden="true" />
            <span className="brand__name">ถูกที่ถูกทาง</span>
          </Link>
          <SiteTools compact align="end" />
        </div>
      </div>

      <section className="mappage__intro" aria-labelledby="map-title">
        {mode.kind === "item" ? (
          <>
            <h1 id="map-title" className="mappage__title">
              {item ? `จุดรับของชิ้นที่ ${itemNumber} · ${SHORT_WASTE_LABELS[item.waste_type_code]}` : "จุดรับของชิ้นนี้"}
            </h1>
            {item && area && (
              <div className="mappage__chips">
                <Chip tone="ink" icon={<Icon name="pin" />}>
                  {area.district_th} · ตามงานวิเคราะห์
                </Chip>
                <Chip>ชนิด: {SHORT_WASTE_LABELS[item.waste_type_code]}</Chip>
                <Chip tone={item.condition ? "plain" : "terra"}>สภาพ: {conditionLabel(item.condition)}</Chip>
                {item.origin === "user" && <Chip tone="terra">ผู้ใช้เพิ่ม</Chip>}
              </div>
            )}

            {areaMismatch && (
              <p className="status status--info">
                <Icon name="info" />
                <span>
                  ลิงก์นี้ระบุเขตอื่น แต่ชิ้นนี้วิเคราะห์ใน{area?.district_th ?? "เขตของงาน"} จึงแสดงเฉพาะจุดในเขตนั้น
                </span>
              </p>
            )}
            {item?.waste_type_code === "battery_lithium" && item.guidance.kind === "dropoff" && (
              <label className="confirm-toggle">
                <input
                  type="checkbox"
                  checked={phoneConfirmed}
                  onChange={(event) => setPhoneConfirmed(event.target.checked)}
                />
                <span>
                  <strong>แบตก้อนนี้มาจากโทรศัพท์มือถือ</strong>
                  <span className="confirm-toggle__hint">ยืนยันแล้วจะแสดงโครงการรับแบตโทรศัพท์ที่ตรงกับเขตและสภาพนี้เพิ่ม</span>
                </span>
              </label>
            )}
            {item && item.guidance.kind !== "needs_answer" && item.guidance.kind !== "no_guidance" && (
              <div className="explore-controls__row">
                <ActionButton
                  variant="secondary"
                  icon={<Icon name="locate" />}
                  loading={geo.status === "asking"}
                  onClick={requestLocation}
                  data-testid="locate"
                >
                  {geo.fix ? "อัปเดตระยะจากตำแหน่งของฉัน" : "เรียงตามระยะจากตำแหน่งของฉัน"}
                </ActionButton>
              </div>
            )}
            <GeoMessage status={geo.status} fix={geo.fix} guess={guess} context="item" areaName={area?.district_th ?? null} />
            {itemElsewhere && area && (
              <p className="status status--info" data-testid="elsewhere">
                <Icon name="info" />
                <span>
                  คุณอยู่แถวเขต{itemElsewhere} (โดยประมาณ) แต่ชิ้นนี้ใช้กฎจุดรับของ{area.district_th}ตามงานวิเคราะห์
                  ถ้าจะทิ้งแถวที่อยู่ตอนนี้ กลับไปเปลี่ยนเขตแล้ววิเคราะห์ใหม่
                </span>
              </p>
            )}
          </>
        ) : (
          <>
            <h1 id="map-title" className="mappage__title">
              แผนที่จุดรับใกล้คุณ
            </h1>
            <div className="explore-controls">
              <Select
                ref={areaSelectRef}
                label="เขต"
                data-testid="map-area"
                value={areaId}
                placeholder={areas ? "เลือกเขต" : "กำลังโหลดเขต…"}
                options={[
                  ...(userLoc ? [{ value: NEAR, label: "ใกล้ตำแหน่งของฉัน (ทุกเขต)" }] : []),
                  ...(areas ?? []).map((entry) => ({ value: entry.area_id, label: entry.district_th })),
                ]}
                disabled={!areas}
                onChange={(event) => {
                  const next = event.target.value;
                  setAreaPicked(next !== NEAR);
                  setAreaId(next);
                  if (next !== NEAR) session.rememberArea(next);
                }}
              />
              <div className="field">
                <label htmlFor="map-search" className="field__label">
                  ค้นจากชื่อจุด
                </label>
                <div className="search">
                  <Icon name="search" className="search__icon" />
                  <input
                    ref={searchRef}
                    id="map-search"
                    type="search"
                    className="input search__input"
                    data-testid="search"
                    placeholder="เช่น ร้านรับซื้อ, สำนักงานเขต"
                    value={query}
                    enterKeyHint="search"
                    onChange={(event) => setQuery(event.target.value)}
                  />
                  {query && (
                    <button type="button" className="search__clear" aria-label="ล้างคำค้นหา" onClick={clearSearch}>
                      <Icon name="close" size={18} />
                    </button>
                  )}
                </div>
              </div>
              <div className="explore-controls__row">
                <ActionButton
                  variant="secondary"
                  icon={<Icon name="locate" />}
                  loading={geo.status === "asking"}
                  onClick={requestLocation}
                  data-testid="locate"
                >
                  {geo.fix ? "อัปเดตตำแหน่งของฉัน" : "ใช้ตำแหน่งของฉัน"}
                </ActionButton>
              </div>
              <GeoMessage
                status={geo.status}
                fix={geo.fix}
                guess={guess}
                context={nearScope ? "near" : "area"}
                areaName={area?.district_th ?? null}
              />
              <div className="filters" role="group" aria-label="กรองชนิดจุด">
                {(
                  [
                    ["all", "ทั้งหมด"],
                    ["registry", "ตามทะเบียน"],
                    ["demo", "จุดสาธิต"],
                    ["office", "สำนักงานเขต"],
                  ] as [Filter, string][]
                ).map(([value, label]) => (
                  <ChipButton key={value} pressed={filter === value} onClick={() => setFilter(value)}>
                    {label}
                  </ChipButton>
                ))}
              </div>
            </div>
          </>
        )}
      </section>

      <div className="mappage__map">
        <BangkokMap
          mode="interactive"
          points={points}
          selectedId={selectedId}
          onSelect={selectFromMap}
          center={center}
          zoom={12.5}
          userLocation={userLoc}
          fitKey={fitKey}
          onStatus={setMapStatus}
          fallback={mapFallback}
          ariaLabel={nearScope ? "แผนที่จุดรับรอบตำแหน่งของคุณ" : `แผนที่จุดรับใน${area?.district_th ?? "กรุงเทพฯ"}`}
        />
      </div>

      <section className="mappage__list" aria-label="รายการจุดรับ" aria-busy={loadingPoints || undefined}>
        {(refError || jobError || dropoffsError) && (
          <div className="status status--error" role="alert" data-testid="region">
            <Icon name="alert" />
            <div className="status__stack">
              <p>{jobError ?? dropoffsError ?? refError}</p>
              <div className="status__actions">
                <ActionButton
                  variant="quiet"
                  icon={<Icon name="refresh" />}
                  onClick={() => {
                    if (refError) loadReference();
                    setReloadKey((value) => value + 1);
                  }}
                >
                  ลองอีกครั้ง
                </ActionButton>
                {jobError && (
                  <ActionButton variant="quiet" icon={<Icon name="arrow-left" />} onClick={goBack}>
                    กลับไปผลวิเคราะห์
                  </ActionButton>
                )}
              </div>
            </div>
          </div>
        )}

        {loadingPoints && <p className="mappage__loading" role="status">กำลังค้นจุดที่ตรงเงื่อนไข…</p>}

        {nearest && typeof nearest.distanceKm === "number" && !loadingPoints && (
          <div className="nearest card" data-testid="nearest" data-point-id={nearest.id}>
            <PinGlyph kind={nearest.pinKind} demo={nearest.isDemo} size={40} />
            <div className="nearest__body">
              <p className="nearest__label">
                {mode.kind === "item" ? "จุดที่รับชิ้นนี้และใกล้คุณที่สุด" : "จุดรับที่ใกล้คุณที่สุด"}
              </p>
              <p className="nearest__name">{nearest.name}</p>
              <p className="nearest__meta">
                {SOURCE_LABEL[nearest.source]} · ห่าง <span className="num">{formatKm(nearest.distanceKm)}</span> แนวตรง
                {nearest.materials?.length ? ` · รับ ${nearest.materials.join(" ")}` : ""}
              </p>
            </div>
            <ActionButton variant="primary" icon={<Icon name="pin" />} onClick={() => showNearest(nearest.id)} data-testid="show-nearest">
              ดูจุดนี้
            </ActionButton>
          </div>
        )}

        {searchEmpty && (
          <div className="map-empty card" role="status">
            <p className="map-empty__lead">
              ไม่พบจุดชื่อ “{debounced}” {nearScope ? "รอบตัวคุณ" : `ใน${area?.district_th ?? "เขตนี้"}`}
            </p>
            <p>ลองคำที่สั้นลง หรือล้างคำค้นเพื่อดูทุกจุดอีกครั้ง</p>
            <ActionButton variant="primary" icon={<Icon name="close" />} onClick={clearSearch} data-testid="clear-search">
              ล้างการค้นหา
            </ActionButton>
          </div>
        )}

        {emptyState}

        {sections.map((section) => (
          <section key={section.key} className={`point-section point-section--${section.key}`} aria-labelledby={`sec-${section.key}`}>
            <div className="point-section__head">
              <h2 id={`sec-${section.key}`} className="point-section__title">
                {section.title} <span className="num point-section__count">{section.points.length}</span>
              </h2>
              <p className="point-section__note">{section.note}</p>
            </div>
            <ul className="point-list">
              {section.points.map((point) => (
                <li key={point.id}>
                  <MapPointCard
                    ref={(el) => {
                      if (el) cardRefs.current.set(point.id, el);
                      else cardRefs.current.delete(point.id);
                    }}
                    point={point}
                    selected={point.id === selectedId}
                    onSelect={selectFromList}
                    allowDirections={section.allowDirections}
                  />
                </li>
              ))}
            </ul>
          </section>
        ))}

        <p className="mappage__credit">
          แผนที่ © OpenStreetMap contributors · Protomaps · ทะเบียนจุดรับจาก Greener Bangkok และแผนที่กรุงเทพมหานคร ตามวันที่ดึงข้อมูล
        </p>
      </section>
    </main>
  );
}

function GeoMessage({
  status,
  fix,
  guess,
  context,
  areaName,
}: {
  status: GeoStatus;
  fix: GeoFix | null;
  guess: DistrictGuess | null;
  context: "near" | "area" | "item";
  areaName: string | null;
}) {
  if (fix && (status === "granted" || status === "asking")) {
    const where = guess
      ? guess.district
        ? `คุณอยู่แถวเขต${guess.district} (โดยประมาณ จากสำนักงานเขตที่ใกล้ที่สุด)`
        : "ตำแหน่งของคุณอยู่นอกกรุงเทพฯ"
      : "ได้ตำแหน่งของคุณแล้ว";
    const listing =
      context === "near"
        ? "แสดงจุดรอบตัวคุณทุกเขต"
        : context === "item"
          ? `เรียงจุดที่รับชิ้นนี้ใน${areaName ?? "เขตของงาน"}ตามระยะจากคุณ`
          : `เรียงจุดใน${areaName ?? "เขตที่เลือก"}ตามระยะจากคุณ`;
    return (
      <p className="geo-note" role="status" data-testid="location-note">
        <Icon name="locate" size={18} />
        <span>
          {where} · {listing}
          <span className="geo-note__meta">
            {" "}
            · ความแม่นยำ <span className="num">{formatAccuracy(fix.accuracy)}</span>
            {fix.accuracy > COARSE_ACCURACY_M ? " ตำแหน่งอาจคลาดเคลื่อน เลือกเขตเองได้" : ""}
          </span>
        </span>
      </p>
    );
  }
  return <GeoProblem status={status} />;
}
