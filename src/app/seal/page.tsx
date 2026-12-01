import { PageHead } from "@/components/site/PageHead";
import { SealComposer } from "@/components/app/SealComposer";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  path: "/seal",
  title: "Seal an order | Shelium",
  description: "Split a HYPE/USDC order into sealed tranches in your browser, see exactly what the open transaction publishes, and quote each tranche on the live Elysium pool.",
});

export default function SealPage() {
  return (
    <>
      <PageHead
        index="01 / Seal"
        title="Write the sheet."
        accent="Publish only its root."
        lead="Set a target, the worst price you accept and an expiry. Your browser splits the order into tranches, hides them among padding slots and shows, field by field, who would see what. No wallet needed until you open the order."
      />
      <div className="lane pb-24">
        <SealComposer />
      </div>
    </>
  );
}
