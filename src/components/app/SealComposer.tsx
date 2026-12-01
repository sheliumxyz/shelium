"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { decodeEventLog, encodeFunctionData, type Hex } from "viem";
import { CHAIN, explorerAddress } from "@/config/brand";
import { CONTRACTS, bookLive } from "@/config/contracts";
import { WHYPE } from "@/config/market";
import { BOOK_ABI, WHYPE_ABI } from "@/lib/abi";
import { escrowToken, erc20, quoteNow } from "@/lib/chain";
import { explain } from "@/lib/client";
import { useMarket } from "@/lib/useMarket";
import { buildSheet, DEFAULT_DRAFT, escrowNeeded, fmtBase, fmtQuote, realSlots, sheetRoot, shareFragment, targetOf, type Draft, type Sheet } from "@/lib/seal/sheet";
import { downloadSheet, saveSheet } from "@/lib/seal/store";
import { encodeApprove, encodeOpen } from "@/lib/seal/tx";
import { visibility } from "@/lib/seal/visibility";
import { useWallet } from "@/components/wallet/WalletProvider";
import { useWalletModal } from "@/components/wallet/WalletButton";
import { TxNote, useTx } from "@/components/app/useTx";
import { SlotGrid } from "@/components/app/SlotGrid";
import { WhoTable } from "@/components/app/WhoTable";
import { CopyChip } from "@/components/site/CaCopy";

type Quote = { index: number; amount: bigint | null; error?: string };

/*
 * The composer. Everything above "Open on chain" runs in this browser with no wallet: the sheet (random salts, random slot
 * positions), its root, what the open() transaction would publish (decoded from its own calldata), and a live pool quote for
 * every tranche. Opening needs a wallet and the deployed book.
 */
