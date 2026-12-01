"use client";

import { useEffect, useState } from "react";
import { decodeFunctionResult, encodeFunctionData } from "viem";
import { CHAIN, explorerAddress } from "@/config/brand";
import { CONTRACTS, bookLive } from "@/config/contracts";
import { USDC, WHYPE } from "@/config/market";
import { BOOK_ABI } from "@/lib/abi";
import { ethCall } from "@/lib/chain";
import { rpcCall } from "@/lib/client";
import { fmtBase, fmtQuote } from "@/lib/seal/sheet";

type Held = { quoteHeld: bigint; quoteOwed: bigint; baseHeld: bigint; baseOwed: bigint; native: bigint; block: number; at: number };

/* What the book holds against what it owes to open orders, read live with the call each number comes from. */
export function EscrowView() {
  const [h, setH] = useState<Held | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!bookLive()) return;
    let dead = false;
    const load = async () => {
      try {
        const [raw, native, block] = await Promise.all([
          ethCall(CONTRACTS.book, encodeFunctionData({ abi: BOOK_ABI, functionName: "heldVsOwed" })),
          rpcCall<string>("eth_getBalance", [CONTRACTS.book, "latest"]),
          rpcCall<string>("eth_blockNumber", []),
        ]);
        const [qh, qo, bh, bo] = decodeFunctionResult({ abi: BOOK_ABI, functionName: "heldVsOwed", data: raw }) as readonly bigint[];
        if (!dead) setH({ quoteHeld: qh, quoteOwed: qo, baseHeld: bh, baseOwed: bo, native: BigInt(native), block: Number(BigInt(block)), at: Date.now() });
      } catch (e) {
        if (!dead) setErr((e as Error).message);
      }
    };
    load();
    const t = setInterval(() => document.visibilityState === "visible" && load(), 15_000);
    return () => {
      dead = true;
      clearInterval(t);
    };
  }, []);

  if (!bookLive())
    return (
      <p className="note warn" data-testid="not-deployed">
        SheliumSealBook is not deployed on {CHAIN.name} yet, so it holds nothing and owes nothing. Once it is, this page reads heldVsOwed() live: USDC and WHYPE held by the contract next to the escrow of every open order.
      </p>
    );
  const row = (label: string, call: string, v: string) => (
    <tr>
      <td data-k="Figure">{label}</td>
      <td data-k="Read with" className="num faint">
        {call}
      </td>
      <td data-k="Value" className="num">
        {v}
      </td>
    </tr>
  );
  return (
    <section className="panel" data-testid="escrow">
      <div className="panel-head">
        <h2 className="h3">Held against owed</h2>
        <span className="index">{h ? `block ${h.block.toLocaleString("en-US")} · ${new Date(h.at).toUTCString()}` : "reading…"}</span>
      </div>
      {err && !h ? <p className="note bad">{err}</p> : null}
      {h ? (
        <>
          <div className="tbl-wrap">
            <table className="tbl stack">
              <thead>
                <tr>
                  <th>Figure</th>
                  <th>Read with</th>
                  <th>Value</th>
                </tr>
              </thead>
              <tbody>
                {row("USDC the book holds", "USDC.balanceOf(book)", `${fmtQuote(h.quoteHeld)} USDC`)}
                {row("USDC owed to open buy orders", "book.owedQuote()", `${fmtQuote(h.quoteOwed)} USDC`)}
                {row("WHYPE the book holds", "WHYPE.balanceOf(book)", `${fmtBase(h.baseHeld)} WHYPE`)}
                {row("WHYPE owed to open sell orders", "book.owedBase()", `${fmtBase(h.baseOwed)} WHYPE`)}
                {row("Native HYPE held", "eth_getBalance(book)", `${fmtBase(h.native)} HYPE (should be 0)`)}
              </tbody>
            </table>
          </div>
          <p className={`note mt-5 mb-0 ${h.quoteHeld >= h.quoteOwed && h.baseHeld >= h.baseOwed ? "good" : "bad"}`} data-testid="escrow-verdict">
            {h.quoteHeld >= h.quoteOwed && h.baseHeld >= h.baseOwed ? "Held covers owed for both tokens." : "Held is below owed: something is wrong. Report it."} Anything above owed was sent to the book directly and belongs to no order.
          </p>
          <p className="index mt-4 mb-0">
            Contract{" "}
            <a className="link" href={explorerAddress(CONTRACTS.book)} target="_blank" rel="noreferrer">
              {CONTRACTS.book}
            </a>{" "}
            · USDC {USDC.address} · WHYPE {WHYPE.address}
          </p>
        </>
      ) : null}
    </section>
  );
}
