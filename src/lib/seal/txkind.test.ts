import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSheet, DEFAULT_DRAFT } from "./sheet";
import { describeNonFill, encodeCancel, encodeFillPool, encodeOpen } from "./tx";

const BOOK = "0x2ba7a36f52988e41452d2f09775fa4dfe97cbe5e";
const OTHER = "0x1111111111111111111111111111111111111111";

test("describeNonFill names a creation, a foreign target and a non-fill call, and passes a real fill", () => {
  const { sheet } = buildSheet({ ...DEFAULT_DRAFT, limitPrice: "70", tranches: 4, slotCount: 8 }, 99901, 1_800_000_000);
  assert.ok(sheet);
  if (!sheet) return;
  assert.match(describeNonFill({ to: null, input: "0x60", contractAddress: "0x2BA7A36F52988E41452D2F09775FA4DFE97CBE5E" }, BOOK) ?? "", /deployment of SheliumSealBook itself/);
  assert.match(describeNonFill({ to: null, input: "0x60", contractAddress: OTHER }, BOOK) ?? "", /contract creation .*not a call/);
  assert.match(describeNonFill({ to: OTHER, input: "0x" }, BOOK) ?? "", /not to SheliumSealBook/);
  assert.match(describeNonFill({ to: BOOK, input: encodeCancel(1) }, BOOK) ?? "", /cancel\(\) call/);
  assert.match(describeNonFill({ to: BOOK, input: encodeOpen(sheet) }, BOOK) ?? "", /open\(\) call/);
  assert.match(describeNonFill({ to: BOOK, input: "0xdeadbeef" }, BOOK) ?? "", /input is not a fill/);
  assert.equal(describeNonFill({ to: BOOK, input: encodeFillPool(1, sheet, 0) }, BOOK), null);
  assert.match(describeNonFill({ to: OTHER, input: "0x" }, null) ?? "", /not deployed yet/);
});
