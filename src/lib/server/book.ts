import "server-only";
import { decodeEventLog, type Hex } from "viem";
import { CONTRACTS, bookLive } from "@/config/contracts";
import { BOOK_ABI } from "@/lib/abi";
import { rpc } from "@/lib/feeds/rpc";
import { blocksMissing, scanBack } from "@/lib/logscan";
import { logReader, type RawLog } from "@/lib/server/chainread";

/*
 * The public book, rebuilt from SheliumSealBook's own events (Opened, Filled, MatcherSet, Cancelled, Reclaimed) over the
 * whole history since the deploy block. Elysium's RPC answers eth_getLogs over any span up to 10,000 logs; larger answers are
 * split by scanBack, and any range it could not read is reported as a gap, never skipped silently.
 */

export type PublicFill = { index: number; filler: string; route: number; baseAmount: string; quoteAmount: string; quoteLimit: string; salt: string; leaf: string; escrowLeft: string; tx: string; block: number };
export type PublicOrder = {
  id: number;
  trader: string;
  matcher: string;
  side: number;
  root: string;
  escrowOpened: string;
  expiry: number;
  status: "open" | "cancelled" | "reclaimed" | "expired";
  escrowLeft: string;
  baseFilled: string;
  quoteFilled: string;
  fills: PublicFill[];
  openedTx: string;
  openedBlock: number;
  closedTx: string | null;
};
export type BookView = { deployed: boolean; address: string | null; orders: PublicOrder[]; counts: Record<string, number>; scanned: { from: number; to: number; gaps: [number, number][]; missing: number } | null; readAt: number };

const big = (v: unknown) => BigInt(v as bigint);

async function readBook(): Promise<BookView> {
  const readAt = Date.now();
  if (!bookLive()) return { deployed: false, address: null, orders: [], counts: {}, scanned: null, readAt };
  const head = Number(BigInt(await rpc<string>("eth_blockNumber", [])));
  const scan = await scanBack<RawLog>(logReader({ address: CONTRACTS.book, topics: [] }), CONTRACTS.block, head, { span: 5_000_000, maxCalls: 40 });
  const logs = [...scan.logs].sort((a, b) => Number(BigInt(a.blockNumber) - BigInt(b.blockNumber)) || Number(BigInt(a.logIndex) - BigInt(b.logIndex)));
  const orders = new Map<number, PublicOrder>();
  const counts: Record<string, number> = { Opened: 0, Filled: 0, MatcherSet: 0, Cancelled: 0, Reclaimed: 0 };
  const now = Math.floor(Date.now() / 1000);
  for (const l of logs) {
    let ev: { eventName: string; args: Record<string, unknown> };
    try {
      ev = decodeEventLog({ abi: BOOK_ABI, data: l.data as Hex, topics: l.topics as [Hex, ...Hex[]] }) as never;
    } catch {
      continue;
    }
    counts[ev.eventName] = (counts[ev.eventName] ?? 0) + 1;
    const a = ev.args;
    const id = Number(big(a.id));
    if (ev.eventName === "Opened") {
      orders.set(id, {
        id,
        trader: String(a.trader),
        matcher: String(a.matcher),
        side: Number(a.side),
        root: String(a.root),
        escrowOpened: big(a.escrow).toString(),
        expiry: Number(big(a.expiry)),
        status: "open",
        escrowLeft: big(a.escrow).toString(),
        baseFilled: "0",
        quoteFilled: "0",
        fills: [],
        openedTx: l.transactionHash,
        openedBlock: Number(BigInt(l.blockNumber)),
        closedTx: null,
      });
      continue;
    }
    const o = orders.get(id);
    if (!o) continue;
    if (ev.eventName === "Filled") {
      o.fills.push({
        index: Number(big(a.index)),
        filler: String(a.filler),
        route: Number(a.route),
        baseAmount: big(a.baseAmount).toString(),
        quoteAmount: big(a.quoteAmount).toString(),
        quoteLimit: big(a.quoteLimit).toString(),
        salt: String(a.salt),
        leaf: String(a.leaf),
        escrowLeft: big(a.escrowLeft).toString(),
        tx: l.transactionHash,
        block: Number(BigInt(l.blockNumber)),
      });
      o.escrowLeft = big(a.escrowLeft).toString();
      o.baseFilled = (BigInt(o.baseFilled) + big(a.baseAmount)).toString();
      o.quoteFilled = (BigInt(o.quoteFilled) + big(a.quoteAmount)).toString();
    } else if (ev.eventName === "MatcherSet") {
      o.matcher = String(a.matcher);
    } else if (ev.eventName === "Cancelled" || ev.eventName === "Reclaimed") {
      o.status = ev.eventName === "Cancelled" ? "cancelled" : "reclaimed";
      o.escrowLeft = "0";
      o.closedTx = l.transactionHash;
    }
  }
  for (const o of orders.values()) if (o.status === "open" && now > o.expiry) o.status = "expired";
  return { deployed: true, address: CONTRACTS.book, orders: [...orders.values()].sort((a, b) => b.id - a.id), counts, scanned: { from: scan.fromBlock, to: scan.toBlock, gaps: scan.gaps, missing: blocksMissing(scan.gaps) }, readAt };
}

let cache: { at: number; value: BookView } | null = null;
let flying: Promise<BookView> | null = null;

export async function bookView(): Promise<BookView> {
  if (cache && Date.now() - cache.at < 12_000) return cache.value;
  flying ??= readBook()
    .then((value) => {
      cache = { at: Date.now(), value };
      return value;
    })
    .catch((e) => {
      if (cache && Date.now() - cache.at < 300_000) return cache.value;
      throw e;
    })
    .finally(() => {
      flying = null;
    });
  return flying;
}
