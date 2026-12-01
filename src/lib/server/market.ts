import "server-only";
import { parseUnits, type Hex } from "viem";
import { CHAIN } from "@/config/brand";
import { LADDER, POOL_ID, POOL_KEY } from "@/config/market";
import { rpc, rpcBatch } from "@/lib/feeds/rpc";
import { quote, readPool } from "@/lib/pool";

/*
 * Live market facts for the site: head block, gas price, the HYPE/USDC pool's mid price and active liquidity, and real
 * quotes for a size ladder in both directions. One read at a time (single flight), kept 10 s, the last good answer kept
 * for 2 minutes when a refresh fails. Every number names its block.
 */

export type Rung = { size: string; buyCost: string | null; sellProceeds: string | null };
export type Market = {
  chainId: number | null;
  block: number | null;
  blockTime: number | null;
  gasPriceWei: string | null;
  pool: { id: string; key: typeof POOL_KEY; midPrice: string; tick: number; lpFee: number; liquidity: string; sqrtPriceX96: string } | null;
  ladder: Rung[];
  readAt: number;
  error: string | null;
};

const call = (to: string, data: Hex) => rpc<Hex>("eth_call", [{ to, data }, "latest"]);

async function readMarket(): Promise<Market> {
  const readAt = Date.now();
  let chainId: number | null = null;
  let block: number | null = null;
  let blockTime: number | null = null;
  let gas: string | null = null;
  try {
    const [id, b, g] = await rpcBatch<unknown>([
      { method: "eth_chainId", params: [] },
      { method: "eth_getBlockByNumber", params: ["latest", false] },
      { method: "eth_gasPrice", params: [] },
    ]);
    chainId = typeof id === "string" ? Number(BigInt(id)) : null;
    const blk = b as { number?: string; timestamp?: string } | null;
    block = blk?.number ? Number(BigInt(blk.number)) : null;
    blockTime = blk?.timestamp ? Number(BigInt(blk.timestamp)) : null;
    gas = typeof g === "string" ? BigInt(g).toString() : null;
  } catch {
    return { chainId, block, blockTime, gasPriceWei: gas, pool: null, ladder: [], readAt, error: "The Elysium RPC could not be reached." };
  }
  let pool: Market["pool"] = null;
  let ladder: Rung[] = [];
  try {
    const p = await readPool(call);
    pool = { id: POOL_ID, key: POOL_KEY, midPrice: p.midPrice.toString(), tick: p.tick, lpFee: p.lpFee, liquidity: p.liquidity.toString(), sqrtPriceX96: p.sqrtPriceX96.toString() };
    ladder = await Promise.all(
      LADDER.map(async (size) => {
        const base = parseUnits(size, 18);
        const [b, s] = await Promise.all([quote(call, "buy", base).catch(() => null), quote(call, "sell", base).catch(() => null)]);
        return { size, buyCost: b?.toString() ?? null, sellProceeds: s?.toString() ?? null };
      }),
    );
  } catch {
    return { chainId, block, blockTime, gasPriceWei: gas, pool, ladder, readAt, error: "The pool could not be read." };
  }
  return { chainId, block, blockTime, gasPriceWei: gas, pool, ladder, readAt, error: chainId !== null && chainId !== CHAIN.id ? `RPC answered chain ${chainId}` : null };
}

let cache: { at: number; value: Market } | null = null;
let flying: Promise<Market> | null = null;
const TTL = 10_000;

export async function market(): Promise<Market> {
  if (cache && Date.now() - cache.at < TTL) return cache.value;
  flying ??= readMarket()
    .then((value) => {
      if (!value.error || !cache || Date.now() - cache.at > 120_000) cache = { at: Date.now(), value };
      return cache?.value ?? value;
    })
    .finally(() => {
      flying = null;
    });
  return flying;
}
