"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { decodeEventLog, decodeFunctionResult, encodeFunctionData, type Hex } from "viem";
import { CHAIN, explorerTx, shortAddress } from "@/config/brand";
import { CONTRACTS, bookLive } from "@/config/contracts";
import { USDC, WHYPE } from "@/config/market";
import { BOOK_ABI } from "@/lib/abi";
import { ethCall, orderOf } from "@/lib/chain";
import { rpcCall } from "@/lib/client";
import { leafOf, rootFromProof } from "@/lib/seal/merkle";
import { fmtBase, fmtQuote, fromJson, sheetRoot, slotProof, unitPrice, type Sheet } from "@/lib/seal/sheet";
import { decodeFill, describeNonFill } from "@/lib/seal/tx";

type Check = { label: string; ok: boolean | null; detail: string };
type FillEv = { index: bigint; baseAmount: bigint; quoteAmount: bigint; quoteLimit: bigint; leaf: Hex; route: number };
const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const topicAddr = (t: string) => `0x${t.slice(-40)}`.toLowerCase();

/*
 * Checks one fill from its transaction alone, in this browser, with no wallet and no trust in this site's server: the slot and
 * the Merkle path are read from the transaction input, the root is rebuilt here, compared with the root the contract stores,
 * the contract's own leafOf() is asked to hash the same slot, and the Filled event and the token transfers in the receipt are
 * compared with the slot's limit.
 */
