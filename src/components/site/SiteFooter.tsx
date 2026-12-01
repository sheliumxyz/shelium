import Link from "next/link";
import { BRAND, CHAIN, hasGithub } from "@/config/brand";
import { CONTRACTS, bookLive } from "@/config/contracts";
import { POOL_MANAGER, USDC, WHYPE } from "@/config/market";
import { NAV, NAV_MORE } from "@/config/nav";
import { Mark } from "@/components/site/Mark";
import { CaBox } from "@/components/site/CaCopy";

/* The reference's footer invitation (huge heading, italic serif line, diagonal arrow) followed by plain link columns. */
export function SiteFooter() {
  return (
    <>
      <section className="invite wrap" aria-label="Seal an order">
        <Link href="/seal" className="go" data-reveal="">
          <h2 className="h2" style={{ fontSize: "clamp(44px, 5.6vw, 84px)" }}>
            Have an order
            <br />
            <span className="serif">in mind?</span>
          </h2>
          <svg className="arrow" width="96" height="96" viewBox="0 0 96 96" fill="none" stroke="currentColor" strokeWidth="7" aria-hidden="true">
            <path d="M14 82L80 16M30 14h52v52" />
          </svg>
        </Link>
        <p className="body mt-8 max-w-[520px]">Write a sheet, see what goes public before you sign, and check every fill yourself. No wallet needed to try the sheet.</p>
      </section>
      <footer className="foot wrap">
        <div className="foot-grid">
          <div className="grid gap-4 content-start">
            <span className="logo">
              <Mark /> {BRAND.name}
            </span>
            <p className="muted m-0 max-w-[360px]">{BRAND.slogan} {BRAND.tagline}</p>
            <CaBox testid="footer-ca" />
          </div>
          <div>
            <h4>Trade</h4>
            <ul>
              {NAV.map((n) => (
                <li key={n.href}>
                  <Link href={n.href}>{n.label}</Link>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h4>Check</h4>
            <ul>
              {NAV_MORE.map((n) => (
                <li key={n.href}>
                  <Link href={n.href}>{n.label}</Link>
                </li>
              ))}
              <li>
                <a href="/api/proof">/api/proof</a>
              </li>
              <li>
                <a href="/api/health">/api/health</a>
              </li>
              <li>
                <a href="/llms.txt">llms.txt</a>
              </li>
            </ul>
          </div>
          <div>
            <h4>On {CHAIN.name}</h4>
            <ul className="break">
              <li>
                {bookLive() ? (
                  <a href={`${CHAIN.explorer}/address/${CONTRACTS.book}?tab=logs`} target="_blank" rel="noreferrer">
                    SheliumSealBook
                  </a>
                ) : (
                  <span className="muted">SheliumSealBook: not deployed yet</span>
                )}
              </li>
              <li>
                <a href={`${CHAIN.explorer}/address/${POOL_MANAGER}`} target="_blank" rel="noreferrer">
                  v4 PoolManager
                </a>
              </li>
              <li>
                <a href={`${CHAIN.explorer}/token/${WHYPE.address}`} target="_blank" rel="noreferrer">
                  WHYPE
                </a>{" "}
                ·{" "}
                <a href={`${CHAIN.explorer}/token/${USDC.address}`} target="_blank" rel="noreferrer">
                  USDC
                </a>
              </li>
              {BRAND.hasX ? (
                <li>
                  <a href={BRAND.x} target="_blank" rel="noreferrer">
                    X {BRAND.xHandle}
                  </a>
                </li>
              ) : null}
              {hasGithub ? (
                <li>
                  <a href={BRAND.github} target="_blank" rel="noreferrer">
                    Source
                  </a>
                </li>
              ) : null}
            </ul>
          </div>
        </div>
        <div className="foot-bottom">
          <span>
            {CHAIN.name} · chain id {CHAIN.id} · gas {CHAIN.nativeSymbol}
          </span>
          <span>Not financial advice. Fills move real tokens; read what you sign.</span>
        </div>
      </footer>
    </>
  );
}
