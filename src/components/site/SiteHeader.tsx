"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { NAV, NAV_MORE } from "@/config/nav";
import { BRAND } from "@/config/brand";
import { Wordmark } from "@/components/site/Mark";
import { Roll } from "@/components/site/Roll";
import { NavWallet } from "@/components/wallet/WalletButton";
import { CaBox } from "@/components/site/CaCopy";

/*
 * The reference's header: logo left, a centred boxed nav (hairline border, 2 % fill, blur) with letter-roll links, the
 * action on the right. Ours puts the copy-CA pill and the wallet button on the right. Below 1080 px the nav moves into a
 * full-screen sheet behind a square 2x2 button; at 390 the header itself becomes a boxed bar, as in the reference.
 */
export function SiteHeader() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  useEffect(() => setOpen(false), [path]);
  const here = (href: string) => (path === href || path.startsWith(`${href}/`) ? "page" : undefined);
  return (
    <>
      <header className={`hd ${scrolled ? "scrolled" : ""}`}>
        <div className="hd-left">
          <Link href="/" aria-label={`${BRAND.name} home`} className="shrink-0">
            <Wordmark />
          </Link>
        </div>
        <nav aria-label="Main" className="navbox">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} aria-current={here(n.href)}>
              <Roll text={n.label} />
            </Link>
          ))}
        </nav>
        <div className="hd-right">
          <CaBox compact testid="ca-pill" className="hd-ca max-w-[230px]" />
          <NavWallet label="Connect" />
          <button type="button" className="menu-btn" aria-label={open ? "Close the menu" : "Open the menu"} aria-expanded={open} onClick={() => setOpen((v) => !v)} data-testid="menu-open">
            <i aria-hidden="true">
              <b />
              <b />
              <b />
              <b />
            </i>
          </button>
        </div>
      </header>
      <nav className={`sheet-menu ${open ? "open" : ""}`} aria-label="Main (small screens)" aria-hidden={!open} data-testid="menu">
        {[{ href: "/", label: "Home" }, ...NAV, ...NAV_MORE].map((n) => (
          <Link key={n.href} className="big" href={n.href} aria-current={path === n.href ? "page" : undefined} tabIndex={open ? 0 : -1} onClick={() => setOpen(false)}>
            {n.label}
          </Link>
        ))}
        <CaBox testid="menu-ca" className="mt-6" />
      </nav>
    </>
  );
}
