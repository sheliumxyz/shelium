"use client";

import { useCallback, useEffect, useState } from "react";
import { storageKey } from "@/config/storage";
import { fromJson, sheetRoot, toJson, type Sheet } from "@/lib/seal/sheet";

/*
 * Sheets kept in THIS browser (localStorage), keyed by their root. They are the private half of each order: without one,
 * nobody (including this site) can tell which slots of an order remain or how big they are. Export them to keep a copy.
 */

const KEY = storageKey("sheets");
const EVT = "shelium-sheets";

function readAll(): Sheet[] {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return [];
    const list = JSON.parse(raw) as unknown[];
    const out: Sheet[] = [];
    for (const j of list) {
      try {
        out.push(fromJson(j));
      } catch {
        // a damaged entry is skipped, never thrown
      }
    }
    return out;
  } catch {
    return [];
  }
}

function writeAll(list: Sheet[]) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(list.map(toJson)));
  } catch {
    // storage blocked: the sheet stays only in this page; the export still works
  }
  window.dispatchEvent(new Event(EVT));
}

export function saveSheet(s: Sheet) {
  const root = sheetRoot(s).toLowerCase();
  const list = readAll().filter((x) => sheetRoot(x).toLowerCase() !== root);
  writeAll([s, ...list].slice(0, 50));
}

export function removeSheet(root: string) {
  writeAll(readAll().filter((x) => sheetRoot(x).toLowerCase() !== root.toLowerCase()));
}

export function useSheets() {
  const [list, setList] = useState<Sheet[]>([]);
  const load = useCallback(() => setList(readAll()), []);
  useEffect(() => {
    load();
    window.addEventListener(EVT, load);
    window.addEventListener("storage", load);
    return () => {
      window.removeEventListener(EVT, load);
      window.removeEventListener("storage", load);
    };
  }, [load]);
  return list;
}

export function findSheet(list: Sheet[], root: string | null | undefined): Sheet | null {
  if (!root) return null;
  return list.find((s) => sheetRoot(s).toLowerCase() === root.toLowerCase()) ?? null;
}

export function downloadSheet(s: Sheet) {
  const blob = new Blob([JSON.stringify(toJson(s), null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `shelium-sheet-${s.orderId ?? sheetRoot(s).slice(2, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
