import { PageHead } from "@/components/site/PageHead";
import { BookList } from "@/components/app/BookList";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  path: "/book",
  title: "The public book | Shelium",
  description: "Every sealed order on Shelium's book on Elysium, rebuilt from the contract's own events: escrow, fills and status. Targets and remaining sizes are not on chain.",
});

export default function BookPage() {
  return (
    <>
      <PageHead
        index="02 / Book"
        title="What the chain knows."
        accent="And what it never will."
        lead="Each order as the contract records it: trader, side, escrow, fills and status. The target and the remaining size are not here because they are not on chain. Your own sheets, kept in this browser, are listed below."
      />
      <div className="lane pb-24">
        <BookList />
      </div>
    </>
  );
}