export function SealComposer() {
  const { data: market } = useMarket();
  const { address, onChain } = useWallet();
  const { open: openWallet } = useWalletModal();
  const router = useRouter();
  const [draft, setDraft] = useState<Draft>(DEFAULT_DRAFT);
  const [priceFromPool, setPriceFromPool] = useState(false);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [issues, setIssues] = useState<string[]>([]);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [quoteBlock, setQuoteBlock] = useState<number | null>(null);
  const [balance, setBalance] = useState<bigint | null>(null);
  const [allowance, setAllowance] = useState<bigint | null>(null);
  const [saved, setSaved] = useState(false);
  const [deal, setDeal] = useState(0);
  const approveTx = useTx();
  const openTx = useTx();
  const wrapTx = useTx();

  // Prefill the limit from the pool's mid once: +2 % for a buy, -2 % for a sell. Labelled, editable.
  useEffect(() => {
    if (draft.limitPrice || !market?.pool) return;
    const mid = BigInt(market.pool.midPrice);
    const p = draft.side === "buy" ? (mid * 102n) / 100n : (mid * 98n) / 100n;
    setDraft((d) => ({ ...d, limitPrice: (Number(p) / 1e6).toFixed(2) }));
    setPriceFromPool(true);
  }, [market, draft.limitPrice, draft.side]);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => {
    setDraft((d) => ({ ...d, [k]: v }));
    if (k === "limitPrice") setPriceFromPool(false);
  };

  function build() {
    const r = buildSheet(draft, CHAIN.id);
    setIssues(r.issues);
    setSaved(false);
    approveTx.reset();
    openTx.reset();
    if (r.issues.length) {
      setSheet(null);
      return;
    }
    setSheet(r.sheet);
    setDeal((n) => n + 1);
  }

  // Live pool quote for every real tranche, for this sheet.
  useEffect(() => {
    if (!sheet) return;
    let dead = false;
    setQuotes([]);
    (async () => {
      const out: Quote[] = [];
      for (const s of realSlots(sheet)) {
        try {
          out.push({ index: s.index, amount: await quoteNow(sheet.side, s.baseAmount) });
        } catch (e) {
          out.push({ index: s.index, amount: null, error: explain(e) });
        }
        if (dead) return;
        setQuotes([...out]);
      }
      if (!dead) setQuoteBlock(market?.block ?? null);
    })();
    return () => {
      dead = true;
    };
    // market block only labels the quote; re-quoting happens per sheet
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheet]);

  // Escrow token balance and allowance of the connected wallet.
  useEffect(() => {
    if (!sheet || !address) {
      setBalance(null);
      setAllowance(null);
      return;
    }
    const t = escrowToken(sheet.side);
    erc20(t.address, "balanceOf", [address]).then(setBalance, () => setBalance(null));
    if (bookLive()) erc20(t.address, "allowance", [address, CONTRACTS.book]).then(setAllowance, () => setAllowance(null));
  }, [sheet, address, approveTx.state.kind, wrapTx.state.kind]);

  const openData = useMemo(() => (sheet ? encodeOpen(sheet) : null), [sheet]);
  const rows = useMemo(() => (sheet && openData ? visibility(sheet, openData, address) : []), [sheet, openData, address]);
  const token = sheet ? escrowToken(sheet.side) : null;
  const fmtEsc = (v: bigint) => (sheet?.side === "buy" ? `${fmtQuote(v)} USDC` : `${fmtBase(v)} WHYPE`);
  const enough = balance !== null && sheet ? balance >= sheet.escrow : false;
  const approved = allowance !== null && sheet ? allowance >= sheet.escrow : false;

  async function doOpen() {
    if (!sheet || !openData) return;
    const r = await openTx.run("Open the sealed order", { to: CONTRACTS.book, data: openData });
    if (!r) return;
    for (const l of r.logs) {
      if (l.address.toLowerCase() !== CONTRACTS.book.toLowerCase()) continue;
      try {
        const ev = decodeEventLog({ abi: BOOK_ABI, data: l.data as Hex, topics: l.topics as [Hex, ...Hex[]] }) as unknown as { eventName: string; args: { id: bigint } };
        if (ev.eventName === "Opened") {
          const opened: Sheet = { ...sheet, book: CONTRACTS.book, orderId: Number(ev.args.id) };
          saveSheet(opened);
          setSheet(opened);
          router.push(`/book/${Number(ev.args.id)}`);
          return;
        }
      } catch {
        // not ours
      }
    }
  }

  return (
    <div className="cols">
      <div className="grid gap-6 min-w-0">
        <section className="panel" aria-labelledby="draft-title">
          <div className="panel-head">
            <h2 id="draft-title" className="h3">
              01 · Your order
            </h2>
            <span className="index">kept in this browser</span>
          </div>
          <div className="grid gap-5">
            <div className="seg" role="group" aria-label="Side">
              {(["buy", "sell"] as const).map((s) => (
                <button key={s} type="button" aria-pressed={draft.side === s} onClick={() => setDraft((d) => ({ ...d, side: s, limitPrice: "" }))} data-testid={`side-${s}`}>
                  {s === "buy" ? "Buy HYPE" : "Sell HYPE"}
                </button>
              ))}
            </div>
            <div className="fields">
              <label className="field">
                <span>Target size (HYPE)</span>
                <input inputMode="decimal" value={draft.target} onChange={(e) => set("target", e.target.value)} data-testid="target" />
                <small>The total you want. Never sent anywhere.</small>
              </label>
              <label className="field">
                <span>{draft.side === "buy" ? "Most you pay per HYPE (USDC)" : "Least you accept per HYPE (USDC)"}</span>
                <input inputMode="decimal" value={draft.limitPrice} onChange={(e) => set("limitPrice", e.target.value)} data-testid="limit" />
                <small>{priceFromPool && market?.pool ? `Prefilled: pool mid ${fmtQuote(BigInt(market.pool.midPrice), 3)} ${draft.side === "buy" ? "+" : "-"}2 %. Change it.` : "Each tranche's limit = its size × this price."}</small>
              </label>
              <label className="field">
                <span>Tranches</span>
                <input type="number" min={1} max={32} value={draft.tranches} onChange={(e) => set("tranches", Number(e.target.value))} data-testid="tranches" />
              </label>
              <label className="field">
                <span>Slots in the sheet</span>
                <select value={draft.slotCount} onChange={(e) => set("slotCount", Number(e.target.value))} data-testid="slots">
                  {[8, 16, 32, 64].map((n) => (
                    <option key={n} value={n}>
                      {n} slots
                    </option>
                  ))}
                </select>
                <small>Padding slots hide how many tranches are real.</small>
              </label>
              <label className="field">
                <span>Expires in (hours)</span>
                <input type="number" min={1} max={2160} value={draft.hours} onChange={(e) => set("hours", Number(e.target.value))} />
              </label>
              <label className="field">
                <span>Matcher address (optional)</span>
                <input placeholder="0x… or empty" value={draft.matcher} onChange={(e) => set("matcher", e.target.value.trim())} data-testid="matcher" />
                <small>Empty: only you fill, on the pool.</small>
              </label>
            </div>
            <label className="check">
              <input type="checkbox" checked={draft.uneven} onChange={(e) => set("uneven", e.target.checked)} />
              <span>Vary tranche sizes by up to 25 % (the sum stays exact), so filled sizes do not form an obvious pattern.</span>
            </label>
            <label className="check">
              <input type="checkbox" checked={draft.roundEscrow} onChange={(e) => set("roundEscrow", e.target.checked)} />
              <span>Round the escrow up to the next 1-2-5 step, so the public amount says less about your total. The surplus comes back when you cancel.</span>
            </label>
            {issues.length ? (
              <ul className="note bad m-0 pl-8" role="alert">
                {issues.map((i) => (
                  <li key={i}>{i}</li>
                ))}
              </ul>
            ) : null}
            <div>
              <button type="button" className="btn mint" onClick={build} data-testid="build">
                {sheet ? "Build a new sheet" : "Build the sheet"}
              </button>
            </div>
          </div>
        </section>

        {sheet ? (
          <section className="panel" aria-labelledby="sheet-title" data-testid="sheet">
            <div className="panel-head">
              <h2 id="sheet-title" className="h3">
                02 · The sheet
              </h2>
              <span className="index">
                {realSlots(sheet).length} real of {sheet.slots.length} slots · target {fmtBase(targetOf(sheet))} HYPE
              </span>
            </div>
            <SlotGrid key={deal} sheet={sheet} filled={new Set()} />
            <dl className="kv mt-6">
              <dt>Sheet root (public)</dt>
              <dd className="typed" data-testid="root">
                {sheetRoot(sheet)}
              </dd>
              <dt>Escrow needed</dt>
              <dd>{fmtEsc(escrowNeeded(sheet))}</dd>
              <dt>Escrow sent (public)</dt>
              <dd data-testid="escrow">{fmtEsc(sheet.escrow)}</dd>
              <dt>Expiry</dt>
              <dd>{new Date(sheet.expiry * 1000).toUTCString()}</dd>
            </dl>
            <h3 className="index mt-8 mb-3">Each tranche against the live pool</h3>
            <div className="tbl-wrap">
              <table className="tbl stack" data-testid="quotes">
                <thead>
                  <tr>
                    <th>Slot</th>
                    <th>Size</th>
                    <th>Limit</th>
                    <th>Pool now</th>
                    <th>Would fill?</th>
                  </tr>
                </thead>
                <tbody>
                  {realSlots(sheet).map((s) => {
                    const q = quotes.find((x) => x.index === s.index);
                    const fits = q?.amount != null ? (sheet.side === "buy" ? q.amount <= s.quoteLimit : q.amount >= s.quoteLimit) : null;
                    return (
                      <tr key={s.index}>
                        <td data-k="Slot" className="num">#{s.index}</td>
                        <td data-k="Size" className="num">{fmtBase(s.baseAmount)} HYPE</td>
                        <td data-k="Limit" className="num">{fmtQuote(s.quoteLimit)} USDC</td>
                        <td data-k="Pool now" className="num">{q ? (q.amount != null ? `${fmtQuote(q.amount)} USDC` : "not available") : "…"}</td>
                        <td data-k="Would fill?">{fits === null ? "…" : fits ? <span className="good">Yes, inside the limit</span> : <span className="warn">No, the pool is past the limit</span>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="index mt-3 mb-0">
              Quotes: v4 quoter eth_call{quoteBlock ? ` around block ${quoteBlock.toLocaleString("en-US")}` : ""}, fee included. The pool moves; a fill is checked again at execution.
            </p>
          </section>
        ) : (
          <section className="panel">
            <p className="body m-0">
              Press <b>Build the sheet</b>. With the defaults it is the order&apos;s example: a 100 HYPE target split into five tranches inside sixteen slots, each tranche quoted on the live HYPE/USDC pool. Nothing is sent anywhere.
            </p>
          </section>
        )}
      </div>

      <div className="grid gap-6 min-w-0">
        {sheet && openData ? (
          <>
            <section className="panel" aria-labelledby="who-title" data-testid="visibility">
              <div className="panel-head">
                <h2 id="who-title" className="h3">
                  03 · Before you sign
                </h2>
                <span className="index">read back from the calldata</span>
              </div>
              <WhoTable rows={rows} />
              <details className="mt-5">
                <summary className="index cursor-pointer">Dry run: the exact open() calldata ({(openData.length - 2) / 2} bytes)</summary>
                <code className="code mt-3" data-testid="open-calldata">
                  {`to   ${bookLive() ? CONTRACTS.book : "SheliumSealBook (not deployed yet)"}\ndata ${openData}`}
                </code>
                <p className="index mt-2">Search it: the target, the price and the tranche sizes are not in these bytes.</p>
              </details>
            </section>

            <section className="panel" aria-labelledby="keep-title">
              <div className="panel-head">
                <h2 id="keep-title" className="h3">
                  04 · Keep and share
                </h2>
              </div>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  className="btn line sm"
                  onClick={() => {
                    saveSheet(sheet);
                    setSaved(true);
                  }}
                  data-testid="save-sheet"
                >
                  {saved ? "Saved in this browser" : "Save in this browser"}
                </button>
                <button type="button" className="btn line sm" onClick={() => downloadSheet(sheet)}>
                  Download sheet file
                </button>
                <CopyChip value={`${location.origin}/desk#${shareFragment(sheet)}`} label="Copy matcher link" />
              </div>
              <p className="index mt-3 mb-0">The matcher link carries the whole sheet after “#”, which browsers never send to a server. Anyone holding it can read your target; only the matcher address can use it.</p>
            </section>

            <section className="panel" aria-labelledby="open-title">
              <div className="panel-head">
                <h2 id="open-title" className="h3">
                  05 · Open on {CHAIN.name}
                </h2>
              </div>
              {!bookLive() ? (
                <p className="note warn m-0" data-testid="not-deployed">
                  SheliumSealBook is not deployed yet, so opening is disabled. Everything above is real and runs now; save the sheet to open it once the contract is live.
                </p>
              ) : !address ? (
                <button type="button" className="btn mint" onClick={openWallet}>
                  Connect a wallet to open
                </button>
              ) : !onChain ? (
                <p className="note warn m-0">Switch the wallet to {CHAIN.name} (account menu, top right).</p>
              ) : (
                <div className="grid gap-4">
                  <dl className="kv">
                    <dt>{token?.symbol} in this wallet</dt>
                    <dd>{balance === null ? "…" : fmtEsc(balance)}</dd>
                    <dt>Allowance to the book</dt>
                    <dd>{allowance === null ? "…" : fmtEsc(allowance)}</dd>
                  </dl>
                  {(!enough || wrapTx.state.kind !== "idle") && sheet.side === "sell" ? (
                    <div>
                      <p className="body m-0">A sell escrows WHYPE. Wrap HYPE 1:1 first:</p>
                      <button
                        type="button"
                        className="btn line sm mt-2"
                        data-testid="wrap"
                        disabled={wrapTx.busy || enough}
                        onClick={() => wrapTx.run(`Wrap ${fmtBase(sheet.escrow)} HYPE`, { to: WHYPE.address, data: encodeFunctionData({ abi: WHYPE_ABI, functionName: "deposit" }), value: sheet.escrow - (balance ?? 0n) })}
                      >
                        {enough ? "Wrapped" : `Wrap ${fmtBase(sheet.escrow - (balance ?? 0n))} HYPE`}
                      </button>
                      <TxNote state={wrapTx.state} />
                    </div>
                  ) : null}
                  {!enough && sheet.side === "buy" ? <p className="note warn m-0">This wallet holds less USDC than the escrow.</p> : null}
                  <div className="flex flex-wrap gap-3">
                    <button type="button" className="btn line" disabled={approved || approveTx.busy || !token} onClick={() => token && approveTx.run(`Approve ${fmtEsc(sheet.escrow)}`, { to: token.address, data: encodeApprove(CONTRACTS.book, sheet.escrow) })} data-testid="approve">
                      {approved ? "Approved" : `1 · Approve ${token?.symbol}`}
                    </button>
                    <button type="button" className="btn mint" disabled={!approved || !enough || openTx.busy} onClick={doOpen} data-testid="open-order">
                      2 · Open the order
                    </button>
                  </div>
                  <TxNote state={approveTx.state} />
                  <TxNote state={openTx.state} />
                  <p className="index m-0">
                    Book{" "}
                    <a className="link" href={explorerAddress(CONTRACTS.book)} target="_blank" rel="noreferrer">
                      {CONTRACTS.book.slice(0, 10)}…
                    </a>{" "}
                    · the sheet is saved in this browser when the order opens · <Link className="link" href="/method">what each role can do</Link>
                  </p>
                </div>
              )}
            </section>
          </>
        ) : (
          <section className="panel">
            <h2 className="h3">What happens next</h2>
            <ol className="steps mt-5 p-0">
              <li>Your browser builds the sheet: tranche sizes, limits and random salts.</li>
              <li>You see exactly what the open() transaction would publish, decoded from its own bytes.</li>
              <li>Every tranche is quoted on the live HYPE/USDC pool.</li>
              <li>With the deployed book and a wallet: approve, open, then fill slot by slot.</li>
            </ol>
          </section>
        )}
      </div>
    </div>
  );
}