export function VerifyFill() {
  const params = useSearchParams();
  const [tx, setTx] = useState(params.get("tx") ?? "");
  const [checks, setChecks] = useState<Check[] | null>(null);
  const [summary, setSummary] = useState<string | null>(null);
  const [notFill, setNotFill] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = useCallback(async (hash: string) => {
    setBusy(true);
    setChecks(null);
    setSummary(null);
    setNotFill(null);
    const out: Check[] = [];
    const add = (label: string, ok: boolean | null, detail: string) => out.push({ label, ok, detail });
    try {
      if (!/^0x[0-9a-fA-F]{64}$/.test(hash)) throw new Error("A transaction hash is 0x followed by 64 hex characters.");
      const [t, rc] = await Promise.all([
        rpcCall<{ to: string | null; input: Hex; from: string } | null>("eth_getTransactionByHash", [hash]),
        rpcCall<{ status: string; blockNumber: string; contractAddress?: string | null; logs: { address: string; topics: string[]; data: Hex }[] } | null>("eth_getTransactionReceipt", [hash]),
      ]);
      if (!t || !rc) throw new Error(`Transaction not found on ${CHAIN.name}.`);
      add("Transaction succeeded", rc.status === "0x1", `status ${rc.status}, block ${Number(BigInt(rc.blockNumber)).toLocaleString("en-US")}`);
      const what = describeNonFill({ to: t.to, input: t.input, contractAddress: rc.contractAddress }, bookLive() ? CONTRACTS.book : null);
      const d = decodeFill(t.input);
      if (what || !d) {
        const msg = what ?? "Its input is not a fill (fillFromPool or fillFromMatcher).";
        add("What this transaction is", null, msg);
        setNotFill(msg);
        throw new Error("done");
      }
      add("Sent to SheliumSealBook", true, `to ${t.to}`);
      add("Input is a fill", true, `${d.fn}(order #${d.orderId}, slot #${d.slot.index}, ${d.proof.length}-hash proof)`);
      const localLeaf = leafOf(d.slot);
      const localRoot = rootFromProof(d.slot, d.proof);
      const o = await orderOf(Number(d.orderId));
      add("Root rebuilt from the input = root the contract stores", o ? o.root.toLowerCase() === localRoot.toLowerCase() : false, `rebuilt ${localRoot.slice(0, 18)}… · stored ${o ? o.root.slice(0, 18) : "none"}…`);
      const raw = await ethCall(CONTRACTS.book, encodeFunctionData({ abi: BOOK_ABI, functionName: "leafOf", args: [BigInt(d.slot.index), d.slot.baseAmount, d.slot.quoteLimit, d.slot.salt] }));
      const chainLeaf = decodeFunctionResult({ abi: BOOK_ABI, functionName: "leafOf", data: raw }) as Hex;
      add("This page hashes the slot exactly as the contract does", chainLeaf.toLowerCase() === localLeaf.toLowerCase(), `leaf ${localLeaf.slice(0, 18)}…`);
      const found: FillEv[] = [];
      for (const l of rc.logs) {
        if (l.address.toLowerCase() !== CONTRACTS.book.toLowerCase()) continue;
        try {
          const e = decodeEventLog({ abi: BOOK_ABI, data: l.data, topics: l.topics as [Hex, ...Hex[]] }) as unknown as { eventName: string; args: FillEv };
          if (e.eventName === "Filled") found.push(e.args);
        } catch {
          // other event
        }
      }
      const ev: FillEv | null = found[0] ?? null;
      add("Filled event matches the input", Boolean(ev && ev.index === BigInt(d.slot.index) && ev.baseAmount === d.slot.baseAmount && ev.quoteLimit === d.slot.quoteLimit && ev.leaf.toLowerCase() === localLeaf.toLowerCase()), ev ? `slot #${ev.index}, ${fmtBase(ev.baseAmount)} HYPE, limit ${fmtQuote(ev.quoteLimit)} USDC` : "no Filled event in the receipt");
      if (ev && o) {
        const buy = o.side === 0;
        const inside = buy ? ev.quoteAmount <= ev.quoteLimit : ev.quoteAmount >= ev.quoteLimit;
        add(buy ? "Paid at most the limit" : "Received at least the limit", inside, `${fmtQuote(ev.quoteAmount)} USDC vs limit ${fmtQuote(ev.quoteLimit)} USDC · ${fmtQuote(unitPrice(ev.baseAmount, ev.quoteAmount), 4)} USDC per HYPE`);
        const want = buy ? { token: WHYPE.address, amount: ev.baseAmount, what: `${fmtBase(ev.baseAmount)} WHYPE` } : { token: USDC.address, amount: ev.quoteAmount, what: `${fmtQuote(ev.quoteAmount)} USDC` };
        const got = rc.logs.filter((l) => l.address.toLowerCase() === want.token.toLowerCase() && l.topics[0] === TRANSFER && l.topics[2] && topicAddr(l.topics[2]) === o.trader.toLowerCase()).reduce((a, l) => a + BigInt(l.data), 0n);
        add("The trader received the output in this transaction", got === want.amount, `${want.what} expected, ${buy ? fmtBase(got) + " WHYPE" : fmtQuote(got) + " USDC"} transferred to ${shortAddress(o.trader)}`);
        setSummary(`Order #${d.orderId}, slot #${d.slot.index}: ${fmtBase(ev.baseAmount)} HYPE ${buy ? "bought for" : "sold for"} ${fmtQuote(ev.quoteAmount)} USDC via the ${ev.route === 1 ? "pool" : "matcher"}.`);
      }
    } catch (e) {
      if ((e as Error).message !== "done") add("Read", false, (e as Error).message);
    }
    setChecks(out);
    setBusy(false);
  }, []);

  useEffect(() => {
    const h = params.get("tx");
    if (h) void run(h);
  }, [params, run]);

  const pass = checks && checks.length > 0 && checks.every((c) => c.ok !== false);
  return (
    <section className="panel" aria-labelledby="vt-title" data-testid="verify-tx">
      <div className="panel-head">
        <h2 id="vt-title" className="h3">
          Check a fill by its transaction
        </h2>
        <span className="index">free · in this browser</span>
      </div>
      <form
        className="flex flex-wrap gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void run(tx.trim());
        }}
      >
        <input className="input flex-1 min-w-[240px] mono" placeholder="0x… fill transaction hash" value={tx} onChange={(e) => setTx(e.target.value)} data-testid="verify-input" />
        <button className="btn mint" disabled={busy} data-testid="verify-run">
          {busy ? "Checking…" : "Check"}
        </button>
      </form>
      {checks ? (
        <div className="mt-6 grid gap-3">
          <p className={`note ${notFill ? "warn" : pass ? "good" : "bad"} m-0`} data-testid="verify-verdict">
            {notFill ? "This transaction is not a fill on SheliumSealBook, so there is no slot proof to check." : pass ? "Every check passed." : "At least one check failed."} {notFill ? null : summary}
          </p>
          <ul className="m-0 p-0 grid gap-2">
            {checks.map((c) => (
              <li key={c.label} className="flex gap-3 border-b border-[var(--line-3)] pb-2">
                <span className={`mono text-[12px] w-[44px] shrink-0 ${c.ok ? "good" : c.ok === false ? "bad" : "muted"}`}>{c.ok ? "OK" : c.ok === false ? "FAIL" : "—"}</span>
                <span>
                  {c.label}
                  <span className="block faint text-[12px] break">{c.detail}</span>
                </span>
              </li>
            ))}
          </ul>
          {/^0x[0-9a-fA-F]{64}$/.test(tx.trim()) ? (
            <a className="index link" href={explorerTx(tx.trim())} target="_blank" rel="noreferrer">
              open this transaction on the explorer
            </a>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

/** Checks a slot from a sheet against its root locally, and against the order's root on chain when the order exists. */
export function VerifySlot() {
  const [text, setText] = useState("");
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [index, setIndex] = useState(0);
  const [res, setRes] = useState<Check[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  async function check() {
    setRes(null);
    setErr(null);
    let s = sheet;
    try {
      s = fromJson(JSON.parse(text));
      setSheet(s);
    } catch (e) {
      setErr(`Not a sheet: ${(e as Error).message}`);
      return;
    }
    if (!s || index < 0 || index >= s.slots.length) return setErr("Slot index out of range.");
    const out: Check[] = [];
    const proof = slotProof(s, index);
    const root = rootFromProof(s.slots[index], proof);
    out.push({ label: "Slot + proof rebuild the sheet root", ok: root === sheetRoot(s), detail: `${proof.length}-hash proof → ${root.slice(0, 18)}…` });
    if (bookLive() && s.orderId) {
      const raw = await ethCall(CONTRACTS.book, encodeFunctionData({ abi: BOOK_ABI, functionName: "verifyTranche", args: [BigInt(s.orderId), { index: BigInt(index), baseAmount: s.slots[index].baseAmount, quoteLimit: s.slots[index].quoteLimit, salt: s.slots[index].salt }, proof] })).catch(() => null);
      const ok = raw ? (decodeFunctionResult({ abi: BOOK_ABI, functionName: "verifyTranche", data: raw }) as boolean) : null;
      out.push({ label: `The contract accepts this slot for order #${s.orderId} (verifyTranche)`, ok, detail: ok === null ? "could not read the chain" : ok ? "inside the stored root" : "not in the stored root" });
    } else {
      out.push({ label: "Against an order on chain", ok: null, detail: bookLive() ? "this sheet has no order id" : "the book is not deployed yet" });
    }
    setRes(out);
  }
  return (
    <section className="panel" aria-labelledby="vs-title" data-testid="verify-slot">
      <div className="panel-head">
        <h2 id="vs-title" className="h3">
          Check a slot from a sheet
        </h2>
        <span className="index">works before deployment</span>
      </div>
      <div className="grid gap-4">
        <label className="field">
          <span>Sheet (JSON)</span>
          <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste an exported sheet" />
        </label>
        <div className="flex flex-wrap items-end gap-3">
          <label className="field w-[140px]">
            <span>Slot index</span>
            <input type="number" min={0} max={63} value={index} onChange={(e) => setIndex(Number(e.target.value))} />
          </label>
          <button type="button" className="btn line" onClick={check} disabled={!text.trim()}>
            Check the slot
          </button>
        </div>
        {err ? <p className="note bad m-0">{err}</p> : null}
        {res ? (
          <ul className="m-0 p-0 grid gap-2">
            {res.map((c) => (
              <li key={c.label} className="flex gap-3">
                <span className={`mono text-[12px] w-[44px] shrink-0 ${c.ok ? "good" : c.ok === false ? "bad" : "muted"}`}>{c.ok ? "OK" : c.ok === false ? "FAIL" : "—"}</span>
                <span>
                  {c.label}
                  <span className="block faint text-[12px]">{c.detail}</span>
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </section>
  );
}
