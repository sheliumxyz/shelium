import { NextResponse } from "next/server";
import { allowPublic, tooMany } from "@/lib/guard";
import { getStore } from "@/lib/server/store";
import { market } from "@/lib/server/market";

export const dynamic = "force-dynamic";

/* Live chain facts for the header and footer (block, gas, pool mid). Shares the single-flight /api/market read. */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "chain", 60, 1500))) return tooMany();
  try {
    const m = await market();
    return NextResponse.json(
      { chainId: m.chainId, block: m.block, blockTime: m.blockTime, gasPriceWei: m.gasPriceWei, midPrice: m.pool?.midPrice ?? null, readAt: m.readAt },
      { headers: { "cache-control": "public, max-age=0, s-maxage=10, stale-while-revalidate=30" } },
    );
  } catch {
    return NextResponse.json({ error: "Chain data is not available yet." }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
