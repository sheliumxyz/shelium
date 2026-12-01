import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { REASONS, reasonsOf } from "./reasons";

test("reason bits mirror SheliumSealBook.sol exactly", () => {
  const sol = readFileSync(new URL("../../../contracts/src/SheliumSealBook.sol", import.meta.url), "utf8");
  const found = [...sol.matchAll(/uint256 public constant (R_[A-Z_]+) = 1 << (\d+);/g)].map((m) => [m[1], Number(m[2])]);
  assert.deepEqual(found, REASONS.map((r) => [r.name, r.bit]));
});

test("bits decode to sentences", () => {
  assert.deepEqual(reasonsOf((1n << 7n) | (1n << 8n)).map((r) => r.name), ["R_PROOF", "R_PRICE"]);
  assert.deepEqual(reasonsOf(0n), []);
});
