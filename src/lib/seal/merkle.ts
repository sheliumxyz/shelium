import { concat, encodeAbiParameters, keccak256, type Hex } from "viem";

/*
 * Sheet hashing, identical to contracts/src/SheliumTrancheMath.sol:
 *   leaf   = keccak256(keccak256(abi.encode(uint256 index, uint256 baseAmount, uint256 quoteLimit, bytes32 salt)))
 *   parent = keccak256(min(a,b) ++ max(a,b))   (sorted pair, so proofs carry no left/right flag)
 * Slot counts are powers of two. A parity test pins one root in both languages.
 */

export type Slot = { index: number; baseAmount: bigint; quoteLimit: bigint; salt: Hex };

export function leafOf(s: Slot): Hex {
  const inner = keccak256(encodeAbiParameters([{ type: "uint256" }, { type: "uint256" }, { type: "uint256" }, { type: "bytes32" }], [BigInt(s.index), s.baseAmount, s.quoteLimit, s.salt]));
  return keccak256(inner);
}

export function parent(a: Hex, b: Hex): Hex {
  return BigInt(a) < BigInt(b) ? keccak256(concat([a, b])) : keccak256(concat([b, a]));
}

const isPow2 = (n: number) => n >= 2 && (n & (n - 1)) === 0;

function layers(slots: Slot[]): Hex[][] {
  if (!isPow2(slots.length)) throw new Error("A sheet has 2, 4, 8, 16, 32 or 64 slots.");
  slots.forEach((s, i) => {
    if (s.index !== i) throw new Error("Slot indexes must run 0, 1, 2, …");
  });
  const out: Hex[][] = [slots.map(leafOf)];
  while (out[out.length - 1].length > 1) {
    const prev = out[out.length - 1];
    const next: Hex[] = [];
    for (let i = 0; i < prev.length; i += 2) next.push(parent(prev[i], prev[i + 1]));
    out.push(next);
  }
  return out;
}

export const rootOf = (slots: Slot[]): Hex => layers(slots).at(-1)![0];

export function proofOf(slots: Slot[], at: number): Hex[] {
  const ls = layers(slots);
  const p: Hex[] = [];
  let i = at;
  for (let k = 0; k < ls.length - 1; k++) {
    p.push(ls[k][i ^ 1]);
    i = Math.floor(i / 2);
  }
  return p;
}

/** Root rebuilt from one slot and its proof (what the contract does, and what /verify does with a fill's calldata). */
export function rootFromProof(s: Slot, proof: readonly Hex[]): Hex {
  let node = leafOf(s);
  for (const p of proof) node = parent(node, p);
  return node;
}
