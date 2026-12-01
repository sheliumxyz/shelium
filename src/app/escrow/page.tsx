import { PageHead } from "@/components/site/PageHead";
import { EscrowView } from "@/components/app/EscrowView";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  path: "/escrow",
  title: "Escrow held vs owed | Shelium",
  description: "What Shelium's book holds on Elysium against the escrow it owes to open orders, read live from the contract with the call behind each number.",
});

export default function EscrowPage() {
  return (
    <>
      <PageHead
        index="05 / Escrow"
        title="What the book holds."
        accent="What it owes."
        lead="The book keeps the escrow of open orders and nothing else. Its USDC and WHYPE balances must always cover the escrow it owes; the tests check that after every random sequence of opens, fills, cancels and reclaims."
      />
      <div className="lane pb-24">
        <EscrowView />
      </div>
    </>
  );
}
