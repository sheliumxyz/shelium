import { BRAND, CHAIN, hasGithub } from "@/config/brand";
import { CONTRACTS, bookLive } from "@/config/contracts";
import { POOL_ID, POOL_MANAGER, USDC, V4_QUOTER, WHYPE } from "@/config/market";

export const dynamic = "force-static";

export function GET() {
  const lines = [
    `# ${BRAND.name}`,
    "",
    `> ${BRAND.slogan} ${BRAND.tagline} A trader writes a sheet of up to 64 tranche slots (size, price limit, random salt) in the browser. Only the Merkle root of the sheet goes on chain, with the escrow (USDC for a buy, WHYPE for a sell), the expiry and an optional matcher address. Each fill opens one slot with its Merkle proof; the contract checks the proof and the slot's price limit, then fills on the HYPE/USDC Uniswap v4 pool on ${CHAIN.name} (fillFromPool) or with the named matcher's own tokens (fillFromMatcher). The fill transaction carries the slot and proof, so anyone can rebuild the root for free. The trader alone can cancel; after expiry anyone can send the escrow back to the trader. No owner, no fee, no upgrade. The community token $${BRAND.ticker} is not needed for any of this; paid API access in $${BRAND.ticker} is a Concept.`,
    "",
    `Network: ${CHAIN.name} (chain ${CHAIN.id}), gas ${CHAIN.nativeSymbol}, explorer ${CHAIN.explorer}`,
    `SheliumSealBook: ${bookLive() ? `${CONTRACTS.book} (events: ${CHAIN.explorer}/address/${CONTRACTS.book}?tab=logs)` : "not deployed yet"}`,
    `Pair: WHYPE ${WHYPE.address} / USDC ${USDC.address}; pool ${POOL_ID} on PoolManager ${POOL_MANAGER}; quoter ${V4_QUOTER}`,
    `Seal an order: ${BRAND.url}/seal`,
    `Public book: ${BRAND.url}/book (JSON: ${BRAND.url}/api/book, one order: /api/book?id=<n>)`,
    `Matcher desk: ${BRAND.url}/desk (a sheet link carries the sheet after "#", never sent to the server)`,
    `Verify a fill: ${BRAND.url}/verify?tx=<fill tx hash>`,
    `Escrow held vs owed: ${BRAND.url}/escrow`,
    `Live market (pool mid, quotes for 1/10/100 HYPE): ${BRAND.url}/api/market`,
    `Proof of deployment: ${BRAND.url}/api/proof · health: ${BRAND.url}/api/health`,
    `Method and powers: ${BRAND.url}/method · API notes: ${BRAND.url}/api-docs`,
    ...(hasGithub ? [`Source: ${BRAND.github}`] : []),
    ...(BRAND.hasX ? [`X: ${BRAND.x}`] : []),
  ];
  return new Response(lines.join("\n") + "\n", { headers: { "content-type": "text/plain; charset=utf-8" } });
}
