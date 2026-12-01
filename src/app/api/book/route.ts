import { allowPublic, tooMany } from "@/lib/guard";
import { getStore } from "@/lib/server/store";
import { bookView } from "@/lib/server/book";
import { bad, fail, ok } from "@/lib/server/respond";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/*
 * GET /api/book            every order of SheliumSealBook rebuilt from its events (public fields only), with the scanned range.
 * GET /api/book?id=<n>     one order.
 * GET /api/book?trader=0x… the orders of one address.
 */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "book", 30, 900))) return tooMany();
  const q = new URL(request.url).searchParams;
  const id = q.get("id");
  const trader = q.get("trader");
  if (id !== null && !/^\d{1,9}$/.test(id)) return bad("id must be a whole number.");
  if (trader !== null && !/^0x[0-9a-fA-F]{40}$/.test(trader)) return bad("trader must be an address.");
  try {
    const v = await bookView();
    if (id !== null) {
      const o = v.orders.find((x) => x.id === Number(id)) ?? null;
      return ok({ deployed: v.deployed, address: v.address, order: o, scanned: v.scanned, readAt: v.readAt }, 10);
    }
    if (trader !== null) return ok({ ...v, orders: v.orders.filter((o) => o.trader.toLowerCase() === trader.toLowerCase()) }, 10);
    return ok(v, 10);
  } catch (e) {
    return fail(e);
  }
}
