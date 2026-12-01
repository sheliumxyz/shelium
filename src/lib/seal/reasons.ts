/* Refusal reasons of SheliumSealBook.checkFill / Refused(bits), mirrored from the .sol (parity test reads the source). */

export const REASONS = [
  { bit: 0, name: "R_NO_ORDER", text: "No order with this id" },
  { bit: 1, name: "R_NOT_OPEN", text: "The order is cancelled or reclaimed" },
  { bit: 2, name: "R_EXPIRED", text: "The order has expired" },
  { bit: 3, name: "R_NOT_ALLOWED", text: "This address may not fill this order" },
  { bit: 4, name: "R_INDEX", text: "Slot index out of range (0 to 63)" },
  { bit: 5, name: "R_FILLED", text: "This slot is already filled" },
  { bit: 6, name: "R_PADDING", text: "This is a padding slot (size 0); it can never fill" },
  { bit: 7, name: "R_PROOF", text: "The slot and proof do not rebuild the order's root" },
  { bit: 8, name: "R_PRICE", text: "The price breaks the slot's limit" },
  { bit: 9, name: "R_ESCROW", text: "Not enough escrow left for this slot" },
  { bit: 10, name: "R_NO_MATCHER", text: "The order names no matcher, so only pool fills work" },
  { bit: 11, name: "R_POOL_OFF", text: "Pool fills are off on this deployment" },
  { bit: 12, name: "R_POOL_KEY", text: "The pool is not a hookless pool of this pair" },
] as const;

export function reasonsOf(bits: bigint): { name: string; text: string }[] {
  return REASONS.filter((r) => (bits >> BigInt(r.bit)) & 1n).map((r) => ({ name: r.name, text: r.text }));
}
