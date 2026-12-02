// Single place to change project identity. Everything on the site reads from here.
// To publish the real contract address of $SHELIUM, replace the value of CA below. The header pill, the footer, the token
// page and every explorer link derive from it. Anything that is not a 0x + 40 hex address is treated as "not launched yet".

/** Contract address of $SHELIUM on Elysium. "TBA" until the token exists. */
const CA: string = "0x47F0Dc588Bd2c049068f1Ecb5eCB7442DfAE0fBD";

/**
 * True once the domain points at this deployment. While false, the production *.vercel.app host is served as is (kept
 * out of search with noindex) instead of redirecting to a domain that does not serve the site.
 * 2 Dec 2026: shelium.xyz serves this deployment on Vercel, so it is true.
 */
export const DOMAIN_LIVE = true;

export const isAddress = (v: string): v is `0x${string}` => /^0x[0-9a-fA-F]{40}$/.test(v);

const NAME = "Shelium";
const SLUG = "shelium";
/** Shown upper case everywhere. The only place the ticker is written. */
const TICKER = "SHELIUM";
const DOMAIN = "shelium.xyz";
/** X account of the project. */
const X_HANDLE = "sheliumxyz";

export const BRAND = {
  name: NAME,
  short: NAME,
  slug: SLUG,
  ticker: TICKER,
  symbol: `$${TICKER}`,
  domain: DOMAIN,
  url: `https://${DOMAIN}`,
  tokenName: "Shelium",
  slogan: "Designing private spot orders for Elysium.",
  tagline: "Keep your full order size off the public book. Verify each fill.",
  category: "Sealed spot orders with a proof for every fill",
  chainName: "Elysium",
  description: `${NAME} lets a trader split a spot order on Elysium into sealed tranches. Only a Merkle root of the tranche sheet goes on chain with the escrow; each fill opens one tranche, executes on the HYPE/USDC pool or with a named matcher at or under its price limit, and leaves a proof anyone can check. The full target and the remaining size stay with the trader and the matcher.`,
  x: `https://x.com/${X_HANDLE}`,
  hasX: X_HANDLE.length > 0,
  xHandle: X_HANDLE ? `@${X_HANDLE}` : "",
  /** Public source repository. */
  github: "https://github.com/sheliumxyz/shelium",
  /** Security reports when the repository's private reporting is off. */
  securityEmail: `security@${DOMAIN}`,
  ca: CA,
} as const;

/** True once BRAND.github points at an actual repository, not the bare host. */
export const hasGithub = /^https:\/\/github\.com\/[^/]+\/[^/]+/.test(BRAND.github);

// Public endpoints are the default. An operator can point the site at a private RPC with ELYSIUM_RPC_URL (server) /
// NEXT_PUBLIC_ELYSIUM_RPC_URL (browser). Both are optional.
const PUBLIC_RPC = "https://rpc.elysium.kinetiq.xyz";

export const CHAIN = {
  id: 99901,
  hex: "0x1863d",
  name: "Elysium",
  nativeSymbol: "HYPE",
  decimals: 18,
  publicRpc: PUBLIC_RPC,
  rpc: process.env.NEXT_PUBLIC_ELYSIUM_RPC_URL || PUBLIC_RPC,
  /** Elysium has one public RPC; reads fall back to it when a configured endpoint fails. */
  fallbackRpc: PUBLIC_RPC,
  spareRpc: PUBLIC_RPC,
  explorer: "https://elysium.kinetiq.xyz",
} as const;

/** wallet_addEthereumChain parameters: the gas token is HYPE (a wallet shows this name), never "Ether". */
export function addChainParams() {
  return {
    chainId: CHAIN.hex,
    chainName: CHAIN.name,
    rpcUrls: [CHAIN.publicRpc],
    blockExplorerUrls: [CHAIN.explorer],
    nativeCurrency: { name: CHAIN.nativeSymbol, symbol: CHAIN.nativeSymbol, decimals: CHAIN.decimals },
  };
}

/** RPC for server code: the private endpoint when set, else the public one. */
export function serverRpc() {
  return process.env.ELYSIUM_RPC_URL || process.env.NEXT_PUBLIC_ELYSIUM_RPC_URL || PUBLIC_RPC;
}

export const TOKEN = {
  get isLive() {
    return isAddress(BRAND.ca);
  },
  get explorerUrl() {
    return isAddress(BRAND.ca) ? explorerToken(BRAND.ca) : null;
  },
};

export const explorerAddress = (address: string) => `${CHAIN.explorer}/address/${address}`;
export const explorerToken = (address: string) => `${CHAIN.explorer}/token/${address}`;
export const explorerTx = (hash: string) => `${CHAIN.explorer}/tx/${hash}`;
/** Event list of a contract on the explorer. */
export const explorerLogs = (address: string) => `${CHAIN.explorer}/address/${address}?tab=logs`;

export function shortAddress(address: string, head = 6, tail = 4) {
  if (address.length <= head + tail + 2) return address;
  return `${address.slice(0, head)}…${address.slice(-tail)}`;
}

/** Chart links: DEXTools only (Elysium slug "elysium"). */
export function chartUrl(address: string): string | null {
  return isAddress(address) ? `https://www.dextools.io/app/en/elysium/pair-explorer/${address.toLowerCase()}` : null;
}

/**
 * Where $SHELIUM launches: TBA (no launchpad named by the owner). Until the CA is real the buy button says "At launch" and
 * links nowhere. Shelium itself never needs the token: sealing, filling and verifying work without it.
 */
export const LAUNCHPAD = {
  name: "Montra",
  tokenUrl: (address: string) => `https://montramarkets.xyz/token/${address.toLowerCase()}`,
} as const;

export function buyUrl(): string | null {
  return isAddress(BRAND.ca) ? chartUrl(BRAND.ca) : null;
}
