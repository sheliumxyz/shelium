import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSheet, DEFAULT_DRAFT, escrowNeeded, fromFragment, fromJson, quoteLimitFor, realSlots, roundUp125, shareFragment, split, targetOf, toJson } from "./sheet";
import { decodeOpen, encodeOpen, decodeFill, encodeFillPool } from "./tx";
import { visibility } from "./visibility";
import { rootFromProof } from "./merkle";

globalThis.btoa ??= (s: string) => Buffer.from(s, "binary").toString("base64");
globalThis.atob ??= (s: string) => Buffer.from(s, "base64").toString("binary");

let n = 0;
const rand = (max: number) => n++ % max;

test("split keeps the exact total, even and uneven", () => {
  const t = 100n * 10n ** 18n;
  for (const uneven of [false, true]) {
    const p = split(t, 7, uneven, rand);
    assert.equal(p.length, 7);
    assert.equal(p.reduce((a, b) => a + b, 0n), t);
    assert.ok(p.every((x) => x > 0n));
  }
});

test("buy limits round up, sell limits round down", () => {
  assert.equal(quoteLimitFor("buy", 10n ** 18n / 3n, 70_000_000n), 23_333_334n);
  assert.equal(quoteLimitFor("sell", 10n ** 18n / 3n, 70_000_000n), 23_333_333n);
});

test("1-2-5 rounding", () => {
  assert.equal(roundUp125(6_999_999_000n, 6), 10_000_000_000n);
  assert.equal(roundUp125(1_500_000n, 6), 2_000_000n);
  assert.equal(roundUp125(1n, 6), 10_000n);
});

test("the order's example: 100 HYPE target, 30 filled leaves 70", () => {
  const { sheet, issues } = buildSheet({ ...DEFAULT_DRAFT, target: "100", limitPrice: "70", tranches: 10, uneven: false, slotCount: 16 }, 99901, 1_800_000_000, rand);
  assert.deepEqual(issues, []);
  assert.equal(targetOf(sheet), 100n * 10n ** 18n);
  assert.equal(realSlots(sheet).length, 10);
  assert.equal(sheet.slots.length, 16);
  assert.equal(escrowNeeded(sheet), 7_000_000_000n);
  assert.ok(sheet.escrow >= escrowNeeded(sheet));
  const three = realSlots(sheet).slice(0, 3).reduce((a, s) => a + s.baseAmount, 0n);
  assert.equal(targetOf(sheet) - three, 70n * 10n ** 18n);
});

test("bad drafts give plain reasons", () => {
  const r = buildSheet({ ...DEFAULT_DRAFT, target: "x", limitPrice: "", matcher: "0x12" }, 99901);
  assert.ok(r.issues.length >= 3);
  assert.ok(buildSheet({ ...DEFAULT_DRAFT, limitPrice: "70", tranches: 20, slotCount: 16 }, 99901).issues.some((i) => /More tranches/.test(i)));
});

test("sheet survives JSON and the share fragment", () => {
  const { sheet } = buildSheet({ ...DEFAULT_DRAFT, limitPrice: "69.5" }, 99901);
  const back = fromJson(JSON.parse(JSON.stringify(toJson(sheet))));
  assert.deepEqual(back.slots, sheet.slots);
  assert.equal(back.escrow, sheet.escrow);
  const f = fromFragment(`#${shareFragment(sheet)}`);
  assert.ok(f);
  assert.equal(f!.slots[3].salt, sheet.slots[3].salt);
  assert.throws(() => fromJson({ v: 1, side: "buy", slots: [1, 2, 3] }));
});

test("open calldata publishes only the root, side, escrow, expiry and matcher", () => {
  const { sheet } = buildSheet({ ...DEFAULT_DRAFT, limitPrice: "70" }, 99901);
  const data = encodeOpen(sheet);
  const o = decodeOpen(data)!;
  assert.equal(o.escrow, sheet.escrow);
  // The target, the price and every slot size are absent from the bytes the wallet signs.
  const hex = data.toLowerCase();
  for (const s of realSlots(sheet)) assert.equal(hex.includes(s.baseAmount.toString(16).padStart(64, "0")), false);
  assert.equal(hex.includes(targetOf(sheet).toString(16).padStart(64, "0")), false);
  const rows = visibility(sheet, data, null);
  assert.ok(rows.find((r) => r.field === "Target size")!.who.every((w) => w !== "public"));
  assert.ok(rows.find((r) => r.field === "Escrow")!.who.includes("public"));
});

test("a fill's calldata carries a slot + proof that rebuild the root", () => {
  const { sheet } = buildSheet({ ...DEFAULT_DRAFT, limitPrice: "70" }, 99901);
  const at = realSlots(sheet)[0].index;
  const d = decodeFill(encodeFillPool(7, sheet, at))!;
  assert.equal(d.orderId, 7n);
  assert.equal(rootFromProof(d.slot, d.proof), decodeOpen(encodeOpen(sheet))!.root);
});
