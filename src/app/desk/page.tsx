import { PageHead } from "@/components/site/PageHead";
import { DeskView } from "@/components/app/DeskView";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  path: "/desk",
  title: "Matcher desk | Shelium",
  description: "Load a sealed order's sheet, quote each slot on the live HYPE/USDC pool and fill it inside its limit, on the pool or from the matcher's own tokens.",
});

export default function DeskPage() {
  return (
    <>
      <PageHead
        index="03 / Desk"
        title="Hold the sheet."
        accent="Fill inside the limit."
        lead="For the matcher a trader names, and for the trader. Every slot is quoted on the live pool and pre-checked by the contract's own checkFill before any wallet opens. A slot fills at or inside its limit, or not at all."
      />
      <div className="lane pb-24">
        <p className="body mb-8 max-w-3xl">Shelium runs no matcher service. A matcher is any wallet the trader names on the order; this desk runs in that wallet&apos;s own browser, and nothing here is hosted or run for you by Shelium.</p>
        <DeskView />
      </div>
    </>
  );
}
