"use client";

import { useCallback, useState } from "react";
import { explorerTx } from "@/config/brand";
import { useWallet } from "@/components/wallet/WalletProvider";
import { explain, waitForReceipt, type ReceiptLog } from "@/lib/client";

export type TxState =
  | { kind: "idle" }
  | { kind: "wallet"; label: string }
  | { kind: "pending"; label: string; hash: string; slow: boolean }
  | { kind: "done"; label: string; hash: string; logs: ReceiptLog[]; block: number }
  | { kind: "failed"; label: string; message: string; hash?: string };

/**
 * One write at a time: explicit gas + EIP-1559 fees and a balance check happen in WalletProvider.sendTransaction before the
 * wallet opens; then the receipt is awaited. After 60 s without a receipt the page says the wallet may not have broadcast it.
 */
export function useTx() {
  const { sendTransaction } = useWallet();
  const [state, setState] = useState<TxState>({ kind: "idle" });
  const run = useCallback(
    async (label: string, tx: { to?: string; data: `0x${string}` | string; value?: bigint }) => {
      setState({ kind: "wallet", label });
      let hash: string;
      try {
        hash = await sendTransaction(tx);
      } catch (e) {
        setState({ kind: "failed", label, message: explain(e) });
        return null;
      }
      setState({ kind: "pending", label, hash, slow: false });
      const slow = setTimeout(() => setState((s) => (s.kind === "pending" && s.hash === hash ? { ...s, slow: true } : s)), 60_000);
      try {
        const r = await waitForReceipt(hash, 180_000);
        clearTimeout(slow);
        if (!r.ok) {
          setState({ kind: "failed", label, message: "The transaction was included but reverted.", hash });
          return null;
        }
        setState({ kind: "done", label, hash, logs: r.logs, block: r.blockNumber });
        return r;
      } catch (e) {
        clearTimeout(slow);
        setState({ kind: "failed", label, message: explain(e), hash });
        return null;
      }
    },
    [sendTransaction],
  );
  const reset = useCallback(() => setState({ kind: "idle" }), []);
  return { state, run, reset, busy: state.kind === "wallet" || state.kind === "pending" };
}

export function TxNote({ state }: { state: TxState }) {
  if (state.kind === "idle") return null;
  if (state.kind === "wallet") return <p className="note mt-3" role="status">{state.label}: confirm in your wallet.</p>;
  if (state.kind === "pending")
    return (
      <p className={`note mt-3 ${state.slow ? "warn" : ""}`} role="status" data-testid="tx-pending">
        {state.label}: waiting for {state.hash.slice(0, 10)}…{" "}
        <a className="link" href={explorerTx(state.hash)} target="_blank" rel="noreferrer">
          explorer
        </a>
        {state.slow ? " · No receipt after 60 s: the wallet may not have broadcast it. Check the wallet's activity tab before sending again." : null}
      </p>
    );
  if (state.kind === "done")
    return (
      <p className="note good mt-3" role="status" data-testid="tx-done">
        {state.label}: included in block {state.block.toLocaleString("en-US")}.{" "}
        <a className="link" href={explorerTx(state.hash)} target="_blank" rel="noreferrer">
          View transaction
        </a>
      </p>
    );
  return (
    <p className="note bad mt-3" role="alert" data-testid="tx-failed">
      {state.label}: {state.message}
      {state.hash ? (
        <>
          {" "}
          <a className="link" href={explorerTx(state.hash)} target="_blank" rel="noreferrer">
            explorer
          </a>
        </>
      ) : null}
    </p>
  );
}
