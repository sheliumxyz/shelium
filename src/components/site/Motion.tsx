"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

/*
 * Site-wide motion (referensi/recon-ui/MOTION.txt):
 *   [data-reveal]  rises once in view (.in), --delay staggers;  [data-rows] children rise in sequence
 *   .story         sticky story: --p (0..1) on the section drives the stack; each .stmt gets --o from its band
 *   .tile          a pill follows the pointer (--x/--y)
 *   page change    column tiles rise from the bottom with a mint trail (internal links only)
 * Everything is visible by default: hidden start states apply only under html.motion, which MOTION_BOOT sets before paint
 * (and removes again if this never starts). Reduced motion: nothing moves. A hidden tab shows everything.
 */

const SEL = "[data-reveal],[data-rows]";

export function Motion() {
  const path = usePathname();
  const router = useRouter();
  const tiles = useRef<HTMLDivElement>(null);

  useEffect(() => {
    (window as unknown as { __shMotion?: boolean }).__shMotion = true;
    const root = document.documentElement;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      root.classList.remove("motion");
      return;
    }
    root.classList.add("motion");

    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          io.unobserve(e.target);
          e.target.classList.add("in");
        }
      },
      { rootMargin: "0px 0px -6% 0px", threshold: 0.06 },
    );
    const watched = new WeakSet<Element>();
    const observe = (scope: ParentNode) => {
      scope.querySelectorAll<HTMLElement>(SEL).forEach((el) => {
        if (watched.has(el)) return;
        watched.add(el);
        el.querySelectorAll<HTMLElement>(":scope[data-rows] > *").forEach((c, i) => c.style.setProperty("--i", String(i)));
        io.observe(el);
      });
    };
    observe(document);
    const mo = new MutationObserver((list) => {
      for (const m of list) m.addedNodes.forEach((n) => n instanceof HTMLElement && (n.matches(SEL) ? observe(n.parentElement ?? n) : observe(n)));
    });
    mo.observe(document.body, { childList: true, subtree: true });

    // Sticky story: progress through the section, then each statement's opacity from its own band of that progress.
    let raf = 0;
    const story = () => {
      raf = 0;
      const vh = window.innerHeight || 800;
      document.querySelectorAll<HTMLElement>(".story").forEach((s) => {
        const r = s.getBoundingClientRect();
        const total = Math.max(1, r.height - vh);
        const p = Math.min(1, Math.max(0, -r.top / total));
        s.style.setProperty("--p", p.toFixed(4));
        s.querySelectorAll<HTMLElement>(".stmt").forEach((st) => {
          const a = Number(st.dataset.from);
          const b = Number(st.dataset.to);
          const fade = 0.07;
          const o = p < a - fade || p > b + fade ? 0 : p < a ? (p - (a - fade)) / fade : p > b ? 1 - (p - b) / fade : 1;
          st.style.setProperty("--o", Math.max(0, Math.min(1, o)).toFixed(3));
        });
        s.querySelectorAll<HTMLElement>(".stack").forEach((st) => {
          st.style.setProperty("--fan", Math.min(1, p * 3).toFixed(3));
          const lift = Math.min(1, Math.max(0, (p - 0.5) * 4));
          st.style.setProperty("--lift", lift.toFixed(3));
          st.classList.toggle("opened", p > 0.48);
        });
      });
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(story);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    story();

    // Pointer-following pill inside tiles.
    const onMove = (e: PointerEvent) => {
      const t = (e.target as HTMLElement | null)?.closest?.<HTMLElement>(".tile");
      if (!t) return;
      const r = t.getBoundingClientRect();
      t.style.setProperty("--x", `${e.clientX - r.left}px`);
      t.style.setProperty("--y", `${e.clientY - r.top}px`);
    };
    document.addEventListener("pointermove", onMove, { passive: true });

    const onHide = () => {
      if (document.visibilityState !== "hidden") return;
      document.querySelectorAll<HTMLElement>(SEL).forEach((el) => el.classList.add("in"));
    };
    document.addEventListener("visibilitychange", onHide);
    onHide();
    return () => {
      io.disconnect();
      mo.disconnect();
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [path]);

  // Page transition on internal link clicks (same tab, no modifier keys, not a hash on this page).
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement | null)?.closest?.("a");
      if (!a || a.target || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || url.pathname.startsWith("/api/") || url.pathname.endsWith(".txt")) return;
      if (url.pathname === location.pathname) return;
      const el = tiles.current;
      if (!el || document.visibilityState === "hidden") return;
      e.preventDefault();
      el.classList.remove("run");
      void el.offsetWidth;
      el.classList.add("run");
      window.setTimeout(() => router.push(url.pathname + url.search + url.hash), 260);
      window.setTimeout(() => el.classList.remove("run"), 900);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [router]);

  return (
    <div ref={tiles} className="ptrans" aria-hidden="true">
      {Array.from({ length: 14 }, (_, i) => (
        <span key={i} style={{ "--i": i } as React.CSSProperties} />
      ))}
    </div>
  );
}
