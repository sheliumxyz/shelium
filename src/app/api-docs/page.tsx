import { PageHead } from "@/components/site/PageHead";
import { BRAND } from "@/config/brand";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  path: "/api-docs",
  title: "API | Shelium",
  description: "Public read endpoints of Shelium: the live HYPE/USDC market on Elysium, the book of sealed orders, proof of deployment and health.",
});

const ROUTES = [
  { m: "GET", p: "/api/market", d: "Head block, gas price, the HYPE/USDC v4 pool (mid price in USDC units per HYPE, tick, fee, active liquidity) and quoter results for 1, 10 and 100 HYPE in both directions. 60 requests per minute per network; cached 10 s." },
  { m: "GET", p: "/api/book", d: "Every order of SheliumSealBook rebuilt from its events: trader, matcher, side, root, escrow opened and left, fills (slot, size, amounts, limit, salt, leaf, tx), status, plus the scanned block range and any gaps. ?id=<n> for one order, ?trader=0x… for one address." },
  { m: "GET", p: "/api/proof", d: "Chain id answered by the RPC, latest block, the book's address and whether code is there, event counts, heldVsOwed, the pair and pool, the token status, the build commit and the source repository." },
  { m: "GET", p: "/api/health", d: "ok + chain id + commit." },
  { m: "GET", p: "/api/chain", d: "Block, gas and pool mid for the header (a short form of /api/market)." },
  { m: "POST", p: "/api/rpc", d: "Read-only JSON-RPC relay used by this site's pages (eth_call to the book, pool manager, quoter, WHYPE, USDC; receipts; balances; gas estimates). It never sends a transaction. Budgeted per network." },
];

export default function ApiDocs() {
  return (
    <>
      <PageHead index="08 / API" title="Read it" accent="without the site." lead={`Every endpoint is public, read-only and rate limited. Nothing here holds a key or signs for anyone. Base URL ${BRAND.url}.`} />
      <div className="lane pb-24 grid gap-6">
        <section className="panel">
          <div className="tbl-wrap">
            <table className="tbl stack">
              <thead>
                <tr>
                  <th>Method</th>
                  <th>Path</th>
                  <th>Returns</th>
                </tr>
              </thead>
              <tbody>
                {ROUTES.map((r) => (
                  <tr key={r.p}>
                    <td data-k="Method" className="num">{r.m}</td>
                    <td data-k="Path" className="num">
                      {r.m === "GET" ? (
                        <a className="link" href={r.p}>
                          {r.p}
                        </a>
                      ) : (
                        r.p
                      )}
                    </td>
                    <td data-k="Returns">{r.d}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section className="panel">
          <h2 className="h3">A matcher script, outside the browser</h2>
          <p className="body mt-3">
            <code className="mono">examples/matcher.mjs</code> in the repository reads a sheet file, quotes each open slot on the pool and fills the ones that are inside their limit with <code className="mono">fillFromPool</code>, signing with a key you give it on your own machine. The end-to-end test runs it against a local fork of {""}
            Elysium.
          </p>
          <code className="code">{`MATCHER_KEY=0x… RPC_URL=https://rpc.elysium.kinetiq.xyz BOOK=0x… node examples/matcher.mjs sheet.json --dry-run`}</code>
        </section>
      </div>
    </>
  );
}
