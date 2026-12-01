import { notFound } from "next/navigation";
import { PageHead } from "@/components/site/PageHead";
import { OrderView } from "@/components/app/OrderView";
import { pageMeta } from "@/lib/seo";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return pageMeta({ path: `/book/${id}`, title: `Order #${id} | Shelium`, description: `Sealed order #${id} on Elysium: escrow, fills with proofs, and, for its trader or matcher, the sheet.`, noindex: true });
}

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d{1,9}$/.test(id) || Number(id) < 1) notFound();
  return (
    <>
      <PageHead index={`02 / Book / #${id}`} title={`Order #${id}.`} accent="Public facts, sealed slots." />
      <div className="lane pb-24">
        <OrderView id={Number(id)} />
      </div>
    </>
  );
}
