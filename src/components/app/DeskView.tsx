"use client";

import { useEffect, useState } from "react";
import { CONTRACTS, bookLive } from "@/config/contracts";
import { fromFragment, fromJson, fmtBase, sheetRoot, targetOf, type Sheet } from "@/lib/seal/sheet";
import { useSheets } from "@/lib/seal/store";
import { OrderDesk } from "@/components/app/OrderDesk";

/*
 * The matcher's desk (and the trader's): load a sheet from a matcher link (the data after "#", never sent to any server), a
 * sheet file, pasted JSON, or this browser's saved sheets; then quote and fill its slots.
 */
export function DeskView() {
  const saved = useSheets();
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [paste, setPaste] = useState("");

  useEffect(() => {
    const load = () => {
      if (!location.hash) return;
      try {
        const s = fromFragment(location.hash);
        if (s) {
          setSheet(s);
          setErr(null);
        }
      } catch (e) {
        setErr(`The link's sheet could not be read: ${(e as Error).message}`);
      }
    };
    load();
    window.addEventListener("hashchange", load);
    return () => window.removeEventListener("hashchange", load);
  }, []);

  const applyText = (text: string) => {
    try {
      setSheet(fromJson(JSON.parse(text)));
      setErr(null);
    } catch (e) {
      setErr(`Not a sheet: ${(e as Error).message}`);
    }
  };

  const onBook = sheet?.orderId && sheet.book && bookLive() && sheet.book.toLowerCase() === CONTRACTS.book.toLowerCase() ? sheet.orderId : null;

  return (
    <div className="grid gap-6">
      <section className="panel" aria-labelledby="load-title">
        <div className="panel-head">
          <h2 id="load-title" className="h3">
            Load a sheet
          </h2>
          {sheet ? (
            <span className="index" data-testid="desk-loaded">
              loaded · {fmtBase(targetOf(sheet))} HYPE · root {sheetRoot(sheet).slice(0, 10)}…{onBook ? ` · order #${onBook}` : " · not opened on this book"}
            </span>
          ) : null}
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <label className="field">
            <span>Paste a sheet (JSON)</span>
            <textarea value={paste} onChange={(e) => setPaste(e.target.value)} placeholder='{"v":1,"side":"buy",…}' data-testid="desk-paste" />
            <button type="button" className="btn line sm mt-2 justify-self-start" onClick={() => applyText(paste)} disabled={!paste.trim()}>
              Use pasted sheet
            </button>
          </label>
          <div className="grid gap-4 content-start">
            <label className="field">
              <span>Or a sheet file</span>
              <input
                type="file"
                accept="application/json,.json"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  if (f.size > 200_000) return setErr("That file is too large to be a sheet.");
                  applyText(await f.text());
                }}
              />
            </label>
            <label className="field">
              <span>Or a sheet saved in this browser</span>
              <select
                value=""
                onChange={(e) => {
                  const s = saved.find((x) => sheetRoot(x) === e.target.value);
                  if (s) setSheet(s);
                }}
              >
                <option value="">{saved.length ? `${saved.length} saved` : "none saved"}</option>
                {saved.map((s) => (
                  <option key={sheetRoot(s)} value={sheetRoot(s)}>
                    {s.side} {fmtBase(targetOf(s))} HYPE {s.orderId ? `· order #${s.orderId}` : "· not opened"}
                  </option>
                ))}
              </select>
            </label>
            <p className="index m-0">A matcher link opens here by itself. Whoever holds a sheet can read its target and limits; only the order&apos;s matcher or trader address can fill.</p>
          </div>
        </div>
        {err ? <p className="note bad mt-4 mb-0">{err}</p> : null}
      </section>
      {sheet ? <OrderDesk orderId={onBook} sheet={sheet} /> : null}
    </div>
  );
}
