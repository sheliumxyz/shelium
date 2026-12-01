import Link from "next/link";
import { BracesIcon, SealIcon, ShieldCheck } from "@/components/site/Icons";

/* The reference's left rail of square boxes; ours holds the three things a visitor checks most. Desktop only. */
export function Rail() {
  return (
    <nav className="rail" aria-label="Quick links">
      <Link href="/seal">
        <SealIcon size={18} />
        <span className="tip">Seal an order</span>
      </Link>
      <Link href="/verify">
        <ShieldCheck size={18} />
        <span className="tip">Verify a fill</span>
      </Link>
      <a href="/api/proof">
        <BracesIcon size={18} />
        <span className="tip">Proof JSON</span>
      </a>
    </nav>
  );
}
