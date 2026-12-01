// A small matcher for Shelium, outside the browser. It reads a sheet file (exported from the Seal page or the Desk), quotes
// every open slot on the HYPE/USDC v4 pool and fills the ones that are inside their limit with fillFromPool, signed by the key
// you give it on your own machine. The book's checkFill decides first; nothing is sent when it reports any reason.
//
//   MATCHER_KEY=0x<your key> RPC_URL=https://rpc.elysium.kinetiq.xyz BOOK=0x<book> node examples/matcher.mjs sheet.json [--dry-run] [--once]
//
// The key must be the order's trader or its named matcher. Without --once it re-checks every 30 s until every slot is filled,
// the order closes or it expires.
import { readFileSync } from "node:fs";
import { createPublicClient, createWalletClient, defineChain, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const POOL_KEY = { currency0: "0x0000000000000000000000000000000000000000", currency1: "0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65", fee: 3000, tickSpacing: 60, hooks: "0x0000000000000000000000000000000000000000" };
const QUOTER = process.env.QUOTER ?? "0x379F556c5a748BD7Cc9baF0F7A344094Ac1814f5";
const TRANCHE = { type: "tuple", components: [{ name: "index", type: "uint256" }, { name: "baseAmount", type: "uint256" }, { name: "quoteLimit", type: "uint256" }, { name: "salt", type: "bytes32" }] };
const KEY = { type: "tuple", components: [{ name: "currency0", type: "address" }, { name: "currency1", type: "address" }, { name: "fee", type: "uint24" }, { name: "tickSpacing", type: "int24" }, { name: "hooks", type: "address" }] };
const BOOK_ABI = [
  { type: "function", name: "fillFromPool", stateMutability: "nonpayable", inputs: [{ name: "id", type: "uint256" }, { name: "t", ...TRANCHE }, { name: "proof", type: "bytes32[]" }, { name: "key", ...KEY }], outputs: [] },
  { type: "function", name: "checkFill", stateMutability: "view", inputs: [{ name: "id", type: "uint256" }, { name: "t", ...TRANCHE }, { name: "proof", type: "bytes32[]" }, { name: "caller", type: "address" }, { name: "route", type: "uint8" }, { name: "quoteAmount", type: "uint256" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "isFilled", stateMutability: "view", inputs: [{ name: "id", type: "uint256" }, { name: "index", type: "uint256" }], outputs: [{ type: "bool" }] },
];
const QUOTER_ABI = ["quoteExactOutputSingle", "quoteExactInputSingle"].map((name) => ({ type: "function", name, stateMutability: "nonpayable", inputs: [{ name: "p", type: "tuple", components: [{ name: "poolKey", ...KEY }, { name: "zeroForOne", type: "bool" }, { name: "exactAmount", type: "uint128" }, { name: "hookData", type: "bytes" }] }], outputs: [{ type: "uint256" }, { type: "uint256" }] }));

// Same leaf + sorted-pair rules as contracts/src/SheliumTrancheMath.sol.
import { concat, encodeAbiParameters, keccak256 } from "viem";
const leaf = (s) => keccak256(keccak256(encodeAbiParameters([{ type: "uint256" }, { type: "uint256" }, { type: "uint256" }, { type: "bytes32" }], [BigInt(s.index), s.baseAmount, s.quoteLimit, s.salt])));
const parent = (a, b) => (BigInt(a) < BigInt(b) ? keccak256(concat([a, b])) : keccak256(concat([b, a])));
function proofOf(slots, at) {
  let layer = slots.map(leaf);
  const p = [];
  let i = at;
  while (layer.length > 1) {
    p.push(layer[i ^ 1]);
    const next = [];
    for (let k = 0; k < layer.length; k += 2) next.push(parent(layer[k], layer[k + 1]));
    layer = next;
    i = Math.floor(i / 2);
  }
  return p;
}

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith("--"));
const dry = args.includes("--dry-run");
const once = args.includes("--once") || dry;
if (!file || !process.env.MATCHER_KEY || !process.env.BOOK) {
  console.log("usage: MATCHER_KEY=0x… RPC_URL=… BOOK=0x… node examples/matcher.mjs sheet.json [--dry-run] [--once]");
  process.exit(2);
}
const raw = JSON.parse(readFileSync(file, "utf8"));
const slots = raw.slots.map((s) => ({ index: s.index, baseAmount: BigInt(s.baseAmount), quoteLimit: BigInt(s.quoteLimit), salt: s.salt }));
const orderId = BigInt(process.env.ORDER_ID ?? raw.orderId ?? 0);
if (!orderId) {
  console.log("the sheet has no order id (open it first, or pass ORDER_ID)");
  process.exit(2);
}
const rpc = process.env.RPC_URL ?? "https://rpc.elysium.kinetiq.xyz";
const chain = defineChain({ id: Number(process.env.CHAIN_ID ?? 99901), name: "Elysium", nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 }, rpcUrls: { default: { http: [rpc] } } });
const account = privateKeyToAccount(process.env.MATCHER_KEY);
const pub = createPublicClient({ chain, transport: http(rpc) });
const wallet = createWalletClient({ chain, transport: http(rpc), account });
const book = process.env.BOOK;
const buy = raw.side === "buy";

async function pass() {
  let open = 0;
  for (const s of slots) {
    if (s.baseAmount === 0n) continue;
    if (await pub.readContract({ address: book, abi: BOOK_ABI, functionName: "isFilled", args: [orderId, BigInt(s.index)] })) continue;
    open++;
    const proof = proofOf(slots, s.index);
    const t = { index: BigInt(s.index), baseAmount: s.baseAmount, quoteLimit: s.quoteLimit, salt: s.salt };
    const bits = await pub.readContract({ address: book, abi: BOOK_ABI, functionName: "checkFill", args: [orderId, t, proof, account.address, 1, 0n] });
    const { result } = await pub.simulateContract({ address: QUOTER, abi: QUOTER_ABI, functionName: buy ? "quoteExactOutputSingle" : "quoteExactInputSingle", args: [{ poolKey: POOL_KEY, zeroForOne: !buy, exactAmount: s.baseAmount, hookData: "0x" }] });
    const q = result[0];
    const inside = buy ? q <= s.quoteLimit : q >= s.quoteLimit;
    console.log(`slot #${s.index}: ${s.baseAmount} base, limit ${s.quoteLimit}, pool ${q}, inside=${inside}, checkFill=${bits}`);
    if (bits !== 0n || !inside || dry) continue;
    const hash = await wallet.writeContract({ address: book, abi: BOOK_ABI, functionName: "fillFromPool", args: [orderId, t, proof, POOL_KEY] });
    const r = await pub.waitForTransactionReceipt({ hash });
    console.log(`  filled in ${hash} (status ${r.status}, block ${r.blockNumber})`);
    if (r.status === "success") open--;
  }
  return open;
}

for (;;) {
  const left = await pass();
  if (once || left === 0) {
    console.log(left === 0 ? "every real slot is filled" : `${left} slot(s) still open`);
    break;
  }
  await new Promise((r) => setTimeout(r, 30_000));
}
