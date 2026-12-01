"use client";

import { useEffect, useState } from "react";
import { orderOf } from "@/lib/chain";
import { findSheet, useSheets } from "@/lib/seal/store";
import { OrderDesk } from "@/components/app/OrderDesk";

/* An order page: picks this browser's sheet for the order when one is saved (matched by the on-chain root). */
export function OrderView({ id }: { id: number }) {
  const sheets = useSheets();
  const [root, setRoot] = useState<string | null>(null);
  useEffect(() => {
    orderOf(id).then((o) => setRoot(o?.root ?? null), () => setRoot(null));
  }, [id]);
  const sheet = findSheet(sheets, root) ?? sheets.find((s) => s.orderId === id) ?? null;
  return <OrderDesk orderId={id} sheet={sheet} />;
}
