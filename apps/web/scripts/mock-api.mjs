#!/usr/bin/env node
// FE TEST DOUBLE ONLY. Never used by the app at runtime and never a source of predictions on stage.
// Implements contracts/openapi.yaml so the web UI can be exercised before the real BE is reachable.
// It ignores image pixels and file names entirely and returns a fixed synthetic item set.
//
//   node scripts/mock-api.mjs                 # listens on 127.0.0.1:8010
//   MOCK_PORT=8010 MOCK_DELAY_MS=2500 node scripts/mock-api.mjs
//   MOCK_FAIL=1          every job fails (retryable)        MOCK_EMPTY=1  jobs complete with no items
//   MOCK_DROP_FIRST_PUT=1  first PUT per client UUID commits, then the socket is destroyed (lost response)
//   MOCK_MODEL_DOWN=1    /health/ready reports model_available=false and jobs fail

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const refDir = process.env.MOCK_REFERENCE_DIR || path.resolve(here, "../../../services/api/reference");
const readJson = (name) => JSON.parse(fs.readFileSync(path.join(refDir, name), "utf8"));

const areas = readJson("service-areas.json");
const wasteNames = readJson("waste-types.json");
const demo = readJson("demo-dropoffs.json");
const ais = readJson("ais-phone-battery.json");
const bma = readJson("bma-offices.json");
const greener = readJson("greener-materials.json");

const offices = bma.points.map(([district_th, name_th, lat, lng, telephone], index) => ({
  id: `bma-${index + 1}`,
  name_th,
  district_th,
  lat,
  lng,
  telephone,
  source_url: bma.source,
  type: "district_office",
}));
const sites = greener.points.map(([id, district_th, name_th, lat, lng, project, materials_th]) => ({
  id,
  name_th,
  district_th,
  lat,
  lng,
  materials_th,
  project,
  source_url: greener.source_url,
  type: "material_site",
}));

const PORT = Number(process.env.MOCK_PORT || 8010);
const DELAY = Number(process.env.MOCK_DELAY_MS || 2500);
const flag = (name) => process.env[name] === "1";
const MAX_BYTES = 10 * 1024 * 1024;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CONDITIONS = ["normal", "swollen", "broken", "clean_dry", "soiled"];

const jobs = new Map();
const droppedOnce = new Set();
let seq = 0;
/** What the last POST /v1/analyses carried. Read by scripts/upload-check.mjs from GET /__mock/last-upload. */
let lastUpload = null;

const normDistrict = (value) => String(value).trim().replace(/^เขต\s*/, "");
const areaById = (id) => areas.find((area) => area.area_id === id);

function question(type) {
  if (type === "battery_unknown") {
    return {
      key: "chemistry",
      text_th: "ถ่านก้อนนี้เป็นชนิดไหน ดูจากฉลากบนตัวถ่าน",
      choices: [
        { value: "battery_alkaline", label_th: "อัลคาไลน์ (ใช้ครั้งเดียว)" },
        { value: "battery_rechargeable", label_th: "ถ่านชาร์จ (Ni-MH)" },
        { value: "battery_lithium", label_th: "ลิเธียม" },
        { value: "battery_other_unknown", label_th: "ชนิดอื่น / อ่านฉลากไม่ออก" },
      ],
    };
  }
  if (type === "battery_lithium" || type === "mobile_phone") {
    return {
      key: "condition",
      text_th: "สภาพตอนนี้เป็นอย่างไร",
      choices: [
        { value: "normal", label_th: "ปกติ" },
        { value: "swollen", label_th: "บวม" },
        { value: "broken", label_th: "แตกหรือรั่ว" },
      ],
    };
  }
  if (type === "plastic_bag") {
    return {
      key: "condition",
      text_th: "ถุงสะอาดและแห้งไหม",
      choices: [
        { value: "clean_dry", label_th: "สะอาดและแห้ง" },
        { value: "soiled", label_th: "เปื้อนอาหาร" },
      ],
    };
  }
  if (type === "light_bulb") {
    return {
      key: "condition",
      text_th: "หลอดไฟแตกไหม",
      choices: [
        { value: "normal", label_th: "ไม่แตก" },
        { value: "broken", label_th: "แตก" },
      ],
    };
  }
  return null;
}

