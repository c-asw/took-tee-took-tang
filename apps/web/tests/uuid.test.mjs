import assert from "node:assert/strict";
import test from "node:test";
import { UUID_V4, uuidv4 } from "../lib/uuid.ts";

test("uuidv4 sets version 4 and the RFC 4122 variant", () => {
  const fixed = uuidv4((bytes) => bytes.fill(0xff));
  assert.equal(fixed, "ffffffff-ffff-4fff-bfff-ffffffffffff");
  const zero = uuidv4((bytes) => bytes.fill(0));
  assert.equal(zero, "00000000-0000-4000-8000-000000000000");
});

test("uuidv4 from crypto.getRandomValues is valid and unique", () => {
  const seen = new Set();
  for (let i = 0; i < 2000; i += 1) {
    const id = uuidv4();
    assert.match(id, UUID_V4);
    seen.add(id);
  }
  assert.equal(seen.size, 2000);
});
