import { decodeFunctionResult, encodeFunctionData, type Hex } from "viem";
import { BRAND, CHAIN, TOKEN, hasGithub } from "@/config/brand";
import { CONTRACTS, CONTRACT_NAME, bookLive } from "@/config/contracts";
import { POOL_ID, POOL_KEY, POOL_MANAGER, USDC, V4_QUOTER, WHYPE } from "@/config/market";
import { BOOK_ABI } from "@/lib/abi";
import { allowPublic, tooMany } from "@/lib/guard";
import { getStore } from "@/lib/server/store";
import { bookView } from "@/lib/server/book";
import { market } from "@/lib/server/market";
import { rpc, rpcBatch } from "@/lib/feeds/rpc";
import { ok } from "@/lib/server/respond";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/*
 * GET /api/proof — what anyone can check about this deployment in one request: chain id answered by the RPC, latest block,
 * the book's address with whether code is there, its event counts from its own logs, what it holds against what it owes,
 * the pool it fills through, the token, the build's commit and the source repository. Linked from llms.txt and the footer.
 */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "proof", 20, 600))) return tooMany();
  let chainId: number | null = null;
  let latest: number | null = null;
  let code: boolean | null = null;
  let held: Record<string, string> | null = null;
  try {
    const r = await rpcBatch<string>([
      { method: "eth_chainId", params: [] },
      { method: "eth_blockNumber", params: [] },
      { method: "eth_getCode", params: [bookLive() ? CONTRACTS.book : POOL_MANAGER, "latest"] },
    ]);
    chainId = typeof r[0] === "string" ? Number(BigInt(r[0])) : null;
    latest = typeof r[1] === "string" ? Number(BigInt(r[1])) : null;
    code = bookLive() ? typeof r[2] === "string" && r[2].length > 2 : null;
    if (bookLive()) {
      const raw = await rpc<Hex>("eth_call", [{ to: CONTRACTS.book, data: encodeFunctionData({ abi: BOOK_ABI, functionName: "heldVsOwed" }) }, "latest"]);
      const [qh, qo, bh, bo] = decodeFunctionResult({ abi: BOOK_ABI, functionName: "heldVsOwed", data: raw }) as readonly bigint[];
      held = { quoteHeld: qh.toString(), quoteOwed: qo.toString(), baseHeld: bh.toString(), baseOwed: bo.toString() };
    }
  } catch {
    // reported as null below
  }
  let events: Record<string, number> | null = null;
  let orders: number | null = null;
  let scanned: unknown = null;
  try {
    const v = await bookView();
    events = v.deployed ? v.counts : null;
    orders = v.deployed ? v.orders.length : null;
    scanned = v.scanned;
  } catch {
    // left null
  }
  const m = await market().catch(() => null);
  return ok(
    {
      site: BRAND.url,
      chain: { name: CHAIN.name, expectedChainId: CHAIN.id, chainIdFromRpc: chainId, latestBlock: latest, explorer: CHAIN.explorer },
      contracts: {
        [CONTRACT_NAME]: bookLive()
          ? { address: CONTRACTS.book, deployBlock: CONTRACTS.block, deployTx: CONTRACTS.tx || null, hasCode: code, explorer: `${CHAIN.explorer}/address/${CONTRACTS.book}`, events: `${CHAIN.explorer}/address/${CONTRACTS.book}?tab=logs` }
          : { address: null, status: "not deployed yet" },
      },
      events,
      orders,
      heldVsOwed: held,
      logScan: scanned,
      pair: { base: WHYPE, quote: USDC, poolManager: POOL_MANAGER, quoter: V4_QUOTER, poolId: POOL_ID, poolKey: POOL_KEY, midPriceUsdcUnits: m?.pool?.midPrice ?? null, readAtBlock: m?.block ?? null },
      token: { symbol: BRAND.symbol, address: TOKEN.isLive ? BRAND.ca : null, status: TOKEN.isLive ? "live" : "TBA" },
      commit: process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.NEXT_PUBLIC_COMMIT ?? null,
      source: { repository: hasGithub ? BRAND.github : null },
      readAt: Date.now(),
    },
    10,
  );
}
