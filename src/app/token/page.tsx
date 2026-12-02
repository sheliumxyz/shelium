import type { Metadata } from "next";
import { PageHead } from "@/components/site/PageHead";
import { CaBox } from "@/components/site/CaCopy";
import { BRAND, CHAIN, LAUNCHPAD, TOKEN, buyUrl, chartUrl } from "@/config/brand";
import { pageMeta } from "@/lib/seo";
import { bookLive } from "@/config/contracts";

export const metadata: Metadata = pageMeta({
  path: "/token",
  title: `${BRAND.symbol} | ${BRAND.name}`,
  description: `${BRAND.symbol} is the ${BRAND.name} token on ${CHAIN.name}. Sealing, filling and checking proofs work without it; token features are a Concept.`,
});

export default function TokenPage() {
  const chart = chartUrl(BRAND.ca);
  const buy = buyUrl();
  return (
    <>
      <PageHead index="07 / Token" title={`${BRAND.symbol},`} accent="the project token." lead={`Token name ${BRAND.tokenName}, ticker ${BRAND.symbol}, on ${CHAIN.name} (gas ${CHAIN.nativeSymbol}). Launchpad: ${TOKEN.isLive ? LAUNCHPAD.name : "TBA"}.`} />
      <div className="lane pb-24 grid gap-6 max-w-[1000px]">
        <section className="panel grid gap-4">
          <div className="flex items-center gap-4">
            <img src="/brand/mark-tile.webp?v=f55418ce" alt={`${BRAND.symbol} token logo`} width={56} height={56} data-testid="token-logo" />
            <div>
              <p className="m-0 font-semibold">{BRAND.tokenName}</p>
              <p className="muted m-0">{BRAND.symbol}</p>
            </div>
          </div>
          <p className="index m-0">Contract address</p>
          <CaBox testid="token-ca" />
          <p className="body m-0">
            {TOKEN.isLive ? "This is the only address of the token. Anything else using the name is not it." : "Not published yet. Until it is, any address claiming to be the token is not it."} {BRAND.name} never sends direct messages first.
          </p>
          <div className="flex flex-wrap gap-3">
            {buy ? (
              <a className="btn mint" href={buy} target="_blank" rel="noreferrer">
                Chart
              </a>
            ) : (
              <span className="btn" aria-disabled="true">
                At launch
              </span>
            )}
            {chart ? null : <span className="index self-center">Chart and trading links appear here once the address is published.</span>}
          </div>
        </section>
        <section className="panel">
          <h2 className="h3">What works without the token</h2>
          <p className="body mt-3 mb-0">Everything that exists today: building a sheet, the visibility check, live pool quotes, opening and filling orders {bookLive() ? "on the deployed book" : "once the book is deployed"}, and checking any fill&apos;s proof. Checking a proof stays free.</p>
        </section>
        <section className="panel">
          <div className="panel-head">
            <h2 className="h3">Token features</h2>
            <span className="chip warn">Concept</span>
          </div>
          <p className="body m-0">
            Credits in {BRAND.symbol} for an execution-history API: one call that returns every fill of many orders with their proofs, for traders and desks who reconcile a lot of transactions. It is not built. It only makes sense once enough people use the book to need it, and the product runs without it until then. Holding {BRAND.symbol} gives no share of anything and no claim on the book.
          </p>
        </section>
      </div>
    </>
  );
}
