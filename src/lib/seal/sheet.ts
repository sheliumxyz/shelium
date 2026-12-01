import { formatUnits, isAddress, parseUnits, type Hex } from "viem";
import { leafOf, proofOf, rootOf, type Slot } from "@/lib/seal/merkle";

/*
 * A SHEET is the private half of a sealed order: every tranche slot (real or padding) with its salt. It never leaves the
 * browser unless the trader exports it (a file, or a link whose data sits after "#", which browsers do not send to servers).
 * The public half is open(side, root, escrow, expiry, matcher) on chain.
 *
 * Units: base = WHYPE wei (18 decimals); quote = USDC units (6 decimals); a price is USDC units per 1 HYPE (1e18 base).
 */

export const BASE_DECIMALS = 18;
export const QUOTE_DECIMALS = 6;
export const ONE_BASE = 10n ** 18n;
export const SLOT_CHOICES = [8, 16, 32, 64] as const;
export const MAX_TRANCHES = 32;

export type Side = "buy" | "sell";

export type Sheet = {
  v: 1;
  chainId: number;
  /** Book contract the sheet was opened on (null until opened). */
  book: string | null;
  /** On-chain order id (null until opened). */
  orderId: number | null;
  side: Side;
  /** Unix seconds. */
  expiry: number;
  /** Address allowed to fill besides the trader ("" = trader only). */
  matcher: string;
  /** Escrow sent with open(): USDC units for a buy, WHYPE wei for a sell. */
  escrow: bigint;
  /** Worst price per HYPE the trader accepts (buy: max, sell: min), USDC units per 1 HYPE. */
  limitPrice: bigint;
  slots: Slot[];
  createdAt: number;
};

export type Draft = {
  side: Side;
  /** Total size, HYPE as a decimal string. */
  target: string;
  /** Worst price per HYPE, USDC as a decimal string. */
  limitPrice: string;
  tranches: number;
  slotCount: number;
  /** Vary tranche sizes by up to ±25 % (sum stays exact), so sizes do not all look alike once filled. */
  uneven: boolean;
  /** Round the escrow up to the next 1-2-5 step, so it says less about the real total. */
  roundEscrow: boolean;
  /** Hours until expiry. */
  hours: number;
  matcher: string;
};

export const DEFAULT_DRAFT: Draft = { side: "buy", target: "100", limitPrice: "", tranches: 5, slotCount: 16, uneven: true, roundEscrow: true, hours: 24, matcher: "" };

const randomBytes = (n: number) => crypto.getRandomValues(new Uint8Array(n));
const toHex = (b: Uint8Array) => `0x${Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("")}` as Hex;
/** Uniform-enough integer in [0, max) from the browser's CSPRNG (bias below 1e-6 for the small ranges used here). */
const randomInt = (max: number) => new DataView(randomBytes(4).buffer).getUint32(0) % max;

/** Quote limit of one tranche from its size and the worst price: a buy rounds up (never refuses its own limit), a sell down. */
export function quoteLimitFor(side: Side, base: bigint, price: bigint): bigint {
  const num = base * price;
  return side === "buy" ? (num + ONE_BASE - 1n) / ONE_BASE : num / ONE_BASE;
}

/** Next 1-2-5 step at or above `v` in whole tokens of `decimals`. */
export function roundUp125(v: bigint, decimals: number): bigint {
  const unit = 10n ** BigInt(decimals);
  if (v <= 0n) return 0n;
  let step = unit / 100n > 0n ? unit / 100n : 1n; // start at 0.01 token
  for (;;) {
    for (const m of [1n, 2n, 5n]) if (step * m >= v) return step * m;
    step *= 10n;
  }
}

/** Splits `total` into `n` parts; uneven = each part varies by up to ±25 % around the mean, sum exact. */
export function split(total: bigint, n: number, uneven: boolean, rand: (max: number) => number = randomInt): bigint[] {
  if (n < 1) throw new Error("At least one tranche.");
  const mean = total / BigInt(n);
  const parts: bigint[] = [];
  let left = total;
  for (let i = 0; i < n - 1; i++) {
    let p = mean;
    if (uneven && mean > 4n) {
      const pct = BigInt(rand(51)) - 25n; // -25..+25
      p = mean + (mean * pct) / 100n;
    }
    if (p <= 0n) p = 1n;
    parts.push(p);
    left -= p;
  }
  if (left <= 0n) throw new Error("Target too small for this many tranches.");
  parts.push(left);
  return parts;
}

