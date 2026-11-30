// Same-origin runtime proxy: /api/<path>?<query>  ->  ${BE_ORIGIN}/<path>?<query>
// BE_ORIGIN is read per request from the runtime environment (compose sets http://api:8000).
// Method, query string, body bytes (multipart boundary included) and HTTP status pass through unchanged.
import type { NextRequest } from "next/server";
import { toUpstreamPath } from "@/lib/proxy-path";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const DEFAULT_BE_ORIGIN = "http://127.0.0.1:8000";

const HOP_BY_HOP = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
  "host",
  "content-length",
  "accept-encoding",
]);

// fetch() decodes compressed bodies, so encoding/length headers from upstream no longer match.
const DROP_FROM_RESPONSE = new Set([...HOP_BY_HOP, "content-encoding"]);

function beOrigin(): string {
  return (process.env.BE_ORIGIN || DEFAULT_BE_ORIGIN).replace(/\/+$/, "");
}

function jsonError(status: number, detail: string) {
  return Response.json({ detail }, { status, headers: { "cache-control": "no-store" } });
}

// Only the contract's surface is reachable through the web origin (no /docs, /openapi.json, etc.).
const ALLOWED_ROOTS = new Set(["v1", "health"]);

async function proxy(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  if (!path.length || !ALLOWED_ROOTS.has(path[0])) return jsonError(404, "Not found");
  const target = `${beOrigin()}${toUpstreamPath(path)}${request.nextUrl.search}`;

  const headers = new Headers();
  request.headers.forEach((value, key) => {
    if (!HOP_BY_HOP.has(key.toLowerCase())) headers.set(key, value);
  });
  headers.set("x-forwarded-host", request.headers.get("host") ?? "");
  headers.set("x-forwarded-proto", request.nextUrl.protocol.replace(":", ""));

  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  const body = hasBody ? await request.arrayBuffer() : undefined;

  let upstream: Response;
  try {
    upstream = await fetch(target, {
      method: request.method,
      headers,
      body,
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(120_000),
    });
  } catch (error) {
    const timedOut = error instanceof DOMException && error.name === "TimeoutError";
    return timedOut
      ? jsonError(504, "BE did not respond in time")
      : jsonError(502, "BE is unreachable from the web server");
  }

  const responseHeaders = new Headers();
  upstream.headers.forEach((value, key) => {
    if (!DROP_FROM_RESPONSE.has(key.toLowerCase())) responseHeaders.set(key, value);
  });
  if (!responseHeaders.has("cache-control")) responseHeaders.set("cache-control", "no-store");

  return new Response(request.method === "HEAD" ? null : upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: responseHeaders,
  });
}

export {
  proxy as GET,
  proxy as POST,
  proxy as PUT,
  proxy as PATCH,
  proxy as DELETE,
  proxy as HEAD,
  proxy as OPTIONS,
};
