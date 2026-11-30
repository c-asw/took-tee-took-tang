// Pure helpers shared by the browser client and tests. No imports, so Node can load this file directly.

export const API_PREFIX = "/api";

/**
 * BE returns status_url as "/v1/analyses/{id}". The browser talks to the web origin only,
 * so prefix "/api" exactly once. Absolute URLs keep only their path and query.
 */
export function toProxyPath(statusUrl: string): string {
  let path = statusUrl.trim();
  if (/^https?:\/\//i.test(path)) {
    const url = new URL(path);
    path = url.pathname + url.search;
  }
  if (!path.startsWith("/")) path = `/${path}`;
  if (path === API_PREFIX || path.startsWith(`${API_PREFIX}/`)) return path;
  return `${API_PREFIX}${path}`;
}

/** Maps a proxied request path back to the BE path: "/api/v1/areas" -> "/v1/areas". */
export function toUpstreamPath(segments: string[]): string {
  return `/${segments.map((segment) => encodeURIComponent(segment)).join("/")}`;
}