export type BuildResult = { sheet: Sheet; issues: string[] };

/** Validates a draft and builds the sheet (fresh random salts and slot positions). */
export function buildSheet(d: Draft, chainId: number, now = Math.floor(Date.now() / 1000), rand: (max: number) => number = randomInt, salt: () => Hex = () => toHex(randomBytes(32))): BuildResult {
  const issues: string[] = [];
  let target = 0n;
  let price = 0n;
  try {
    target = parseUnits(d.target.trim() || "0", BASE_DECIMALS);
  } catch {
    issues.push("Target size must be a number of HYPE.");
  }
  try {
    price = parseUnits(d.limitPrice.trim() || "0", QUOTE_DECIMALS);
  } catch {
    issues.push("Limit price must be a number of USDC.");
  }
  if (target <= 0n) issues.push("Target size must be above 0.");
  if (price <= 0n) issues.push(d.side === "buy" ? "Set the most you pay per HYPE." : "Set the least you accept per HYPE.");
  if (!Number.isInteger(d.tranches) || d.tranches < 1 || d.tranches > MAX_TRANCHES) issues.push(`Tranches: 1 to ${MAX_TRANCHES}.`);
  if (!SLOT_CHOICES.includes(d.slotCount as (typeof SLOT_CHOICES)[number])) issues.push("Slots: 8, 16, 32 or 64.");
  if (d.tranches > d.slotCount) issues.push("More tranches than slots.");
  if (!(d.hours >= 1 && d.hours <= 24 * 90)) issues.push("Expiry: 1 hour to 90 days.");
  if (d.matcher && !isAddress(d.matcher)) issues.push("Matcher must be an address (or empty for pool fills by you only).");
  if (issues.length) return { sheet: emptySheet(d, chainId, now), issues };

  let parts: bigint[];
  try {
    parts = split(target, d.tranches, d.uneven, rand);
  } catch (e) {
    return { sheet: emptySheet(d, chainId, now), issues: [(e as Error).message] };
  }
  // Real tranches sit at random slot positions; the rest are padding (size 0, can never fill).
  const positions = Array.from({ length: d.slotCount }, (_, i) => i);
  for (let i = positions.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [positions[i], positions[j]] = [positions[j], positions[i]];
  }
  const realAt = new Map<number, bigint>();
  parts.forEach((p, k) => realAt.set(positions[k], p));
  const slots: Slot[] = Array.from({ length: d.slotCount }, (_, index) => {
    const base = realAt.get(index) ?? 0n;
    return { index, baseAmount: base, quoteLimit: base ? quoteLimitFor(d.side, base, price) : 0n, salt: salt() };
  });
  const need = d.side === "buy" ? slots.reduce((s, x) => s + x.quoteLimit, 0n) : target;
  const escrow = d.roundEscrow ? roundUp125(need, d.side === "buy" ? QUOTE_DECIMALS : BASE_DECIMALS) : need;
  if (d.side === "buy" && slots.some((s) => s.baseAmount > 0n && s.quoteLimit === 0n)) issues.push("A tranche is so small its limit rounds to 0 USDC.");
  return {
    sheet: { v: 1, chainId, book: null, orderId: null, side: d.side, expiry: now + Math.round(d.hours * 3600), matcher: d.matcher, escrow, limitPrice: price, slots, createdAt: now },
    issues,
  };
}

function emptySheet(d: Draft, chainId: number, now: number): Sheet {
  return { v: 1, chainId, book: null, orderId: null, side: d.side, expiry: now, matcher: d.matcher, escrow: 0n, limitPrice: 0n, slots: [], createdAt: now };
}

export const realSlots = (s: Sheet) => s.slots.filter((x) => x.baseAmount > 0n);
export const targetOf = (s: Sheet) => realSlots(s).reduce((a, x) => a + x.baseAmount, 0n);
export const sheetRoot = (s: Sheet) => rootOf(s.slots);
export const slotProof = (s: Sheet, index: number) => proofOf(s.slots, index);
export const slotLeaf = (s: Sheet, index: number) => leafOf(s.slots[index]);
/** What the real tranches need in escrow (before rounding). */
export const escrowNeeded = (s: Sheet) => (s.side === "buy" ? realSlots(s).reduce((a, x) => a + x.quoteLimit, 0n) : targetOf(s));

