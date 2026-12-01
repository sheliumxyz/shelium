import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { DeployPanel } from "@/components/app/DeployPanel";
import { PageHead } from "@/components/site/PageHead";

export const metadata = { title: "Deploy (local only)", robots: { index: false, follow: false } };

// Owner tool, local only: on any public host this route is a 404.
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

export default async function DeployPage() {
  const host = (await headers()).get("host") ?? "";
  if (!LOCAL_HOST.test(host)) notFound();
  return (
    <>
      <PageHead index="Owner / Deploy" title="Deploy the book" accent="from your own wallet." lead="Local only. Sends the SheliumSealBook creation transaction from the connected wallet with the constructor arguments below, then shows what to paste into src/config/contracts.ts." />
      <div className="lane pb-24">
        <DeployPanel />
      </div>
    </>
  );
}
