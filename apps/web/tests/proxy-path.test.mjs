import assert from "node:assert/strict";
import test from "node:test";
import { toProxyPath, toUpstreamPath } from "../lib/proxy-path.ts";

test("status_url from BE gets /api exactly once", () => {
  assert.equal(toProxyPath("/v1/analyses/abc123"), "/api/v1/analyses/abc123");
  assert.equal(toProxyPath("/api/v1/analyses/abc123"), "/api/v1/analyses/abc123");
  assert.equal(toProxyPath("v1/analyses/abc123"), "/api/v1/analyses/abc123");
});

test("absolute status_url keeps only path and query", () => {
  assert.equal(toProxyPath("http://10.0.0.5:8000/v1/analyses/x?y=1"), "/api/v1/analyses/x?y=1");
});

test("proxy maps segments back to the BE path", () => {
  assert.equal(toUpstreamPath(["v1", "areas"]), "/v1/areas");
  assert.equal(toUpstreamPath(["health", "ready"]), "/health/ready");
  assert.equal(toUpstreamPath(["v1", "analyses", "a b"]), "/v1/analyses/a%20b");
});