// ------------------------------------------------------------------ serialisation

type SheetJson = Omit<Sheet, "escrow" | "limitPrice" | "slots"> & { escrow: string; limitPrice: string; slots: { index: number; baseAmount: string; quoteLimit: string; salt: string }[] };

export function toJson(s: Sheet): SheetJson {
  return { ...s, escrow: s.escrow.toString(), limitPrice: s.limitPrice.toString(), slots: s.slots.map((x) => ({ index: x.index, baseAmount: x.baseAmount.toString(), quoteLimit: x.quoteLimit.toString(), salt: x.salt })) };
}

const DEC = /^\d{1,78}$/;
const H32 = /^0x[0-9a-fA-F]{64}$/;

/** Parses an exported sheet; throws with a plain sentence on anything malformed. */
export function fromJson(raw: unknown): Sheet {
  const j = raw as Partial<SheetJson> | null;
  if (!j || j.v !== 1) throw new Error("Not a sheet file (version 1).");
  if (j.side !== "buy" && j.side !== "sell") throw new Error("Sheet side must be buy or sell.");
  if (!Array.isArray(j.slots) || j.slots.length < 2 || j.slots.length > 64 || (j.slots.length & (j.slots.length - 1)) !== 0) throw new Error("A sheet has 2 to 64 slots (a power of two).");
  if (typeof j.escrow !== "string" || !DEC.test(j.escrow) || typeof j.limitPrice !== "string" || !DEC.test(j.limitPrice)) throw new Error("Escrow and price must be whole numbers.");
  const slots: Slot[] = j.slots.map((x, i) => {
    if (!x || x.index !== i || !DEC.test(String(x.baseAmount)) || !DEC.test(String(x.quoteLimit)) || !H32.test(String(x.salt))) throw new Error(`Slot ${i} is malformed.`);
    return { index: i, baseAmount: BigInt(x.baseAmount), quoteLimit: BigInt(x.quoteLimit), salt: x.salt as Hex };
  });
  return {
    v: 1,
    chainId: Number(j.chainId) || 0,
    book: typeof j.book === "string" && isAddress(j.book) ? j.book : null,
    orderId: Number.isInteger(j.orderId) && (j.orderId as number) > 0 ? (j.orderId as number) : null,
    side: j.side,
    expiry: Number(j.expiry) || 0,
    matcher: typeof j.matcher === "string" && isAddress(j.matcher) ? j.matcher : "",
    escrow: BigInt(j.escrow),
    limitPrice: BigInt(j.limitPrice),
    slots,
    createdAt: Number(j.createdAt) || 0,
  };
}

const b64url = (s: string) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64url = (s: string) => decodeURIComponent(escape(atob(s.replace(/-/g, "+").replace(/_/g, "/"))));

/** Desk link for the matcher: the sheet rides after "#", which the browser never sends to any server. */
export const shareFragment = (s: Sheet) => `s=${b64url(JSON.stringify(toJson(s)))}`;

export function fromFragment(hash: string): Sheet | null {
  const m = /(?:^#?|&)s=([A-Za-z0-9_-]+)/.exec(hash);
  if (!m) return null;
  return fromJson(JSON.parse(unb64url(m[1])));
}

// ------------------------------------------------------------------ display

export const fmtBase = (v: bigint, digits = 4) => trim(formatUnits(v, BASE_DECIMALS), digits);
export const fmtQuote = (v: bigint, digits = 2) => trim(formatUnits(v, QUOTE_DECIMALS), digits);
/** Price per HYPE of a tranche (USDC per 1 HYPE) from its amounts. */
export const unitPrice = (base: bigint, quote: bigint) => (base > 0n ? (quote * ONE_BASE) / base : 0n);

function trim(s: string, digits: number) {
  const [w, f = ""] = s.split(".");
  const ff = f.slice(0, digits).replace(/0+$/, "");
  const ww = w.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return ff ? `${ww}.${ff}` : ww;
}
