import { decodeFunctionData, encodeFunctionData, type Hex } from "viem";
import { BOOK_ABI, ERC20_ABI } from "@/lib/abi";
import { POOL_KEY } from "@/config/market";
import type { Slot } from "@/lib/seal/merkle";
import { slotProof, sheetRoot, type Sheet } from "@/lib/seal/sheet";

/* Calldata of every write the site can ask a wallet to sign. Pure: the pages show it (dry run) before anything is sent. */

export const ROUTE_POOL = 1;
export const ROUTE_MATCHER = 2;
const ZERO = "0x0000000000000000000000000000000000000000";

export const tranche = (s: Slot) => ({ index: BigInt(s.index), baseAmount: s.baseAmount, quoteLimit: s.quoteLimit, salt: s.salt });

export function encodeOpen(sheet: Sheet): Hex {
  return encodeFunctionData({ abi: BOOK_ABI, functionName: "open", args: [sheet.side === "buy" ? 0 : 1, sheetRoot(sheet), sheet.escrow, BigInt(sheet.expiry), sheet.matcher || ZERO] });
}

export const encodeApprove = (spender: string, amount: bigint): Hex => encodeFunctionData({ abi: ERC20_ABI, functionName: "approve", args: [spender as Hex, amount] });

export function encodeFillPool(orderId: number, sheet: Sheet, index: number): Hex {
  return encodeFunctionData({ abi: BOOK_ABI, functionName: "fillFromPool", args: [BigInt(orderId), tranche(sheet.slots[index]), slotProof(sheet, index), POOL_KEY] });
}

export function encodeFillMatcher(orderId: number, sheet: Sheet, index: number, quoteAmount: bigint): Hex {
  return encodeFunctionData({ abi: BOOK_ABI, functionName: "fillFromMatcher", args: [BigInt(orderId), tranche(sheet.slots[index]), slotProof(sheet, index), quoteAmount] });
}

export function encodeCheckFill(orderId: number, sheet: Sheet, index: number, caller: string, route: number, quoteAmount: bigint): Hex {
  return encodeFunctionData({ abi: BOOK_ABI, functionName: "checkFill", args: [BigInt(orderId), tranche(sheet.slots[index]), slotProof(sheet, index), caller as Hex, route, quoteAmount] });
}

export const encodeCancel = (orderId: number): Hex => encodeFunctionData({ abi: BOOK_ABI, functionName: "cancel", args: [BigInt(orderId)] });
export const encodeReclaim = (orderId: number): Hex => encodeFunctionData({ abi: BOOK_ABI, functionName: "reclaim", args: [BigInt(orderId)] });
export const encodeSetMatcher = (orderId: number, matcher: string): Hex => encodeFunctionData({ abi: BOOK_ABI, functionName: "setMatcher", args: [BigInt(orderId), (matcher || ZERO) as Hex] });

export type DecodedFill = { fn: "fillFromPool" | "fillFromMatcher"; orderId: bigint; slot: Slot; proof: Hex[]; quoteAmount: bigint | null; poolKey: unknown | null };

/** Reads a fill transaction's input back into its slot and proof (what /verify rebuilds the root from). Null if not a fill. */
export function decodeFill(input: Hex): DecodedFill | null {
  try {
    const d = decodeFunctionData({ abi: BOOK_ABI, data: input });
    if (d.functionName !== "fillFromPool" && d.functionName !== "fillFromMatcher") return null;
    const a = d.args as readonly unknown[];
    const t = a[1] as { index: bigint; baseAmount: bigint; quoteLimit: bigint; salt: Hex };
    return {
      fn: d.functionName,
      orderId: a[0] as bigint,
      slot: { index: Number(t.index), baseAmount: t.baseAmount, quoteLimit: t.quoteLimit, salt: t.salt },
      proof: [...(a[2] as Hex[])],
      quoteAmount: d.functionName === "fillFromMatcher" ? (a[3] as bigint) : null,
      poolKey: d.functionName === "fillFromPool" ? a[3] : null,
    };
  } catch {
    return null;
  }
}

/** Reads an open() input back (used to show exactly what an open transaction publishes). */
export function decodeOpen(input: Hex): { side: number; root: Hex; escrow: bigint; expiry: bigint; matcher: string } | null {
  try {
    const d = decodeFunctionData({ abi: BOOK_ABI, data: input });
    if (d.functionName !== "open") return null;
    const [side, root, escrow, expiry, matcher] = d.args as readonly [number, Hex, bigint, bigint, string];
    return { side: Number(side), root, escrow, expiry, matcher };
  } catch {
    return null;
  }
}

/**
 * Says in plain words what a transaction is when it is not a fill on the book, so /verify can name it instead of failing on
 * raw fields (a contract creation has no "to"). Returns null when the input is a fill sent to the book.
 */
export function describeNonFill(tx: { to: string | null; input: Hex; contractAddress?: string | null }, book: string | null): string | null {
  const isBook = (a: string | null | undefined) => Boolean(book && a && a.toLowerCase() === book.toLowerCase());
  if (!tx.to) {
    if (isBook(tx.contractAddress)) return "It is the deployment of SheliumSealBook itself (a contract creation), not a fill.";
    return `It is a contract creation${tx.contractAddress ? ` (it created ${tx.contractAddress})` : ""}, not a call to SheliumSealBook.`;
  }
  if (!book) return "SheliumSealBook is not deployed yet, so no transaction can be a fill.";
  if (!isBook(tx.to)) return `It was sent to ${tx.to}, not to SheliumSealBook (${book}).`;
  if (decodeFill(tx.input)) return null;
  try {
    const d = decodeFunctionData({ abi: BOOK_ABI, data: tx.input });
    return `It is a ${d.functionName}() call on SheliumSealBook, not a fill (fillFromPool or fillFromMatcher).`;
  } catch {
    return "It was sent to SheliumSealBook, but its input is not a fill (fillFromPool or fillFromMatcher).";
  }
}