function guidanceFor(item) {
  const t = item.waste_type_code;
  if (t === "food_waste" || t === "fruit_peel") return { kind: "bin", bin_code: "green", question: null };
  if (t === "plastic_bottle" || t === "aluminum_can") return { kind: "bin", bin_code: "yellow", question: null };
  if (t === "snack_wrapper") return { kind: "bin", bin_code: "blue", question: null };
  if (t === "battery_other_unknown") return { kind: "no_guidance", bin_code: null, question: null };
  const q = question(t);
  if (q && q.key === "chemistry") return { kind: "needs_answer", bin_code: null, question: q };
  if (q && item.condition === null) return { kind: "needs_answer", bin_code: null, question: q };
  if (t === "plastic_bag" && item.condition === "soiled") return { kind: "bin", bin_code: "blue", question: null };
  return { kind: "dropoff", bin_code: null, question: null };
}

function finalize(item) {
  const guidance = guidanceFor(item);
  return { ...item, question: guidance.question, guidance };
}

function syntheticItems(analysisId) {
  const base = [
    { waste_type_code: "fruit_peel", bbox: [0.06, 0.52, 0.4, 0.93] },
    { waste_type_code: "plastic_bottle", bbox: [0.55, 0.1, 0.8, 0.62] },
    { waste_type_code: "battery_unknown", bbox: [0.44, 0.7, 0.6, 0.86] },
    { waste_type_code: "battery_lithium", bbox: [0.66, 0.68, 0.94, 0.95] },
  ];
  return base.map((entry, index) =>
    finalize({
      item_id: `${analysisId}-i${index + 1}`,
      waste_type_code: entry.waste_type_code,
      condition: null,
      bbox: entry.bbox,
      origin: "model",
    }),
  );
}

function accepts(point, type, condition) {
  return point.accepts.some(
    (rule) => rule.waste_type_code === type && (condition === null || rule.conditions.includes(condition)),
  );
}

function strictPoints(areaId, type, condition) {
  if (!type) return demo.filter((point) => point.area_id === areaId);
  return demo.filter((point) => point.area_id === areaId && accepts(point, type, condition ?? "normal"));
}

function toPoint(point) {
  return {
    point_id: point.point_id,
    name_th: point.name_th,
    area_id: point.area_id,
    lat: point.lat,
    lng: point.lng,
    is_demo: point.is_demo,
    pin_type: point.pin_type,
  };
}

function recyclingFor(job) {
  const area = areaById(job.area_id);
  const district = normDistrict(area.district_th);
  const options = new Map();
  for (const item of job.items) {
    const material =
      item.waste_type_code === "plastic_bottle" ? "พลาสติก" : item.waste_type_code === "aluminum_can" ? "โลหะ" : null;
    if (!material) continue;
    const matches = sites.filter((site) => normDistrict(site.district_th) === district && site.materials_th.includes(material));
    for (const site of matches.slice(0, 3)) {
      const existing = options.get(site.id) ?? {
        point_id: site.id,
        name_th: site.name_th,
        item_ids: [],
        lat: site.lat,
        lng: site.lng,
        project: site.project,
        source_url: site.source_url,
      };
      existing.item_ids.push(item.item_id);
      options.set(site.id, existing);
    }
  }
  return [...options.values()];
}

function planFor(job) {
  const bins = new Map();
  const stops = new Map();
  const needs = [];
  const unmatched = [];
  for (const item of job.items) {
    const g = item.guidance;
    if (g.kind === "bin" && g.bin_code) {
      const entry = bins.get(g.bin_code) ?? { bin_code: g.bin_code, item_ids: [] };
      entry.item_ids.push(item.item_id);
      bins.set(g.bin_code, entry);
    } else if (g.kind === "needs_answer") {
      needs.push(item.item_id);
    } else if (g.kind === "dropoff") {
      const point = strictPoints(job.area_id, item.waste_type_code, item.condition)[0];
      if (!point) {
        unmatched.push(item.item_id);
        continue;
      }
      const stop = stops.get(point.point_id) ?? { point_id: point.point_id, name_th: point.name_th, item_ids: [] };
      stop.item_ids.push(item.item_id);
      stops.set(point.point_id, stop);
    }
  }
  return {
    stops: [...stops.values()],
    bins: [...bins.values()],
    needs_answer: needs,
    unmatched,
    recycling_options: recyclingFor(job),
  };
}

function send(res, status, body) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
}

const readBody = (req) =>
  new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });

