"use client";

import { useState } from "react";
import { encodeAbiParameters, type Hex } from "viem";
import artifacts from "@/lib/contracts/artifacts.json";
import { CHAIN, explorerAddress } from "@/config/brand";
import { POOL_MANAGER, USDC, WHYPE } from "@/config/market";
import { useWallet } from "@/components/wallet/WalletProvider";
import { useWalletModal } from "@/components/wallet/WalletButton";
import { TxNote, useTx } from "@/components/app/useTx";

const ARGS = [WHYPE.address, USDC.address, POOL_MANAGER, true] as const;

export function DeployPanel() {
  const { address, onChain } = useWallet();
  const { open } = useWalletModal();
  const tx = useTx();
  const [out, setOut] = useState<{ address: string; block: number; hash: string } | null>(null);
  const creation = artifacts.contracts.SheliumSealBook.creation as Hex;
  const args = encodeAbiParameters([{ type: "address" }, { type: "address" }, { type: "address" }, { type: "bool" }], ARGS as unknown as [Hex, Hex, Hex, boolean]);
  const data = `${creation}${args.slice(2)}` as Hex;
  return (
    <section className="panel grid gap-4">
      <dl className="kv">
        <dt>Network</dt>
        <dd>
          {CHAIN.name} ({CHAIN.id})
        </dd>
        <dt>base (WHYPE)</dt>
        <dd>{WHYPE.address}</dd>
        <dt>quote (USDC)</dt>
        <dd>{USDC.address}</dd>
        <dt>poolManager</dt>
        <dd>{POOL_MANAGER}</dd>
        <dt>baseIsWrappedNative</dt>
        <dd>true</dd>
        <dt>Creation code</dt>
        <dd>{(creation.length - 2) / 2} bytes + 128 bytes of arguments</dd>
      </dl>
      {!address ? (
        <button type="button" className="btn mint" onClick={open}>
          Connect the deployer wallet
        </button>
      ) : (
        <button
          type="button"
          className="btn mint"
          disabled={!onChain || tx.busy}
          data-testid="deploy"
          onClick={async () => {
            const r = await tx.run("Deploy SheliumSealBook", { data });
            if (r?.contractAddress && tx.state.kind !== "failed") setOut({ address: r.contractAddress, block: r.blockNumber, hash: "" });
          }}
        >
          Deploy SheliumSealBook
        </button>
      )}
      <TxNote state={tx.state} />
      {out || tx.state.kind === "done" ? (
        <code className="code" data-testid="deploy-out">{`// src/config/contracts.ts\nbook: "${out?.address ?? ""}",\nblock: ${tx.state.kind === "done" ? tx.state.block : out?.block},\ntx: "${tx.state.kind === "done" ? tx.state.hash : ""}",\n\nnpm run verify-deployment -- --book ${out?.address ?? "<address>"} --book-tx ${tx.state.kind === "done" ? tx.state.hash : "<tx>"}\n${out ? explorerAddress(out.address) : ""}`}</code>
      ) : null}
    </section>
  );
}
