/*
 * The one pair Shelium trades on Elysium (chain 99901), and the Uniswap v4 contracts it reads and fills through.
 * Every address below was checked on chain on 1 Dec 2026 (rpc.elysium.kinetiq.xyz):
 *   WHYPE        symbol WHYPE, 18 decimals, wraps HYPE 1:1 (deposit/withdraw).
 *   USDC         symbol USDC, 6 decimals, behind an upgradeable proxy controlled by its issuer.
 *   PoolManager  emitter of Initialize / Swap for every v4 pool on Elysium; the v4 quoter's poolManager() returns it.
 *   Quoter       v4 quoter; quoteExactOutputSingle / quoteExactInputSingle answer by eth_call.
 *   Pool         HYPE (native) / USDC, fee 0.30 %, tick spacing 60, no hooks: Initialize at block 2,213,865, pool id
 *                0xb3032695…65cc. Deepest HYPE/USDC pool found on 1 Dec (active liquidity 1.2e17; quotes that day:
 *                1 HYPE -> 69.39 USDC, 100 HYPE -> 6,890.76 USDC). Fork tests fill against it (contracts/test/SheliumFork.t.sol).
 * The book holds WHYPE (not native HYPE) as the base token; pool fills wrap or unwrap inside the same transaction.
 */

export const WHYPE = { address: "0xbA876237B0F021A6c6D852d6c26E107997cC5E81", symbol: "WHYPE", decimals: 18 } as const;
export const USDC = { address: "0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65", symbol: "USDC", decimals: 6 } as const;
export const NATIVE = "0x0000000000000000000000000000000000000000";

export const POOL_MANAGER = "0xE2e105d3F7209A9DA11f83cCf3E7398a753823F1";
export const V4_QUOTER = "0x379F556c5a748BD7Cc9baF0F7A344094Ac1814f5";

/** PoolKey of the HYPE/USDC pool fills go through by default (currency0 < currency1; native = address(0)). */
export const POOL_KEY = {
  currency0: NATIVE,
  currency1: USDC.address,
  fee: 3000,
  tickSpacing: 60,
  hooks: NATIVE,
} as const;
export const POOL_ID = "0xb3032695ffb0a66e6342876dd2386835471466cb2bb70f341947d98a69e265cc";
/** Storage slot index of PoolManager._pools (read with extsload): keccak256(abi.encode(poolId, 6)). */
export const POOLS_SLOT = 6n;

export const PAIR = { label: "HYPE/USDC", base: "HYPE", quote: "USDC" } as const;

/** Sizes the live price ladder quotes on the pool (in HYPE). */
export const LADDER = ["1", "10", "100"] as const;
