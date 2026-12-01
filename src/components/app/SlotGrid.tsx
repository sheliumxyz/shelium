"use client";

import { fmtBase, fmtQuote, type Sheet } from "@/lib/seal/sheet";

/*
 * The sheet as a grid, one square per slot: real tranches in green, padding dim, filled slots solid. This view exists only
 * where the sheet is (this browser or the matcher's): the chain sees none of it until a slot fills.
 */
export function SlotGrid({ sheet, filled, selected, onPick }: { sheet: Sheet; filled: Set<number>; selected?: number | null; onPick?: (index: number) => void }) {
  return (
    <div className="slots deal" data-testid="slot-grid">
      {sheet.slots.map((s) => {
        const real = s.baseAmount > 0n;
        const cls = `slot ${real ? "real" : ""} ${filled.has(s.index) ? "filled" : ""} ${selected === s.index ? "sel" : ""}`;
        const inner = (
          <>
            <span>#{String(s.index).padStart(2, "0")}</span>
            {real ? (
              <>
                <b>{fmtBase(s.baseAmount, 2)}</b>
                <span>{filled.has(s.index) ? "filled" : `≤ ${fmtQuote(s.quoteLimit, 0)}`}</span>
              </>
            ) : (
              <span>padding</span>
            )}
          </>
        );
        const style = { "--i": s.index } as React.CSSProperties;
        return onPick && real ? (
          <button key={s.index} type="button" className={cls} style={style} onClick={() => onPick(s.index)} aria-pressed={selected === s.index} data-testid={`slot-${s.index}`}>
            {inner}
          </button>
        ) : (
          <div key={s.index} className={cls} style={style} data-testid={`slot-${s.index}`}>
            {inner}
          </div>
        );
      })}
    </div>
  );
}
