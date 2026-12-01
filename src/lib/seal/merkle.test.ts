import { test } from "node:test";
import assert from "node:assert/strict";
import { encodeAbiParameters, keccak256, type Hex } from "viem";
import { leafOf, proofOf, rootFromProof, rootOf, type Slot } from "./merkle";

// Same sheet as contracts/test/SheliumSealBook.t.sol test_merkleParityVector (SheliumSheet.make(4, …, keccak256("shelium-parity"))).
const seed = keccak256(new TextEncoder().encode("shelium-parity"));
const saltOf = (i: number) => keccak256(encodeAbiParameters([{ type: "bytes32" }, { type: "uint256" }], [seed, BigInt(i)]));
const real: [bigint, bigint][] = [
  [10n ** 18n, 70_000_000n],
  [2n * 10n ** 18n, 140_000_000n],
];
const slots: Slot[] = [0, 1, 2, 3].map((i) => ({ index: i, baseAmount: real[i]?.[0] ?? 0n, quoteLimit: real[i]?.[1] ?? 0n, salt: saltOf(i) }));

test("root matches the Solidity parity vector", () => {
  assert.equal(rootOf(slots), "0x8f92d0b8af447ec35a58310d63e3a4b2a128195664f7b5ca459ebb543f1ff227");
});

test("every proof rebuilds the root; a changed limit does not", () => {
  const root = rootOf(slots);
  for (const s of slots) assert.equal(rootFromProof(s, proofOf(slots, s.index)), root);
  assert.notEqual(rootFromProof({ ...slots[0], quoteLimit: 70_000_001n }, proofOf(slots, 0)), root);
  assert.notEqual(rootFromProof({ ...slots[0], index: 1 }, proofOf(slots, 0)), root);
});

test("slot counts must be powers of two with ordered indexes", () => {
  assert.throws(() => rootOf(slots.slice(0, 3)));
  assert.throws(() => rootOf([slots[1], slots[0]]));
});

test("leaf is double-hashed abi.encode", () => {
  const s = slots[0];
  const inner = keccak256(encodeAbiParameters([{ type: "uint256" }, { type: "uint256" }, { type: "uint256" }, { type: "bytes32" }], [0n, s.baseAmount, s.quoteLimit, s.salt as Hex]));
  assert.equal(leafOf(s), keccak256(inner));
});
