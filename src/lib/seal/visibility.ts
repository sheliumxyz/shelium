import type { Hex } from "viem";
import { decodeOpen } from "@/lib/seal/tx";
import { escrowNeeded, fmtBase, fmtQuote, realSlots, targetOf, type Sheet } from "@/lib/seal/sheet";

/*
 * "Who can read what" for one sealed order, computed from the ACTUAL open() calldata the wallet would sign (decoded back
 * from its bytes) and from the sheet. Nothing here is a description of a hypothetical order: every public row is a field of
 * that transaction, every matcher row is a field of the sheet file the trader chooses to hand over.
 */

export type Audience = "public" | "matcher" | "you";
export type Row = { field: string; value: string; who: Audience[]; note: string };

export function visibility(sheet: Sheet, openData: Hex, trader: string | null): Row[] {
  const o = decodeOpen(openData);
  if (!o) throw new Error("Not an open() call.");
  const buy = o.side === 0;
  const real = realSlots(sheet);
  const unit = buy ? "USDC" : "WHYPE";
  const fmtEscrow = (v: bigint) => (buy ? `${fmtQuote(v)} USDC` : `${fmtBase(v)} WHYPE`);
  const pub: Audience[] = ["public", "matcher", "you"];
  const sheetOnly: Audience[] = ["matcher", "you"];
  const rows: Row[] = [
    { field: "Your address", value: trader ?? "the wallet that signs", who: pub, note: "Sender of open(); every transaction shows it." },
    { field: "Side", value: buy ? "Buy HYPE with USDC" : "Sell HYPE for USDC", who: pub, note: "open() argument 1." },
    { field: "Pair", value: "WHYPE / USDC on Elysium", who: pub, note: "Fixed by the book contract." },
    { field: "Escrow", value: fmtEscrow(o.escrow), who: pub, note: `open() argument 3, moved into the book. An upper bound on what the order can ${buy ? "spend" : "sell"}, not the target${o.escrow > escrowNeeded(sheet) ? `: rounded up from ${fmtEscrow(escrowNeeded(sheet))}` : ""}.` },
    { field: "Expiry", value: new Date(Number(o.expiry) * 1000).toUTCString(), who: pub, note: "open() argument 4. After it, no slot fills and the escrow can only go back to you." },
    { field: "Matcher", value: /^0x0{40}$/i.test(o.matcher) ? "none (pool fills by you only)" : o.matcher, who: pub, note: "open() argument 5. The only other address that may fill." },
    { field: "Sheet root", value: o.root, who: pub, note: `open() argument 2. A 32-byte hash of all ${sheet.slots.length} slots; it reveals none of them.` },
    { field: "Slot count", value: `${sheet.slots.length} slots`, who: sheetOnly, note: "Not in the transaction. Proof length at the first fill shows the tree depth (a power of two), not how many slots are real." },
    { field: "Target size", value: `${fmtBase(targetOf(sheet))} HYPE`, who: sheetOnly, note: "Sum of the real tranches. In the sheet only." },
    { field: "Real tranches", value: `${real.length} of ${sheet.slots.length}`, who: sheetOnly, note: "Padding slots look the same as real ones until filled; padding can never fill." },
    { field: "Price limit", value: `${fmtQuote(sheet.limitPrice)} USDC per HYPE (${buy ? "most you pay" : "least you accept"})`, who: sheetOnly, note: "Each slot carries its own limit; a slot's limit becomes public when that slot fills." },
    { field: "Tranche sizes", value: real.map((s) => fmtBase(s.baseAmount, 2)).join(" + ") + " HYPE", who: sheetOnly, note: "A size becomes public only when its slot fills." },
    { field: "Remaining after fills", value: "target minus filled slots", who: sheetOnly, note: "Public readers see filled slots and the escrow left, never which slots remain or how big they are." },
    { field: "Salts", value: `${sheet.slots.length} random 32-byte values`, who: ["you"], note: `Made in this browser. Without them nobody can guess a slot from the root, even knowing a plausible size and ${unit} limit.` },
  ];
  return rows;
}

/** What one fill makes public (event + calldata), in the same row format. */
export function fillVisibility(): Row[] {
  const pub: Audience[] = ["public", "matcher", "you"];
  return [
    { field: "Slot opened", value: "index, size, limit, salt", who: pub, note: "In the fill transaction and the Filled event." },
    { field: "Merkle proof", value: "up to 6 hashes", who: pub, note: "In the fill calldata: anyone can rebuild the root." },
    { field: "Executed amounts", value: "HYPE moved, USDC paid or received", who: pub, note: "Event fields; equal to the token transfers in the same transaction." },
    { field: "Route and filler", value: "pool or matcher, and its address", who: pub, note: "Event fields." },
    { field: "Escrow left", value: "after this fill", who: pub, note: "Event field. Still not the remaining size: it includes rounding and slack." },
    { field: "Other slots", value: "unchanged", who: ["matcher", "you"], note: "Nothing about them changes on chain." },
  ];
}
