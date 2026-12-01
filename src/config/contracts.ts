import { isAddress } from "@/config/brand";

/*
 * Shelium's own contract on Elysium (chain 99901).
 *   book  SheliumSealBook (+ internal library SheliumTrancheMath, inlined). Constructor (base, quote, poolManager,
 *         baseIsWrappedNative) = (WHYPE, USDC, the v4 PoolManager, true). Holds the escrow of open orders only; no owner, no
 *         admin, no fee, no upgrade.
 * Not deployed yet: the owner deploys it from the local /deploy page. Until then every on-chain action says "not deployed yet"
 * and is disabled; sheets, roots, live pool quotes and slot proofs still run in the browser.
 */
const DEPLOYED = {
  book: "TBA",
  /** Block of the deployment transaction (log scans start here). */
  block: 0,
  /** Creation transaction. */
  tx: "",
};

/**
 * Local tests only: NEXT_PUBLIC_SHELIUM_TEST_CONTRACTS='{"book":"0x…","block":1}' at build time points a second build at a
 * contract on an anvil chain. Never set it on Vercel.
 */
function testOverride(): typeof DEPLOYED | null {
  const raw = process.env.NEXT_PUBLIC_SHELIUM_TEST_CONTRACTS;
  if (!raw) return null;
  try {
    const v = { ...DEPLOYED, ...(JSON.parse(raw) as Partial<typeof DEPLOYED>) };
    return isAddress(v.book) ? v : null;
  } catch {
    return null;
  }
}

export const CONTRACTS = testOverride() ?? DEPLOYED;
export const bookLive = () => isAddress(CONTRACTS.book);
export const CONTRACT_NAME = "SheliumSealBook" as const;
