import Link from "next/link";
import { BookTile, HeroLive, PoolTile } from "@/components/home/Live";
import { XList } from "@/components/home/XList";
import { ArrowUpRight } from "@/components/site/Icons";
import { JsonLd } from "@/components/JsonLd";
import { BRAND, CHAIN } from "@/config/brand";
import { appLd, pageMeta } from "@/lib/seo";
import { HOME_DESCRIPTION, HOME_TITLE } from "@/lib/seo";

export const metadata = pageMeta({ path: "/", title: HOME_TITLE, description: HOME_DESCRIPTION });

const words = (text: string, from = 0) =>
  text.split(" ").map((w, i) => (
    <span key={i} className="w" style={{ "--i": from + i } as React.CSSProperties}>
      {w}&nbsp;
    </span>
  ));

const PLATES = ["slot 03", "slot 11", "slot 06", "slot 14", "slot 01", "slot 09", "slot 12", "slot 04"];

export default function Home() {
  return (
    <>
      <JsonLd data={appLd} />
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-glow" aria-hidden="true" />
        <div className="hero-in">
          <h1 id="hero-title" className="h1 rise">
            {words("Designing private spot orders")}
            <br />
            {words("for", 4)}
            <span className="w serif" style={{ "--i": 5 } as React.CSSProperties}>
              {CHAIN.name}.
            </span>
          </h1>
          <p className="lede rise">
            <span className="w" style={{ "--i": 7 } as React.CSSProperties}>
              {BRAND.tagline} Split a HYPE/USDC order into sealed tranches; only a hash of the sheet and the escrow go on chain.
            </span>
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <Link href="/seal" className="btn mint" data-testid="hero-seal">
              Seal an order
            </Link>
            <Link href="/method" className="btn">
              What goes public
            </Link>
          </div>
          <HeroLive />
        </div>
        <div className="ribbon" aria-hidden="true">
          <div className="ribbon-track">
            {[0, 1].map((k) => (
              <ul key={k}>
                <li>
                  Chain <span className="serif">{CHAIN.id}</span>
                </li>
                <li>
                  Up to <span className="serif">64</span> slots
                </li>
                <li>
                  HYPE/USDC <span className="serif">v4</span>
                </li>
                <li>
                  One root <span className="serif">public</span>
                </li>
                <li>
                  Proof per <span className="serif">fill</span>
                </li>
                <li>
                  No <span className="serif">admin</span>
                </li>
              </ul>
            ))}
          </div>
        </div>
      </section>

      <section className="story" aria-label="How a sealed order works">
        <div className="story-pin">
          <div className="story-glow" aria-hidden="true" />
          <div className="stack" aria-hidden="true">
            {PLATES.map((p, k) => (
              <div key={p} className={`plate ${k === 3 ? "open" : ""}`} style={{ "--k": k } as React.CSSProperties}>
                <span>{p}</span>
                <span>{k === 3 ? "filled" : "sealed"}</span>
              </div>
            ))}
            <span className="root">public: one root hash</span>
          </div>
          <div className="stmt c" data-from="0" data-to="0.2">
            <h2 className="h2">
              It starts with
              <br />
              <span className="serif">a sheet.</span>
            </h2>
            <p>You set a target, the worst price you accept and an expiry. Your browser splits it into tranches and hides them among padding slots.</p>
          </div>
          <div className="stmt r" data-from="0.28" data-to="0.45">
            <h2 className="h2">
              Only a root
              <br />
              <span className="serif">goes public.</span>
            </h2>
            <p>The chain sees a 32-byte hash of every slot and the escrow. Not the target, not the price, not how many slots are real.</p>
          </div>
          <div className="stmt l" data-from="0.53" data-to="0.7">
            <h2 className="h2">
              Each fill opens
              <br />
              <span className="serif">one slot.</span>
            </h2>
            <p>A fill reveals one tranche and its limit, and the contract refuses it if the pool or the matcher asks more than that limit.</p>
          </div>
          <div className="stmt b" data-from="0.78" data-to="1">
            <h2 className="h2">
              A proof for
              <br />
              <span className="serif">every fill.</span>
            </h2>
            <p>The fill transaction carries the slot and its Merkle path. Anyone can rebuild the root from it, free, on the Verify page.</p>
          </div>
        </div>
      </section>

      <section className="sec lane" aria-labelledby="live-title">
        <div className="sec-head">
          <h2 id="live-title" className="h2" data-reveal="">
            Read from
            <br />
            <span className="serif">{CHAIN.name}.</span>
          </h2>
          <div className="side">
            <p className="index m-0">
              <b>Read from the chain</b> / pool and book
            </p>
            <Link href="/escrow" className="btn line">
              Held vs owed <ArrowUpRight size={14} />
            </Link>
          </div>
        </div>
        <div className="tiles">
          <PoolTile />
          <BookTile />
          <div className="tile w7" data-reveal="">
            <Link className="tile-face" href="/seal" data-testid="try-tile">
              <span className="zoom" aria-hidden="true" />
              <div className="tags">
                <span className="chip">No wallet needed</span>
              </div>
              <p className="index m-0">The order&apos;s own example</p>
              <p className="h3 m-0 max-w-[520px]">
                Target 100 HYPE, five tranches, sixteen slots. See the root, what a matcher reads and what the public would see, with each tranche quoted on the live pool.
              </p>
              <span className="follow" aria-hidden="true">
                Build it <ArrowUpRight size={14} />
              </span>
            </Link>
            <div className="tile-foot">
              <span className="h3">
                Build a sheet <ArrowUpRight size={18} />
              </span>
              <span className="muted text-[13px]">runs in your browser</span>
            </div>
          </div>
        </div>
      </section>

      <section className="sec lane glow-side" aria-labelledby="who-title">
        <p className="index mb-8">
          <b>03</b> / Who sees what
        </p>
        <div className="split">
          <div data-reveal="">
            <h2 id="who-title" className="h2">
              What is public.
              <br />
              <span className="serif">What stays sealed.</span>
            </h2>
            <p className="body mt-8 max-w-[520px]">
              Every row on the Seal page is read back from the bytes your wallet would sign, so the list is never a description of some other order. Three audiences, three different views of the same order.
            </p>
          </div>
          <div data-reveal="" style={{ "--delay": "120ms" } as React.CSSProperties}>
            <XList
              items={[
                {
                  title: (
                    <>
                      The <span className="serif">public</span>
                    </>
                  ),
                  body: "Your address, the side, the escrow (an upper bound, rounded up), the expiry, the matcher address and the sheet root. After each fill: that one slot's size, limit and the amounts that moved.",
                },
                {
                  title: (
                    <>
                      Your <span className="serif">matcher</span>
                    </>
                  ),
                  body: "Everything in the sheet you hand over: the target, every tranche and its limit, and so the remaining size. A matcher can fill a slot at or inside its limit and nothing else: it cannot cancel, move escrow or change a slot.",
                },
                {
                  title: (
                    <>
                      Only <span className="serif">you</span>
                    </>
                  ),
                  body: "The salts and the sheet file stay in your browser unless you export them. You alone can cancel, and you get back every unit of escrow that was not filled.",
                },
              ]}
            />
          </div>
        </div>
      </section>

      <section className="sec tight lane" aria-labelledby="check-title">
        <div className="split">
          <p className="index m-0">
            <b>04</b> / Check it yourself
          </p>
          <div className="grid gap-6" data-rows="">
            {[
              { href: "/verify", k: "Verify", t: "Rebuild a fill's root from its transaction" },
              { href: "/escrow", k: "Escrow", t: "Tokens held against escrow owed, read live" },
              { href: "/api/proof", k: "Proof", t: "Chain id, block, contract, event counts as JSON" },
            ].map((r) => (
              <a key={r.href} href={r.href} className="flex items-center gap-6 group">
                <span className="grid h-[52px] w-[52px] shrink-0 place-items-center border border-[var(--line-2)] bg-[var(--fill)] mono text-[13px] transition-colors group-hover:border-[var(--mint)]">{r.k.slice(0, 2)}</span>
                <span>
                  <span className="serif block text-[18px] text-[var(--muted)]">{r.k}</span>
                  <span className="text-[20px] group-hover:text-[var(--mint)] transition-colors">{r.t}</span>
                </span>
              </a>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
