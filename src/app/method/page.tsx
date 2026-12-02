import Link from "next/link";
import { PageHead } from "@/components/site/PageHead";
import { WhoTable } from "@/components/app/WhoTable";
import { CHAIN } from "@/config/brand";
import { CONTRACTS, bookLive } from "@/config/contracts";
import { POOL_ID, POOL_MANAGER, USDC, WHYPE } from "@/config/market";
import { fillVisibility } from "@/lib/seal/visibility";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  path: "/method",
  title: "Method, powers and limits | Shelium",
  description: "How a Shelium sealed order works on Elysium: the sheet, the Merkle root, the two fill routes, what each role can do, what becomes public and what Shelium does not claim.",
});

const POWERS = [
  { who: "Trader", can: "Open an order (root, escrow, expiry, matcher). Fill own slots on the pool. Cancel at any time and get back every unit of unfilled escrow. Change or remove the matcher.", cannot: "Change a slot after opening (the root is fixed)." },
  { who: "Matcher", can: "Fill an open slot of an order that names it, on the pool or by delivering from its own wallet, at or inside that slot's limit.", cannot: "Cancel, take escrow beyond a slot's own amount, raise a limit, fill padding, fill after expiry." },
  { who: "Anyone", can: "Read every order and fill. After expiry, call reclaim(), which can only pay the escrow back to the trader.", cannot: "Fill, cancel or redirect anything." },
  { who: "Shelium (us)", can: "Nothing on chain. The book has no owner, no admin key, no fee, no pause and no upgrade.", cannot: "Touch escrow, see sheets kept in your browser, or stop an order." },
];

export default function MethodPage() {
  return (
    <>
      <PageHead
        index="06 / Method"
        title="How it works,"
        accent="and what it does not claim."
        lead="One pair (WHYPE/USDC) on Elysium, one contract, two fill routes, and a proof in every fill transaction. This page lists every power each role has and every field that becomes public."
      />
      <div className="lane pb-24 grid gap-6">
        <section className="panel" data-reveal="">
          <h2 className="h3">The flow</h2>
          <ol className="steps mt-5 p-0">
            <li>
              <span>
                <b>Sheet.</b> Your browser splits the target into tranches (size + limit), places them at random positions among 8 to 64 slots, fills the rest with padding (size 0, which can never fill) and gives every slot a random 32-byte salt.
              </span>
            </li>
            <li>
              <span>
                <b>Root.</b> Each slot is hashed to a leaf (keccak of keccak of index, size, limit, salt) and the leaves to one Merkle root. Only the root goes on chain.
              </span>
            </li>
            <li>
              <span>
                <b>Open.</b> open(side, root, escrow, expiry, matcher) moves the escrow into SheliumSealBook: USDC for a buy, WHYPE for a sell. The escrow can be rounded up; the surplus returns on cancel.
              </span>
            </li>
            <li>
              <span>
                <b>Fill.</b> A fill presents one slot and its Merkle path. The contract checks the path against the root, that the slot is real and unfilled, that the order is open and not expired, and who is calling. Pool route: it swaps on a hookless Uniswap v4 pool of the pair and refuses if the pool takes more (buy) or gives less (sell) than the slot&apos;s limit, checked on the pool&apos;s own balance delta. Matcher route: the matcher sends the other side straight to you, at a price inside the limit.
              </span>
            </li>
            <li>
              <span>
                <b>Proof.</b> The fill transaction carries the slot and path; the Filled event repeats the slot and the amounts. <Link className="link" href="/verify">Verify</Link> rebuilds the root from them in your browser.
              </span>
            </li>
          </ol>
        </section>

        <section className="panel" data-reveal="">
          <h2 className="h3">Every power, by role</h2>
          <div className="tbl-wrap mt-5">
            <table className="tbl stack">
              <thead>
                <tr>
                  <th>Role</th>
                  <th>Can</th>
                  <th>Cannot</th>
                </tr>
              </thead>
              <tbody>
                {POWERS.map((p) => (
                  <tr key={p.who}>
                    <td data-k="Role">{p.who}</td>
                    <td data-k="Can">{p.can}</td>
                    <td data-k="Cannot">{p.cannot}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="panel" data-reveal="">
          <h2 className="h3">What one fill makes public</h2>
          <p className="body mt-3">What opening an order makes public is shown on the Seal page, read back from your own transaction. A fill adds:</p>
          <WhoTable rows={fillVisibility()} />
        </section>

        <section className="panel" data-reveal="">
          <h2 className="h3">Limits and trade-offs (read these)</h2>
          <ul className="body mt-4 grid gap-3 pl-5">
            <li>The escrow amount is public. It is an upper bound on what the order can spend or sell, not the target; rounding helps but does not hide the order of magnitude.</li>
            <li>Every filled slot is public: its size, its limit and the price paid. Over many fills, observers learn more. Uneven sizes and padding make the pattern less obvious; they do not make it invisible.</li>
            <li>The proof length shows the sheet&apos;s slot count (a power of two) at the first fill, not how many slots are real.</li>
            <li>Shelium runs no matcher service. Nothing is hosted by us that fills orders: a fill comes from the trader on the pool, or from a matcher, which is simply any wallet the trader names when opening the order (or later). If no one fills a slot, it stays open until you cancel or it expires.</li>
            <li>Your matcher reads the whole sheet: the target, every limit and the remaining size. Name only a matcher you are willing to show that to. Anyone holding the sheet link can read it too; only the matcher address can use it.</li>
            <li>A pool fill is an ordinary swap once it is broadcast. Someone who sees it pending could move the pool price up to your slot&apos;s limit before it lands; the limit is the most you can lose to that. Set limits you accept.</li>
            <li>Native HYPE is not held: the book uses WHYPE and wraps or unwraps inside a pool fill. USDC on {CHAIN.name} is controlled by its issuer, who can freeze addresses; a frozen trader cannot receive refunds in USDC.</li>
            <li>One pair only (WHYPE/USDC). Smart contracts can fail in ways tests miss: use amounts you can afford to lose.</li>
          </ul>
        </section>

        <section className="panel" data-reveal="">
          <h2 className="h3">Addresses</h2>
          <dl className="kv mt-4">
            <dt>SheliumSealBook</dt>
            <dd>{bookLive() ? CONTRACTS.book : "not deployed yet"}</dd>
            <dt>WHYPE (base)</dt>
            <dd>{WHYPE.address}</dd>
            <dt>USDC (quote)</dt>
            <dd>{USDC.address}</dd>
            <dt>v4 PoolManager</dt>
            <dd>{POOL_MANAGER}</dd>
            <dt>Default pool (HYPE/USDC 0.30 %, no hooks)</dt>
            <dd>{POOL_ID}</dd>
          </dl>
        </section>
      </div>
    </>
  );
}
