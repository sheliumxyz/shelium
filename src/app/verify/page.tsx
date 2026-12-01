import { Suspense } from "react";
import { PageHead } from "@/components/site/PageHead";
import { VerifyFill, VerifySlot } from "@/components/app/VerifyFill";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  path: "/verify",
  title: "Verify a fill | Shelium",
  description: "Check any Shelium fill from its transaction alone: rebuild the sheet root from the calldata, compare it with the contract, and compare the amounts with the slot's limit. Free, in your browser.",
});

export default function VerifyPage() {
  return (
    <>
      <PageHead
        index="04 / Verify"
        title="Every fill carries"
        accent="its own proof."
        lead="Paste a fill transaction. This page reads the slot and its Merkle path from the transaction input, rebuilds the root here, compares it with the root the contract stores, and checks the amounts that moved against the slot's limit. Checking is free and needs no wallet or token."
      />
      <div className="lane pb-24 grid gap-6">
        <Suspense fallback={<p className="muted">Loading…</p>}>
          <VerifyFill />
        </Suspense>
        <VerifySlot />
      </div>
    </>
  );
}
