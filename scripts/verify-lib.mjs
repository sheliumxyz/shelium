// Checks behind `npm run verify-deployment` (pure: the caller passes the RPC function, so the rules are unit tested).
//
// How it decides that an address runs this repository's SheliumSealBook with the expected settings:
//   - The runtime code must equal this build's runtime once the four immutables (BASE, QUOTE, POOL_MANAGER,
//     BASE_IS_WRAPPED_NATIVE) are filled with the expected values: every other byte must match.
//   - The creation transaction's input must be exactly this build's creation code followed by the ABI-encoded constructor
//     arguments (base, quote, poolManager, true).
//   - The views BASE(), QUOTE(), POOL_MANAGER() and nextId() must answer: the contract behaves, not only looks right.

export const NAME = "SheliumSealBook";
export const CHAIN_ID = 99901;
/** Expected constructor arguments on Elysium (src/config/market.ts). */
export const EXPECTED = {
  base: "0xba876237b0f021a6c6d852d6c26e107997cc5e81",
  quote: "0xb47c4c8f73f009cc0c0d3f92b388d13e293f0b65",
  poolManager: "0xe2e105d3f7209a9da11f83ccf3e7398a753823f1",
  baseIsWrappedNative: true,
};
const SEL = { base: "0xec342ad0", quote: "0x9c579839", pm: "0x62308e85", nextId: "0x61b8ce8c" };

const isAddr = (a) => typeof a === "string" && /^0x[0-9a-fA-F]{40}$/.test(a);
const isTx = (h) => typeof h === "string" && /^0x[0-9a-fA-F]{64}$/.test(h);
const isHex = (h) => typeof h === "string" && /^0x[0-9a-fA-F]*$/.test(h);
const same = (a, b) => String(a ?? "").toLowerCase() === String(b ?? "").toLowerCase();
const word = (v) => (typeof v === "boolean" ? (v ? 1n : 0n) : BigInt(v)).toString(16).padStart(64, "0");

/** ABI encoding of the constructor arguments (four static words). */
export const encodeArgs = (e = EXPECTED) => word(e.base) + word(e.quote) + word(e.poolManager) + word(e.baseIsWrappedNative);

/** This build's runtime with each immutable range filled with the expected value. */
export function expectedRuntime(ART, e = EXPECTED) {
  const c = ART[NAME];
  let hex = c.runtime.toLowerCase().slice(2);
  const values = { BASE: word(e.base), QUOTE: word(e.quote), POOL_MANAGER: word(e.poolManager), BASE_IS_WRAPPED_NATIVE: word(e.baseIsWrappedNative) };
  for (const im of c.immutables) {
    const v = values[im.name];
    if (!v) throw new Error(`unknown immutable ${im.name}`);
    hex = hex.slice(0, im.start * 2) + v.slice(64 - im.length * 2) + hex.slice((im.start + im.length) * 2);
  }
  return `0x${hex}`;
}

/** input: { book, bookTx, rpc, ART, expected? }. Returns { ok, lines }. */
export async function verifyDeployment({ book, bookTx, rpc, ART, expected = EXPECTED }) {
  const lines = [];
  let failed = false;
  const ok = (m) => lines.push(`OK   ${m}`);
  const fail = (m) => {
    failed = true;
    lines.push(`FAIL ${m}`);
  };
  const done = () => ({ ok: !failed, lines });

  try {
    const id = await rpc("eth_chainId", []);
    if (Number(BigInt(id)) !== CHAIN_ID) {
      fail(`chain id ${id}, expected ${CHAIN_ID}`);
      return done();
    }
    ok(`chain id ${CHAIN_ID} (Elysium)`);
  } catch (e) {
    fail(`chain id unreadable: ${e.message}`);
    return done();
  }
  if (!isAddr(book)) {
    fail("give --book <address>");
    return done();
  }
  try {
    const c = await rpc("eth_getCode", [book, "latest"]);
    if (!isHex(c) || c.length <= 2) throw new Error(`no code at ${book}`);
    if (String(c).toLowerCase() === expectedRuntime(ART, expected)) ok(`${NAME} at ${book}: runtime matches this build byte for byte (immutables = WHYPE, USDC, PoolManager, true)`);
    else fail(`${NAME} at ${book}: runtime differs from this build with the expected settings`);
  } catch (e) {
    fail(`${NAME}: ${e.message}`);
  }
  try {
    const [b, q, p, n] = await Promise.all([SEL.base, SEL.quote, SEL.pm, SEL.nextId].map((data) => rpc("eth_call", [{ to: book, data }, "latest"])));
    const addrOf = (w) => `0x${String(w).slice(-40)}`;
    if (isHex(n) && n.length === 66 && same(addrOf(b), expected.base) && same(addrOf(q), expected.quote) && same(addrOf(p), expected.poolManager)) ok(`BASE/QUOTE/POOL_MANAGER answer the expected addresses, nextId() = ${BigInt(n)}`);
    else fail("BASE() / QUOTE() / POOL_MANAGER() / nextId() did not answer as expected");
  } catch (e) {
    fail(`views unreadable: ${e.message}`);
  }
  if (!isTx(bookTx)) {
    fail(`${NAME}: no valid creation tx given; runtime alone is not a full match`);
    return done();
  }
  try {
    const [t, rc] = await Promise.all([rpc("eth_getTransactionByHash", [bookTx]), rpc("eth_getTransactionReceipt", [bookTx])]);
    const want = ART[NAME].creation.toLowerCase() + encodeArgs(expected);
    if (!t || !rc) fail(`${NAME}: creation tx ${bookTx} not found`);
    else if (rc.status !== "0x1") fail(`${NAME}: creation tx failed`);
    else if (!same(rc.contractAddress, book)) fail(`${NAME}: tx created ${rc.contractAddress}, not ${book}`);
    else if (t.to) fail(`${NAME}: tx has a recipient, not a deployment`);
    else if (String(t.input).toLowerCase() === want) ok(`${NAME}: creation input is exactly this build's creation code + the expected constructor arguments`);
    else fail(`${NAME}: creation input differs from this build + expected arguments`);
  } catch (e) {
    fail(`${NAME}: creation tx unreadable: ${e.message}`);
  }
  return done();
}
