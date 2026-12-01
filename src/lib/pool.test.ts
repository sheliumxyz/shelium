import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeSlot0, midFromSqrt, poolStateSlot } from "./pool";

// slot0 word of the HYPE/USDC 0.30 % pool read with extsload on 1 Dec 2026 (block ~14.67 M).
const WORD = "0x000000000bb8000000fc6e5b000000000000000000008bfaf570e7ca15428eff";

test("slot0 decodes fee, tick and price", () => {
  const d = decodeSlot0(WORD);
  assert.equal(d.lpFee, 3000);
  assert.equal(d.tick, 0xfc6e5b - 0x1000000);
  // 1 HYPE in USDC units: about 69 USDC that day (the quoter said 69.39 USDC for 1 HYPE including the 0.30 % fee).
  const mid = midFromSqrt(d.sqrtPriceX96);
  assert.ok(mid > 60_000_000n && mid < 80_000_000n, String(mid));
});

test("pool state slot = keccak(poolId, 6)", () => {
  // Same slot cast computed for this pool: cast index bytes32 <poolId> 6.
  assert.equal(poolStateSlot(), "0x6416b8545b0447e900aa72985ce6b34fabafd03dbf239bffefb50bf122aa9637");
});
