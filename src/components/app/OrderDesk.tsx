"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CHAIN, explorerAddress, explorerTx, shortAddress } from "@/config/brand";
import { CONTRACTS, bookLive } from "@/config/contracts";
import { USDC, WHYPE } from "@/config/market";
import { checkFillBits, erc20, orderOf, quoteNow, type OnchainOrder } from "@/lib/chain";
import { explain } from "@/lib/client";
import { reasonsOf } from "@/lib/seal/reasons";
import { fmtBase, fmtQuote, realSlots, sheetRoot, shareFragment, targetOf, unitPrice, type Sheet } from "@/lib/seal/sheet";
import { saveSheet } from "@/lib/seal/store";
import { ROUTE_MATCHER, ROUTE_POOL, encodeApprove, encodeCancel, encodeCheckFill, encodeFillMatcher, encodeFillPool, encodeReclaim, encodeSetMatcher } from "@/lib/seal/tx";
import { useJson } from "@/lib/useJson";
import { useWallet } from "@/components/wallet/WalletProvider";
import { useWalletModal } from "@/components/wallet/WalletButton";
import { TxNote, useTx } from "@/components/app/useTx";
import { SlotGrid } from "@/components/app/SlotGrid";
import { CopyChip } from "@/components/site/CaCopy";
import { parseUnits } from "viem";

export type PublicFill = { index: number; filler: string; route: number; baseAmount: string; quoteAmount: string; quoteLimit: string; tx: string; block: number };
type BookOrderJson = { deployed: boolean; order: { fills: PublicFill[]; openedTx: string; status: string } | null };

const ZERO = /^0x0{40}$/i;
const STATUS = ["", "open", "cancelled", "reclaimed"];

/*
 * One order, three views. Anyone: the public facts from the contract and its fill events. The trader or the matcher, when the
 * sheet is in this browser: every slot, the remaining size, and the fill / cancel controls. Every fill is checked with the
 * contract's own checkFill (an eth_call, free, no wallet) before a wallet is asked to sign.
 */
