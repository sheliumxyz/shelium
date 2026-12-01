"use client";

import { useState } from "react";

export type XItem = { title: React.ReactNode; body: React.ReactNode };

/* The reference's numbered list: one row open at a time, the open row lit with its number in the accent colour. */
export function XList({ items, start = 0 }: { items: XItem[]; start?: number }) {
  const [open, setOpen] = useState(start);
  return (
    <div className="xlist">
      {items.map((it, i) => (
        <div key={i}>
          <button type="button" aria-expanded={open === i} aria-controls={`x-${i}`} onClick={() => setOpen(open === i ? -1 : i)}>
            <span className="n">{String(i + 1).padStart(2, "0")}</span>
            <span>{it.title}</span>
          </button>
          <div id={`x-${i}`} className={`panel ${open === i ? "open" : ""}`}>
            <div>
              <div className="in">{it.body}</div>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
