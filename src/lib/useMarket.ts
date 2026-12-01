"use client";

import { useJson } from "@/lib/useJson";

export type MarketJson = {
  chainId: number | null;
  block: number | null;
  blockTime: number | null;
  gasPriceWei: string | null;
  pool: { id: string; midPrice: string; tick: number; lpFee: number; liquidity: string } | null;
  ladder: { size: string; buyCost: string | null; sellProceeds: string | null }[];
  readAt: number;
  error: string | null;
};

/** Live market facts from /api/market (single flight on the server, 10 s edge cache), refreshed every 12 s while visible. */
export function useMarket() {
  return useJson<MarketJson>("/api/market", 12_000);
}

export function gwei(wei: string | null | undefined): string {
  if (!wei) return "—";
  const g = Number(BigInt(wei)) / 1e9;
  return g < 0.01 ? g.toFixed(4) : g.toFixed(3);
}
