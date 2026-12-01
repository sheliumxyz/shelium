"use client";

import { decodeFunctionResult, encodeFunctionData, type Hex } from "viem";
import { CONTRACTS, bookLive } from "@/config/contracts";
import { USDC, WHYPE } from "@/config/market";
import { BOOK_ABI, ERC20_ABI } from "@/lib/abi";
import { ChainError, rpcCall } from "@/lib/client";
import { quote, readPool, type EthCall } from "@/lib/pool";
import type { Side } from "@/lib/seal/sheet";

/* Browser reads through the site relay (then the public RPC): pool quotes, token balances, the book's views. */

export const ethCall: EthCall = (to, data) => rpcCall<Hex>("eth_call", [{ to, data }, "latest"]);
export const ethCallFrom = (from: string, to: string, data: Hex) => rpcCall<Hex>("eth_call", [{ from, to, data }, "latest"]);

export const poolNow = () => readPool(ethCall);
export const quoteNow = (side: Side, base: bigint) => quote(ethCall, side, base);

export async function erc20(token: string, fn: "balanceOf" | "allowance", args: string[]): Promise<bigint> {
  const raw = await ethCall(token, encodeFunctionData({ abi: ERC20_ABI, functionName: fn, args: args as never }));
  return decodeFunctionResult({ abi: ERC20_ABI, functionName: fn, data: raw }) as bigint;
}

export const escrowToken = (side: Side) => (side === "buy" ? USDC : WHYPE);

export type OnchainOrder = {
  trader: string;
  expiry: bigint;
  side: number;
  status: number;
  matcher: string;
  filledMask: bigint;
  fills: number;
  root: Hex;
  escrow: bigint;
  escrowOpened: bigint;
  baseFilled: bigint;
  quoteFilled: bigint;
  openedAt: bigint;
};

export async function orderOf(id: number): Promise<OnchainOrder | null> {
  if (!bookLive()) return null;
  const raw = await ethCall(CONTRACTS.book, encodeFunctionData({ abi: BOOK_ABI, functionName: "orderOf", args: [BigInt(id)] }));
  const o = decodeFunctionResult({ abi: BOOK_ABI, functionName: "orderOf", data: raw }) as unknown as OnchainOrder;
  return o.trader && !/^0x0{40}$/i.test(o.trader) ? o : null;
}

/** Runs checkFill (a view) as an eth_call: the reasons a fill would be refused right now, before any wallet opens. */
export async function checkFillBits(data: Hex): Promise<bigint> {
  const raw = await ethCall(CONTRACTS.book, data);
  return decodeFunctionResult({ abi: BOOK_ABI, functionName: "checkFill", data: raw }) as bigint;
}

/** eth_call of a write from `from`: null when it would pass, else the decoded refusal text source (ChainError). */
export async function dryRun(from: string, to: string, data: Hex, value?: bigint): Promise<{ ok: true; result: Hex } | { ok: false; error: unknown }> {
  try {
    const result = await rpcCall<Hex>("eth_call", [{ from, to, data, ...(value ? { value: `0x${value.toString(16)}` } : {}) }, "latest"]);
    return { ok: true, result };
  } catch (e) {
    if (e instanceof ChainError && e.final) return { ok: false, error: e };
    throw e;
  }
}