export function OrderDesk({ orderId, sheet: given }: { orderId: number | null; sheet: Sheet | null }) {
  const { address, onChain } = useWallet();
  const { open: openWallet } = useWalletModal();
  const [order, setOrder] = useState<OnchainOrder | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const id = orderId ?? given?.orderId ?? null;
  const { data: pub } = useJson<BookOrderJson>(bookLive() && id ? `/api/book?id=${id}&t=${tick}` : null, 30_000);
  const sheet = given;

  const reload = useCallback(() => setTick((n) => n + 1), []);
  useEffect(() => {
    if (!id || !bookLive()) return;
    orderOf(id).then(
      (o) => {
        setOrder(o);
        setLoadErr(o ? null : `No order #${id} on this book.`);
      },
      (e) => setLoadErr(explain(e)),
    );
  }, [id, tick]);

  const rootOk = sheet && order ? sheetRoot(sheet).toLowerCase() === order.root.toLowerCase() : null;
  const filled = useMemo(() => {
    const s = new Set<number>();
    if (order) for (let i = 0; i < 64; i++) if ((order.filledMask >> BigInt(i)) & 1n) s.add(i);
    return s;
  }, [order]);
  const isTrader = Boolean(address && order && address.toLowerCase() === order.trader.toLowerCase());
  const isMatcher = Boolean(address && order && !ZERO.test(order.matcher) && address.toLowerCase() === order.matcher.toLowerCase());
  const now = Math.floor(Date.now() / 1000);
  const expired = order ? now > Number(order.expiry) : false;
  const side = order ? (order.side === 0 ? "buy" : "sell") : (sheet?.side ?? "buy");
  const remaining = sheet && rootOk !== false ? realSlots(sheet).filter((s) => !filled.has(s.index)).reduce((a, s) => a + s.baseAmount, 0n) : null;

  // Remember an order's sheet in this browser once it is confirmed to match the chain.
  useEffect(() => {
    if (sheet && order && rootOk && id && (sheet.orderId !== id || !sheet.book)) saveSheet({ ...sheet, orderId: id, book: CONTRACTS.book });
  }, [sheet, order, rootOk, id]);

  const [pick, setPick] = useState<number | null>(null);
  const slot = sheet && pick !== null ? sheet.slots[pick] : null;
  const [poolQuote, setPoolQuote] = useState<bigint | null>(null);
  const [bits, setBits] = useState<{ pool: bigint | null; matcher: bigint | null }>({ pool: null, matcher: null });
  const [mPrice, setMPrice] = useState("");
  const fillTx = useTx();
  const approveTx = useTx();
  const adminTx = useTx();
  const [newMatcher, setNewMatcher] = useState("");

  useEffect(() => {
    if (!slot) return;
    setPoolQuote(null);
    quoteNow(side, slot.baseAmount).then(setPoolQuote, () => setPoolQuote(null));
    setMPrice(fmtQuote(slot.quoteLimit, 6).replace(/,/g, ""));
  }, [slot, side]);

  // Contract pre-check (checkFill) for both routes, as the connected wallet or, without one, as the trader.
  useEffect(() => {
    if (!slot || !sheet || !order || !id) return;
    const caller = address ?? order.trader;
    let q = 0n;
    try {
      q = parseUnits(mPrice || "0", 6);
    } catch {
      q = 0n;
    }
    Promise.all([checkFillBits(encodeCheckFill(id, sheet, slot.index, caller, ROUTE_POOL, 0n)), checkFillBits(encodeCheckFill(id, sheet, slot.index, ZERO.test(order.matcher) ? caller : order.matcher, ROUTE_MATCHER, q))]).then(
      ([p, m]) => setBits({ pool: p, matcher: m }),
      () => setBits({ pool: null, matcher: null }),
    );
  }, [slot, sheet, order, id, address, mPrice, tick]);

  const quoteFits = slot && poolQuote !== null ? (side === "buy" ? poolQuote <= slot.quoteLimit : poolQuote >= slot.quoteLimit) : null;
  const matcherQuote = (() => {
    try {
      return parseUnits(mPrice || "0", 6);
    } catch {
      return null;
    }
  })();

  async function fillPool() {
    if (!sheet || !slot || !id) return;
    const r = await fillTx.run(`Fill slot #${slot.index} on the pool`, { to: CONTRACTS.book, data: encodeFillPool(id, sheet, slot.index) });
    if (r) reload();
  }
  async function fillMatcher() {
    if (!sheet || !slot || !id || matcherQuote === null) return;
    const r = await fillTx.run(`Fill slot #${slot.index} from the matcher`, { to: CONTRACTS.book, data: encodeFillMatcher(id, sheet, slot.index, matcherQuote) });
    if (r) reload();
  }
  const deliverToken = side === "buy" ? WHYPE : USDC;
  const deliverAmount = slot ? (side === "buy" ? slot.baseAmount : (matcherQuote ?? 0n)) : 0n;
  const [deliverAllowance, setDeliverAllowance] = useState<bigint | null>(null);
  useEffect(() => {
    if (!isMatcher || !address || !bookLive()) return;
    erc20(deliverToken.address, "allowance", [address, CONTRACTS.book]).then(setDeliverAllowance, () => setDeliverAllowance(null));
  }, [isMatcher, address, deliverToken.address, approveTx.state.kind]);

  if (!bookLive() && !sheet) {
    return <p className="note warn">SheliumSealBook is not deployed yet, so there are no orders to show. Build a sheet on the Seal page; it works without the contract.</p>;
  }

  return (
    <div className="cols">
      <div className="grid gap-6 min-w-0">
        <section className="panel" aria-labelledby="pub-title" data-testid="order-public">
          <div className="panel-head">
            <h2 id="pub-title" className="h3">
              {id ? `Order #${id}` : "Sheet (not opened)"} · what everyone sees
            </h2>
            {order ? <span className={`chip ${order.status === 1 && !expired ? "mint" : "ghost"}`}>{order.status === 1 && expired ? "expired" : STATUS[order.status]}</span> : null}
          </div>
          {!bookLive() ? (
            <p className="note warn m-0">The book is not deployed yet: this sheet has no order on chain.</p>
          ) : !id ? (
            <p className="note m-0">This sheet has not been opened as an order yet. Its trader opens it from the Seal page (save the sheet, then build it again from the saved copy) or keeps it for later.</p>
          ) : loadErr ? (
            <p className="note bad m-0">{loadErr}</p>
          ) : !order ? (
            <p className="muted m-0">Reading the order…</p>
          ) : (
            <dl className="kv">
              <dt>Side</dt>
              <dd>{order.side === 0 ? "Buy HYPE with USDC" : "Sell HYPE for USDC"}</dd>
              <dt>Trader</dt>
              <dd>
                <a className="link" href={explorerAddress(order.trader)} target="_blank" rel="noreferrer">
                  {shortAddress(order.trader, 8, 6)}
                </a>
              </dd>
              <dt>Matcher</dt>
              <dd>{ZERO.test(order.matcher) ? "none (pool fills by the trader)" : shortAddress(order.matcher, 8, 6)}</dd>
              <dt>Escrow opened</dt>
              <dd>{order.side === 0 ? `${fmtQuote(order.escrowOpened)} USDC` : `${fmtBase(order.escrowOpened)} WHYPE`}</dd>
              <dt>Escrow left</dt>
              <dd data-testid="escrow-left">{order.side === 0 ? `${fmtQuote(order.escrow)} USDC` : `${fmtBase(order.escrow)} WHYPE`}</dd>
              <dt>Filled so far</dt>
              <dd data-testid="filled-public">
                {fmtBase(order.baseFilled)} HYPE for {fmtQuote(order.quoteFilled)} USDC in {order.fills} fill{order.fills === 1 ? "" : "s"}
              </dd>
              <dt>Expiry</dt>
              <dd>{new Date(Number(order.expiry) * 1000).toUTCString()}</dd>
              <dt>Sheet root</dt>
              <dd className="break">{order.root}</dd>
            </dl>
          )}
          <h3 className="index mt-8 mb-3">Fills (public, from the Filled events)</h3>
          {pub?.order?.fills?.length ? (
            <div className="tbl-wrap">
              <table className="tbl stack" data-testid="fills">
                <thead>
                  <tr>
                    <th>Slot</th>
                    <th>Size</th>
                    <th>Paid / received</th>
                    <th>Price per HYPE</th>
                    <th>Limit</th>
                    <th>Route</th>
                    <th>Proof</th>
                  </tr>
                </thead>
                <tbody>
                  {pub.order.fills.map((f) => (
                    <tr key={f.tx + f.index}>
                      <td data-k="Slot" className="num">#{f.index}</td>
                      <td data-k="Size" className="num">{fmtBase(BigInt(f.baseAmount))} HYPE</td>
                      <td data-k="Paid / received" className="num">{fmtQuote(BigInt(f.quoteAmount))} USDC</td>
                      <td data-k="Price per HYPE" className="num">{fmtQuote(unitPrice(BigInt(f.baseAmount), BigInt(f.quoteAmount)), 4)}</td>
                      <td data-k="Limit" className="num">{fmtQuote(BigInt(f.quoteLimit))} USDC</td>
                      <td data-k="Route">{f.route === 1 ? "pool" : "matcher"}</td>
                      <td data-k="Proof">
                        <Link className="link" href={`/verify?tx=${f.tx}`}>
                          Verify
                        </Link>{" "}
                        ·{" "}
                        <a className="link" href={explorerTx(f.tx)} target="_blank" rel="noreferrer">
                          tx
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted m-0">{bookLive() ? "No fills yet." : "None (not deployed)."}</p>
          )}
        </section>

        {sheet ? (
          <section className="panel" aria-labelledby="sheet-title" data-testid="order-private">
            <div className="panel-head">
              <h2 id="sheet-title" className="h3">
                The sheet · only {isMatcher ? "you (matcher) and the trader" : "you and your matcher"}
              </h2>
              {rootOk === false ? <span className="chip bad">Root mismatch</span> : rootOk ? <span className="chip mint">Root matches</span> : null}
            </div>
            {rootOk === false ? <p className="note bad">This sheet does not belong to order #{id}: its root differs from the one on chain.</p> : null}
            <dl className="kv mb-6">
              <dt>Target</dt>
              <dd>{fmtBase(targetOf(sheet))} HYPE</dd>
              <dt>Remaining (not public)</dt>
              <dd data-testid="remaining">{remaining === null ? "—" : `${fmtBase(remaining)} HYPE in ${realSlots(sheet).filter((s) => !filled.has(s.index)).length} slots`}</dd>
            </dl>
            <SlotGrid sheet={sheet} filled={filled} selected={pick} onPick={setPick} />
            <p className="index mt-3 mb-0">Pick a green slot to quote and fill it.</p>
          </section>
        ) : (
          <section className="panel">
            <p className="body m-0">
              The sheet of this order is not in this browser, so its remaining size and its slots are not known here, by design. The trader (or the matcher) can open it from a saved sheet, a sheet file or a matcher link on the <Link className="link" href="/desk">Desk</Link>.
            </p>
          </section>
        )}
      </div>

      <div className="grid gap-6 min-w-0">
        {sheet && slot ? (
          <section className="panel" aria-labelledby="slot-title" data-testid="slot-panel">
            <div className="panel-head">
              <h2 id="slot-title" className="h3">
                Slot #{slot.index}
              </h2>
              {filled.has(slot.index) ? <span className="chip mint">filled</span> : null}
            </div>
            <dl className="kv">
              <dt>Size</dt>
              <dd>{fmtBase(slot.baseAmount)} HYPE</dd>
              <dt>Limit</dt>
              <dd>
                {side === "buy" ? "pay at most" : "receive at least"} {fmtQuote(slot.quoteLimit)} USDC
              </dd>
              <dt>Pool now</dt>
              <dd data-testid="slot-quote">{poolQuote === null ? "…" : `${fmtQuote(poolQuote)} USDC (${fmtQuote(unitPrice(slot.baseAmount, poolQuote), 4)} per HYPE)`}</dd>
              <dt>Inside the limit?</dt>
              <dd>{quoteFits === null ? "…" : quoteFits ? <span className="good">yes</span> : <span className="warn">no, wait or let it expire</span>}</dd>
            </dl>

            <h3 className="index mt-6 mb-2">Pool route · contract pre-check (checkFill)</h3>
            {!order ? (
              <p className="muted m-0">{!bookLive() ? "Book not deployed yet." : !id ? "Not opened yet." : "Waiting for the order."}</p>
            ) : bits.pool === null ? (
              <p className="muted m-0">Checking…</p>
            ) : bits.pool === 0n ? (
              <p className="good m-0" data-testid="check-pool">Passes every check{address ? "" : " (checked as the trader)"}; the price is checked again by the pool at execution.</p>
            ) : (
              <ul className="note warn m-0 pl-8" data-testid="check-pool">
                {reasonsOf(bits.pool).map((r) => (
                  <li key={r.name}>{r.text}</li>
                ))}
              </ul>
            )}
            {order && (isTrader || isMatcher) ? (
              <button type="button" className="btn mint mt-4" disabled={fillTx.busy || bits.pool !== 0n || !onChain} onClick={fillPool} data-testid="fill-pool">
                Fill on the pool
              </button>
            ) : order && !address ? (
              <button type="button" className="btn line mt-4" onClick={openWallet}>
                Connect the trader or matcher wallet
              </button>
            ) : null}
            <details className="mt-4">
              <summary className="index cursor-pointer">Dry run: fillFromPool calldata</summary>
              <code className="code mt-2">{id ? encodeFillPool(id, sheet, slot.index) : "not opened yet"}</code>
            </details>

            {order && !ZERO.test(order.matcher) ? (
              <>
                <h3 className="index mt-8 mb-2">Matcher route · the matcher delivers from its wallet</h3>
                <label className="field">
                  <span>{side === "buy" ? "USDC the matcher takes (≤ limit)" : "USDC the matcher pays (≥ limit)"}</span>
                  <input inputMode="decimal" value={mPrice} onChange={(e) => setMPrice(e.target.value)} data-testid="matcher-price" />
                </label>
                {bits.matcher === null ? null : bits.matcher === 0n ? (
                  <p className="good mt-2 mb-0">Passes every check as the matcher.</p>
                ) : (
                  <ul className="note warn mt-2 mb-0 pl-8">
                    {reasonsOf(bits.matcher).map((r) => (
                      <li key={r.name}>{r.text}</li>
                    ))}
                  </ul>
                )}
                {isMatcher ? (
                  <div className="flex flex-wrap gap-3 mt-4">
                    <button type="button" className="btn line" disabled={approveTx.busy || (deliverAllowance ?? 0n) >= deliverAmount} onClick={() => approveTx.run(`Approve ${deliverToken.symbol}`, { to: deliverToken.address, data: encodeApprove(CONTRACTS.book, deliverAmount) })} data-testid="matcher-approve">
                      {(deliverAllowance ?? 0n) >= deliverAmount ? `${deliverToken.symbol} approved` : `1 · Approve ${deliverToken.symbol}`}
                    </button>
                    <button type="button" className="btn mint" disabled={fillTx.busy || bits.matcher !== 0n || (deliverAllowance ?? 0n) < deliverAmount} onClick={fillMatcher} data-testid="fill-matcher">
                      2 · Deliver and fill
                    </button>
                  </div>
                ) : null}
                <TxNote state={approveTx.state} />
              </>
            ) : null}
            <TxNote state={fillTx.state} />
          </section>
        ) : null}

        {order ? (
          <section className="panel" aria-labelledby="ctl-title">
            <div className="panel-head">
              <h2 id="ctl-title" className="h3">
                Controls
              </h2>
              <span className="index">{isTrader ? "you are the trader" : isMatcher ? "you are the matcher" : address ? "you are a reader" : "no wallet"}</span>
            </div>
            <ul className="body m-0 pl-5 grid gap-2">
              <li>Trader: cancel at any time (the unfilled escrow returns), change the matcher.</li>
              <li>Matcher: fill open slots inside their limits. Nothing else.</li>
              <li>Anyone, after expiry: send the escrow back to the trader.</li>
            </ul>
            {isTrader && order.status === 1 ? (
              <div className="grid gap-3 mt-5">
                <button type="button" className="btn danger" disabled={adminTx.busy} onClick={async () => (await adminTx.run(`Cancel order #${id}`, { to: CONTRACTS.book, data: encodeCancel(id!) })) && reload()} data-testid="cancel">
                  Cancel and take back the escrow
                </button>
                <div className="flex flex-wrap gap-2">
                  <input className="input flex-1 min-w-[200px]" placeholder="new matcher 0x… (empty = none)" value={newMatcher} onChange={(e) => setNewMatcher(e.target.value.trim())} />
                  <button type="button" className="btn line" disabled={adminTx.busy || (newMatcher !== "" && !/^0x[0-9a-fA-F]{40}$/.test(newMatcher))} onClick={async () => (await adminTx.run("Change the matcher", { to: CONTRACTS.book, data: encodeSetMatcher(id!, newMatcher) })) && reload()}>
                    Set matcher
                  </button>
                </div>
                {sheet ? <CopyChip value={`${location.origin}/desk#${shareFragment({ ...sheet, orderId: id, book: CONTRACTS.book })}`} label="Copy matcher link (whole sheet)" /> : null}
              </div>
            ) : null}
            {order.status === 1 && expired ? (
              <button type="button" className="btn line mt-5" disabled={adminTx.busy || !address} onClick={async () => (await adminTx.run(`Reclaim order #${id} for its trader`, { to: CONTRACTS.book, data: encodeReclaim(id!) })) && reload()} data-testid="reclaim">
                Return the escrow to the trader
              </button>
            ) : null}
            <TxNote state={adminTx.state} />
          </section>
        ) : null}
        <p className="index m-0">
          {CHAIN.name} · book {bookLive() ? shortAddress(CONTRACTS.book) : "not deployed yet"} ·{" "}
          <Link className="link" href="/verify">
            verify a fill
          </Link>
        </p>
      </div>
    </div>
  );
}