function parseMultipart(buffer, contentType) {
  const match = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType || "");
  if (!match) return null;
  const boundary = Buffer.from(`--${match[1] || match[2]}`);
  const parts = {};
  let start = buffer.indexOf(boundary);
  while (start !== -1) {
    const next = buffer.indexOf(boundary, start + boundary.length);
    if (next === -1) break;
    const part = buffer.subarray(start + boundary.length + 2, next - 2);
    const split = part.indexOf("\r\n\r\n");
    if (split !== -1) {
      const head = part.subarray(0, split).toString("utf8");
      const name = /name="([^"]+)"/i.exec(head)?.[1];
      const filename = /filename="([^"]*)"/i.exec(head)?.[1];
      const data = part.subarray(split + 4);
      if (name) parts[name] = { data, filename, head };
    }
    start = next;
  }
  return parts;
}

function schedule(job) {
  setTimeout(() => {
    if (job.status === "queued") job.status = "processing";
  }, Math.min(600, DELAY / 3));
  setTimeout(() => {
    if (flag("MOCK_FAIL") || flag("MOCK_MODEL_DOWN")) {
      job.status = "failed";
      job.error = {
        message: "โมเดลวิเคราะห์ภาพไม่ตอบสนอง",
        retryable: true,
        detail: "mock: model unavailable",
      };
      return;
    }
    job.status = "completed";
    job.items = flag("MOCK_EMPTY") ? [] : syntheticItems(job.analysis_id);
    job.scene_objects = flag("MOCK_EMPTY")
      ? [{ object_code: "plate", bbox: [0.18, 0.3, 0.82, 0.86] }]
      : [{ object_code: "plate", bbox: [0.02, 0.45, 0.48, 0.98] }];
  }, DELAY);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const parts = url.pathname.split("/").filter(Boolean);
  const started = Date.now();
  res.on("finish", () => console.log(`${req.method} ${url.pathname}${url.search} -> ${res.statusCode} ${Date.now() - started}ms`));
  try {
    if (req.method === "GET" && url.pathname === "/health/ready") {
      return send(res, 200, {
        ready: true,
        search_available: true,
        model_available: !flag("MOCK_MODEL_DOWN"),
        model: "mock-test-double",
      });
    }
    if (req.method === "GET" && url.pathname === "/__mock/last-upload") return send(res, 200, lastUpload ?? {});
    if (req.method === "GET" && url.pathname === "/v1/areas") return send(res, 200, { items: areas });
    if (req.method === "GET" && url.pathname === "/v1/waste-types") {
      return send(res, 200, {
        items: Object.entries(wasteNames).map(([waste_type_code, name_th]) => ({ waste_type_code, name_th })),
      });
    }
    if (req.method === "GET" && url.pathname === "/v1/directory") return send(res, 200, { points: offices });
    if (req.method === "GET" && url.pathname === "/v1/material-sites") return send(res, 200, { points: sites });

    if (req.method === "POST" && url.pathname === "/v1/analyses") {
      const body = await readBody(req);
      if (body.length > MAX_BYTES + 64 * 1024) return send(res, 413, { detail: "image exceeds 10 MiB" });
      const form = parseMultipart(body, req.headers["content-type"]);
      if (!form || !form.image || !form.area_id) return send(res, 422, { detail: "image and area_id are required" });
      const areaId = form.area_id.data.toString("utf8").trim();
      if (!areaById(areaId)) return send(res, 422, { detail: `unknown area_id ${areaId}` });
      const bytes = form.image.data;
      const isPng = bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a";
      const isImage = (bytes[0] === 0xff && bytes[1] === 0xd8) || isPng;
      if (!isImage) return send(res, 400, { detail: "not a JPEG or PNG image" });
      lastUpload = {
        type: isPng ? "png" : "jpeg",
        width: isPng ? bytes.readUInt32BE(16) : null,
        height: isPng ? bytes.readUInt32BE(20) : null,
        bytes: bytes.length,
        filename: form.image.filename ?? null,
        contentType: /content-type:\s*([^\r\n]+)/i.exec(form.image.head)?.[1] ?? null,
      };
      const id = `mock${Date.now().toString(36)}${(seq++).toString(36)}`;
      const job = { analysis_id: id, status: "queued", items: [], area_id: areaId, scene_objects: [] };
      jobs.set(id, job);
      schedule(job);
      return send(res, 202, { analysis_id: id, status_url: `/v1/analyses/${id}` });
    }

    if (parts[0] === "v1" && parts[1] === "analyses" && parts[2]) {
      const job = jobs.get(decodeURIComponent(parts[2]));
      if (!job) return send(res, 404, { detail: "unknown analysis" });
      if (req.method === "GET" && parts.length === 3) return send(res, 200, job);
      if (req.method === "GET" && parts[3] === "plan") return send(res, 200, planFor(job));
      if (req.method === "PATCH" && parts[3] === "items" && parts[4]) {
        const item = job.items.find((entry) => entry.item_id === decodeURIComponent(parts[4]));
        if (!item) return send(res, 404, { detail: "unknown item" });
        const patch = JSON.parse((await readBody(req)).toString("utf8") || "{}");
        if (patch.action === "set_type" && wasteNames[patch.waste_type_code]) {
          item.waste_type_code = patch.waste_type_code;
          item.condition = null;
        } else if (patch.action === "set_condition" && CONDITIONS.includes(patch.condition)) {
          item.condition = patch.condition;
        } else {
          return send(res, 422, { detail: "invalid patch" });
        }
        Object.assign(item, finalize(item));
        return send(res, 200, item);
      }
      if (req.method === "PUT" && parts[3] === "manual-items" && parts[4]) {
        const uuid = decodeURIComponent(parts[4]);
        if (!UUID_RE.test(uuid)) return send(res, 422, { detail: "client_uuid must be a UUID v4" });
        if (job.status !== "completed") return send(res, 409, { detail: "analysis is not completed" });
        const input = JSON.parse((await readBody(req)).toString("utf8") || "{}");
        const bbox = input.bbox;
        const validBox =
          Array.isArray(bbox) &&
          bbox.length === 4 &&
          bbox.every((value) => typeof value === "number" && value >= 0 && value <= 1) &&
          bbox[2] > bbox[0] &&
          bbox[3] > bbox[1];
        if (!wasteNames[input.waste_type_code] || !validBox) return send(res, 422, { detail: "invalid waste type or bbox" });
        const itemId = `user-${uuid}`;
        let item = job.items.find((entry) => entry.item_id === itemId);
        if (!item) {
          item = { item_id: itemId, origin: "user", condition: null };
          job.items.push(item);
        }
        item.waste_type_code = input.waste_type_code;
        item.bbox = bbox;
        Object.assign(item, finalize(item));
        if (flag("MOCK_DROP_FIRST_PUT") && !droppedOnce.has(uuid)) {
          droppedOnce.add(uuid);
          console.log(`PUT ${uuid}: committed, dropping response on purpose`);
          req.socket.destroy();
          return;
        }
        return send(res, 200, item);
      }
    }

    if (req.method === "GET" && url.pathname === "/v1/dropoffs") {
      const areaId = url.searchParams.get("area_id");
      if (!areaId || !areaById(areaId)) return send(res, 422, { detail: "area_id is required" });
      let type = url.searchParams.get("waste_type_code");
      let condition = url.searchParams.get("condition");
      const analysisId = url.searchParams.get("analysis_id");
      const itemId = url.searchParams.get("item_id");
      if (analysisId && itemId) {
        const job = jobs.get(analysisId);
        const item = job?.items.find((entry) => entry.item_id === itemId);
        if (!item) return send(res, 404, { detail: "unknown analysis/item" });
        type = item.waste_type_code;
        condition = item.condition;
        if (item.guidance.kind !== "dropoff") return send(res, 200, { items: [], phone_battery_options: [] });
      }
      const name = (url.searchParams.get("name") || "").trim();
      let points = strictPoints(areaId, type, condition).map(toPoint);
      if (name) points = points.filter((point) => point.name_th.includes(name));
      const confirmed = url.searchParams.get("phone_battery_confirmed") === "true";
      const phone =
        confirmed && type === "battery_lithium" && ais.area_id === areaId && ais.conditions.includes(condition ?? "")
          ? [
              {
                point_id: ais.point_id,
                name_th: ais.name_th,
                area_id: ais.area_id,
                lat: ais.lat,
                lng: ais.lng,
                is_demo: ais.is_demo,
                pin_type: ais.pin_type,
                address_th: ais.address_th,
                source_url: ais.source_url,
                policy_url: ais.policy_url,
                note_th: ais.note_th,
                opening_hours_th: ais.opening_hours_th,
              },
            ]
          : [];
      return send(res, 200, { items: points, phone_battery_options: phone });
    }

    return send(res, 404, { detail: "not found" });
  } catch (error) {
    console.error(error);
    return send(res, 500, { detail: "mock error" });
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`mock API (FE test double) on http://127.0.0.1:${PORT} reading ${refDir}`);
});
