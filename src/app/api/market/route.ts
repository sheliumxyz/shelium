import { allowPublic, tooMany } from "@/lib/guard";
import { getStore } from "@/lib/server/store";
import { market } from "@/lib/server/market";
import { fail, ok } from "@/lib/server/respond";

export const dynamic = "force-dynamic";
export const maxDuration = 20;

/* GET /api/market: head block, gas price, the HYPE/USDC v4 pool (mid price, tick, active liquidity) and live quotes for 1/10/100 HYPE. */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "market", 60, 1500))) return tooMany();
  try {
    return ok(await market(), 10);
  } catch (e) {
    return fail(e);
  }
}
