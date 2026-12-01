"use client";

import Link from "next/link";
import { CountUp } from "@/components/site/CountUp";
import { ArrowUpRight } from "@/components/site/Icons";
import { CHAIN } from "@/config/brand";
import { CONTRACTS, bookLive } from "@/config/contracts";
import { POOL_MANAGER } from "@/config/market";
import { fmtQuote } from "@/lib/seal/sheet";
import { useJson } from "@/lib/useJson";
import { gwei, useMarket } from "@/lib/useMarket";

const usd = (units: string | null | undefined) => (units ? Number(BigInt(units)) / 1e6 : null);

/** Live chips under the hero: pool mid, head block, gas. */
export function HeroLive() {
  const { data, error } = useMarket();
  return (
    <div className="hero-live" data-testid="hero-live">
      <span>
        <i className="dot live" />
        HYPE/USDC <b>{data?.pool ? `${fmtQuote(BigInt(data.pool.midPrice), 3)}` : error ? "unavailable" : "…"}</b>
      </span>
      <span>
        Block <b>{data?.block ? data.block.toLocaleString("en-US") : "…"}</b>
      </span>
      <span>
        Gas <b>{data ? `${gwei(data.gasPriceWei)} gwei` : "…"}</b>
      </span>
    </div>
  );
}

/** The pool tile: mid price from slot0 and real quotes for 1 / 10 / 100 HYPE, both directions, at the block shown. */
export function PoolTile() {
  const { data, error } = useMarket();
  const mid = usd(data?.pool?.midPrice);
  return (
    <div className="tile w8" data-reveal="">
      <a className="tile-face" href={`${CHAIN.explorer}/address/${POOL_MANAGER}`} target="_blank" rel="noreferrer" data-testid="pool-tile">
        <span className="zoom" aria-hidden="true" />
        <div className="tags">
          <span className="chip mint">Live</span>
          <span className="chip">Uniswap v4</span>
          <span className="chip">0.30 % fee</span>
          <span className="chip">No hooks</span>
        </div>
        <div>
          <p className="index m-0">Mid price from the pool&apos;s slot0</p>
          <div className="big-num mt-3">
            <CountUp value={mid} digits={3} testid="pool-mid" />
            <small>USDC per HYPE</small>
          </div>
        </div>
        <div className="tbl-wrap">
          <table className="tbl stack">
            <thead>
              <tr>
                <th>Size</th>
                <th>Buy costs</th>
                <th>Sell returns</th>
              </tr>
            </thead>
            <tbody>
              {(data?.ladder ?? []).map((r) => (
                <tr key={r.size}>
                  <td data-k="Size" className="num">{r.size} HYPE</td>
                  <td data-k="Buy costs" className="num">{r.buyCost ? `${fmtQuote(BigInt(r.buyCost))} USDC` : "—"}</td>
                  <td data-k="Sell returns" className="num">{r.sellProceeds ? `${fmtQuote(BigInt(r.sellProceeds))} USDC` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="index mt-3 mb-0">
            {data?.block ? `Quoter eth_call at block ${data.block.toLocaleString("en-US")} · refreshes every 12 s` : error ? `Not available: ${error}` : "Reading the pool…"}
          </p>
        </div>
        <span className="follow" aria-hidden="true">
          Explorer <ArrowUpRight size={14} />
        </span>
      </a>
      <div className="tile-foot">
        <span className="h3">
          HYPE/USDC on {CHAIN.name} <ArrowUpRight size={18} />
        </span>
        <span className="muted mono text-[13px]">pool 0xb303…65cc</span>
      </div>
    </div>
  );
}

type BookJson = { deployed: boolean; orders: { status: string; fills: unknown[] }[]; counts: Record<string, number> };

/** The book tile: whether SheliumSealBook is deployed and, once it is, what its events say. */
export function BookTile() {
  const { data } = useJson<BookJson>("/api/book", 30_000);
  const open = data?.orders.filter((o) => o.status === "open").length ?? 0;
  const fills = data?.counts?.Filled ?? 0;
  return (
    <div className="tile w5" data-reveal="">
      <Link className="tile-face" href="/book" data-testid="book-tile">
        <span className="zoom" aria-hidden="true" />
        <div className="tags">
          <span className={`chip ${bookLive() ? "mint" : "warn"}`}>{bookLive() ? "Deployed" : "Not deployed yet"}</span>
        </div>
        <p className="index m-0">SheliumSealBook</p>
        {bookLive() ? (
          <dl className="kv">
            <dt>Orders opened</dt>
            <dd>{data ? (data.counts?.Opened ?? 0) : "…"}</dd>
            <dt>Open now</dt>
            <dd>{data ? open : "…"}</dd>
            <dt>Fills with proofs</dt>
            <dd>{data ? fills : "…"}</dd>
            <dt>Address</dt>
            <dd>{CONTRACTS.book}</dd>
          </dl>
        ) : (
          <p className="body m-0">The contract is written and tested (unit, fuzz, invariant and fork tests against this pool) but not on {CHAIN.name} yet. Until it is, sealing a sheet, reading its root and quoting each tranche on the live pool all work; opening and filling stay disabled.</p>
        )}
        <span className="follow" aria-hidden="true">
          Open the book <ArrowUpRight size={14} />
        </span>
      </Link>
      <div className="tile-foot">
        <span className="h3">The public book</span>
        <span className="muted text-[13px]">from contract events</span>
      </div>
    </div>
  );
}
