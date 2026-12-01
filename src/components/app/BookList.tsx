"use client";

import Link from "next/link";
import { CHAIN, explorerLogs, shortAddress } from "@/config/brand";
import { CONTRACTS, bookLive } from "@/config/contracts";
import { fmtBase, fmtQuote, realSlots, sheetRoot, shareFragment, targetOf } from "@/lib/seal/sheet";
import { downloadSheet, removeSheet, useSheets } from "@/lib/seal/store";
import { useJson } from "@/lib/useJson";

type Order = { id: number; trader: string; side: number; escrowOpened: string; escrowLeft: string; baseFilled: string; quoteFilled: string; fills: unknown[]; status: string; expiry: number };
type Book = { deployed: boolean; orders: Order[]; counts: Record<string, number>; scanned: { from: number; to: number; gaps: [number, number][]; missing: number } | null; readAt: number };

export function BookList() {
  const { data, error, loading } = useJson<Book>(bookLive() ? "/api/book" : null, 30_000);
  const sheets = useSheets();
  return (
    <div className="grid gap-6">
      <section className="panel" aria-labelledby="pub-title" data-testid="book-public">
        <div className="panel-head">
          <h2 id="pub-title" className="h3">
            Every order on the book
          </h2>
          {bookLive() ? (
            <a className="index link" href={explorerLogs(CONTRACTS.book)} target="_blank" rel="noreferrer">
              events on the explorer
            </a>
          ) : null}
        </div>
        {!bookLive() ? (
          <p className="note warn m-0" data-testid="not-deployed">
            SheliumSealBook is not deployed on {CHAIN.name} yet, so the public book is empty by fact, not by choice. This page lists every order from the contract&apos;s own events once it is live.
          </p>
        ) : error && !data ? (
          <p className="note bad m-0">{error}</p>
        ) : !data ? (
          <p className="muted m-0">{loading ? "Reading the contract's events…" : "—"}</p>
        ) : data.orders.length === 0 ? (
          <p className="muted m-0">No orders yet. The first one opened from the Seal page appears here.</p>
        ) : (
          <div className="tbl-wrap">
            <table className="tbl stack">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Side</th>
                  <th>Trader</th>
                  <th>Escrow left / opened</th>
                  <th>Filled</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {data.orders.map((o) => (
                  <tr key={o.id}>
                    <td data-k="Order">
                      <Link className="link" href={`/book/${o.id}`}>
                        #{o.id}
                      </Link>
                    </td>
                    <td data-k="Side">{o.side === 0 ? "buy" : "sell"}</td>
                    <td data-k="Trader" className="num">{shortAddress(o.trader)}</td>
                    <td data-k="Escrow" className="num">
                      {o.side === 0 ? `${fmtQuote(BigInt(o.escrowLeft))} / ${fmtQuote(BigInt(o.escrowOpened))} USDC` : `${fmtBase(BigInt(o.escrowLeft))} / ${fmtBase(BigInt(o.escrowOpened))} WHYPE`}
                    </td>
                    <td data-k="Filled" className="num">
                      {fmtBase(BigInt(o.baseFilled))} HYPE · {o.fills.length} fill{o.fills.length === 1 ? "" : "s"}
                    </td>
                    <td data-k="Status">{o.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data?.scanned ? (
          <p className="index mt-4 mb-0">
            Scanned blocks {data.scanned.from.toLocaleString("en-US")} to {data.scanned.to.toLocaleString("en-US")}
            {data.scanned.missing ? ` · ${data.scanned.missing.toLocaleString("en-US")} blocks could not be read and are reported as gaps` : " · no gaps"} · the target and remaining size of each order are not on chain.
          </p>
        ) : null}
      </section>

      <section className="panel" aria-labelledby="mine-title" data-testid="book-mine">
        <div className="panel-head">
          <h2 id="mine-title" className="h3">
            Sheets in this browser
          </h2>
          <span className="index">private · localStorage</span>
        </div>
        {sheets.length === 0 ? (
          <p className="muted m-0">
            None. Build one on the{" "}
            <Link className="link" href="/seal">
              Seal page
            </Link>
            .
          </p>
        ) : (
          <div className="tbl-wrap">
            <table className="tbl stack">
              <thead>
                <tr>
                  <th>Root</th>
                  <th>Side</th>
                  <th>Target</th>
                  <th>Tranches</th>
                  <th>Order</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {sheets.map((s) => {
                  const root = sheetRoot(s);
                  return (
                    <tr key={root}>
                      <td data-k="Root" className="num">{shortAddress(root, 10, 6)}</td>
                      <td data-k="Side">{s.side}</td>
                      <td data-k="Target" className="num">{fmtBase(targetOf(s))} HYPE</td>
                      <td data-k="Tranches" className="num">
                        {realSlots(s).length} / {s.slots.length}
                      </td>
                      <td data-k="Order">
                        {s.orderId && s.book && bookLive() && s.book.toLowerCase() === CONTRACTS.book.toLowerCase() ? (
                          <Link className="link" href={`/book/${s.orderId}`}>
                            #{s.orderId}
                          </Link>
                        ) : (
                          <Link className="link" href={`/desk#${shareFragment(s)}`}>
                            not opened · open in Desk
                          </Link>
                        )}
                      </td>
                      <td data-k="">
                        <span className="flex gap-2">
                          <button type="button" className="btn line sm" onClick={() => downloadSheet(s)}>
                            Export
                          </button>
                          <button type="button" className="btn sm" onClick={() => confirm("Remove this sheet from this browser? Export it first if the order is open.") && removeSheet(root)}>
                            Remove
                          </button>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
