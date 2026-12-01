import { decodeFunctionResult, encodeAbiParameters, encodeFunctionData, keccak256, type Hex } from "viem";
import { PM_ABI, QUOTER_ABI } from "@/lib/abi";
import { POOL_ID, POOL_KEY, POOL_MANAGER, POOLS_SLOT, V4_QUOTER } from "@/config/market";

/*
 * Live reads of the HYPE/USDC v4 pool on Elysium. Shared by the server (/api/market) and the browser (per-tranche quotes);
 * the caller passes its own eth_call function, so nothing here picks an endpoint.
 */

export type EthCall = (to: string, data: Hex) => Promise<Hex>;

/** Storage slot of the pool's state in PoolManager._pools (slot0 at +0, liquidity at +3). */
export const poolStateSlot = (poolId: Hex = POOL_ID as Hex) => keccak256(encodeAbiParameters([{ type: "bytes32" }, { type: "uint256" }], [poolId, POOLS_SLOT]));

const addSlot = (slot: Hex, n: bigint) => `0x${(BigInt(slot) + n).toString(16).padStart(64, "0")}` as Hex;

export type PoolState = { sqrtPriceX96: bigint; tick: number; lpFee: number; liquidity: bigint; /** USDC units per 1 HYPE (6 decimals), from sqrtPrice. */ midPrice: bigint };

/** slot0 packing (v4 core): sqrtPriceX96 bits 0-159, tick 160-183 (int24), protocolFee 184-207, lpFee 208-231. */
export function decodeSlot0(word: Hex): Omit<PoolState, "liquidity" | "midPrice"> {
  const v = BigInt(word);
  const sqrtPriceX96 = v & ((1n << 160n) - 1n);
  let tick = Number((v >> 160n) & 0xffffffn);
  if (tick >= 0x800000) tick -= 0x1000000;
  const lpFee = Number((v >> 208n) & 0xffffffn);
  return { sqrtPriceX96, tick, lpFee };
}

/** Price of currency0 (HYPE, 18 dec) in currency1 (USDC, 6 dec) per whole HYPE, in USDC units. */
export function midFromSqrt(sqrtPriceX96: bigint): bigint {
  // price(raw1/raw0) = sqrt^2 / 2^192; per 1e18 raw0 => * 1e18
  return (sqrtPriceX96 * sqrtPriceX96 * 10n ** 18n) >> 192n;
}

export async function readPool(call: EthCall): Promise<PoolState> {
  const slot = poolStateSlot();
  const [s0, liq] = await Promise.all([
    call(POOL_MANAGER, encodeFunctionData({ abi: PM_ABI, functionName: "extsload", args: [slot] })),
    call(POOL_MANAGER, encodeFunctionData({ abi: PM_ABI, functionName: "extsload", args: [addSlot(slot, 3n)] })),
  ]);
  const w0 = decodeFunctionResult({ abi: PM_ABI, functionName: "extsload", data: s0 }) as Hex;
  const wl = decodeFunctionResult({ abi: PM_ABI, functionName: "extsload", data: liq }) as Hex;
  const d = decodeSlot0(w0);
  return { ...d, liquidity: BigInt(wl) & ((1n << 128n) - 1n), midPrice: midFromSqrt(d.sqrtPriceX96) };
}

/** USDC the pool asks for exactly `base` HYPE (buy) or pays for exactly `base` HYPE (sell), at this block. */
export async function quote(call: EthCall, side: "buy" | "sell", base: bigint): Promise<bigint> {
  const params = { poolKey: POOL_KEY, zeroForOne: side === "sell", exactAmount: base, hookData: "0x" as Hex };
  const fn = side === "buy" ? "quoteExactOutputSingle" : "quoteExactInputSingle";
  const raw = await call(V4_QUOTER, encodeFunctionData({ abi: QUOTER_ABI, functionName: fn, args: [params] }));
  const [amount] = decodeFunctionResult({ abi: QUOTER_ABI, functionName: fn, data: raw }) as readonly [bigint, bigint];
  return amount;
}
