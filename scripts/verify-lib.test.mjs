import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { EXPECTED, encodeArgs, expectedRuntime, verifyDeployment } from "./verify-lib.mjs";

const A = (n) => `0x${n.toString(16).padStart(40, "0")}`;
const BOOK = A(0x1d3);
const TX1 = `0x${"ab".repeat(32)}`;
const ART = JSON.parse(readFileSync(new URL("../src/lib/contracts/artifacts.json", import.meta.url), "utf8")).contracts;
const C = ART.SheliumSealBook;
const W = (v) => `0x${BigInt(v).toString(16).padStart(64, "0")}`;

function chain(over = {}) {
  const codes = { [BOOK]: expectedRuntime(ART), ...over.codes };
  const txs = { [TX1]: { input: over.input ?? C.creation + encodeArgs(), to: over.to ?? null, created: over.created ?? BOOK, status: over.status ?? "0x1" } };
  return async (method, params) => {
    if (method === "eth_chainId") return over.chainId ?? "0x1863d";
    if (method === "eth_getCode") return codes[params[0]] ?? "0x";
    if (method === "eth_call") {
      const d = params[0].data;
      if (d === "0xec342ad0") return W(over.base ?? EXPECTED.base);
      if (d === "0x9c579839") return W(EXPECTED.quote);
      if (d === "0x62308e85") return W(EXPECTED.poolManager);
      return W(1);
    }
    if (method === "eth_getTransactionByHash") return txs[params[0]] ? { input: txs[params[0]].input, to: txs[params[0]].to } : null;
    if (method === "eth_getTransactionReceipt") return txs[params[0]] ? { status: txs[params[0]].status, contractAddress: txs[params[0]].created } : null;
    throw new Error(method);
  };
}
const run = (over = {}, args = {}) => verifyDeployment({ book: BOOK, bookTx: TX1, rpc: chain(over), ART, ...args });

test("the four immutables are known by name and filled in", () => {
  assert.deepEqual([...new Set(C.immutables.map((i) => i.name))].sort(), ["BASE", "BASE_IS_WRAPPED_NATIVE", "POOL_MANAGER", "QUOTE"]);
  const filled = expectedRuntime(ART);
  assert.equal(filled.length, C.runtime.length);
  assert.ok(filled.includes(EXPECTED.base.slice(2)));
  assert.ok(filled.includes(EXPECTED.poolManager.slice(2)));
});

test("a faithful deployment matches", async () => {
  const r = await run();
  assert.equal(r.ok, true, r.lines.join("\n"));
  assert.equal(r.lines.filter((l) => l.startsWith("OK")).length, 4);
});

test("wrong chain, wrong code, wrong settings, wrong tx or no tx fail", async () => {
  assert.equal((await run({ chainId: "0x1237" })).ok, false);
  assert.equal((await run({ codes: { [BOOK]: "0x6000" } })).ok, false);
  assert.equal((await run({ codes: { [BOOK]: expectedRuntime(ART, { ...EXPECTED, quote: A(7) }) } })).ok, false);
  assert.equal((await run({ base: A(8) })).ok, false);
  assert.equal((await run({ input: C.creation + encodeArgs({ ...EXPECTED, baseIsWrappedNative: false }) })).ok, false);
  assert.equal((await run({ created: A(9) })).ok, false);
  assert.equal((await run({ status: "0x0" })).ok, false);
  assert.equal((await run({ to: A(5) })).ok, false);
  assert.equal((await run({}, { bookTx: undefined })).ok, false);
});

test("an unreachable RPC fails, never passes", async () => {
  const r = await verifyDeployment({ book: BOOK, bookTx: TX1, rpc: async () => { throw new Error("down"); }, ART });
  assert.equal(r.ok, false);
});
