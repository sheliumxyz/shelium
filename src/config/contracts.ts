import { isAddress } from "@/config/brand";

/*
 * Shelium's own contract on Elysium (chain 99901).
 *   book  SheliumSealBook (+ internal library SheliumTrancheMath, inlined). Constructor (base, quote, poolManager,
 *         baseIsWrappedNative) = (WHYPE, USDC, the v4 PoolManager, true). Holds the escrow of open orders only; no owner, no
 *         admin, no fee, no upgrade.
 * Deployed on Elysium mainnet 2 Dec 2026 (block 15,206,804, deployer 0x2fa5cf2726617a2ab98e284d4f4a7f82f5350a43);
 * `npm run verify-deployment` compares the on-chain code and constructor arguments with the shipped artifact.
 */
const DEPLOYED = {
  book: "0x2ba7a36f52988e41452d2f09775fa4dfe97cbe5e",
  /** Block of the deployment transaction (log scans start here). */
  block: 15206804,
  /** Creation transaction. */
  tx: "0x14f6d742b40fa5721e9af46b6472723c36bf4f0539bb872efde240c45418dc4b",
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
