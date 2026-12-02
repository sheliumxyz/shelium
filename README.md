# Shelium

Shelium is for spot traders on Elysium who want to buy or sell a larger amount of HYPE in pieces without showing the full size to the market first, and who want to check afterwards that every piece was filled inside the price they set. The trader's browser splits the order into sealed tranches; only a Merkle root of them and the escrow go on chain; each fill opens one tranche, executes on the HYPE/USDC pool or with a matcher the trader names, and carries a proof anyone can check.

Designing private spot orders for Elysium. Keep your full order size off the public book. Verify each fill.

## Read this before anything else

This repository is the working code behind https://shelium.xyz.

- **What runs today, with no wallet.** The Seal page builds a real sheet in your browser (tranche sizes, limits, random salts, padding slots), computes its Merkle root, shows the exact `open()` calldata and, field by field, who could read what (decoded from that calldata), and quotes every tranche live on the HYPE/USDC Uniswap v4 pool on Elysium. The home page and `/api/market` read the pool's price and quotes at the current block.
- **The contract is live on Elysium.** `SheliumSealBook` (`0x2ba7a36f52988e41452d2f09775fa4dfe97cbe5e`, deployed 2 Dec 2026, source verified on the Elysium explorer) holds the escrow of open orders and nothing else, checks each fill's Merkle proof and price limit, and has no owner, admin, fee, pause or upgrade. With a wallet you can open, fill and cancel orders; the fork tests also fill against the real Elysium pool.
- **What becomes public.** Your address, the side, the escrow (an upper bound, optionally rounded up), the expiry, the matcher address and the root; after each fill, that one tranche's size, limit and the amounts that moved. The target, the remaining size and the unfilled tranches stay with you and the matcher you name.
- **Concept, not built.** Token features: credits in $SHELIUM for an execution-history API. Only one pair (WHYPE/USDC). No hosted matcher service: fills come from the pool or from a matcher the trader names.
- **What nothing here claims.** No claim that orders are invisible (filled tranches are public), no protection from price moves up to your own limit, no promised value for $SHELIUM. Smart contracts can fail in ways tests miss.

## Layout

| Path | What it is |
|---|---|
| `src/app/` | Pages (`/`, `/seal`, `/book`, `/book/[id]`, `/desk`, `/verify`, `/escrow`, `/method`, `/token`, `/api-docs`) and API routes (`/api/market`, `/api/book`, `/api/proof`, `/api/health`, `/api/chain`, `/api/rpc`). |
| `src/components/` | Interface components: the seal composer, order desk, slot grid, verifier, wallet dialog (EIP-6963 + WalletConnect). |
| `src/config/` | `brand.ts` (name, ticker, token address, chain), `market.ts` (WHYPE, USDC, pool, quoter, PoolManager), `contracts.ts` (deployed book). |
| `src/lib/seal/` | The sheet: Merkle leaves and proofs (same rules as the contract), building and splitting tranches, calldata, visibility rows, reason bits. |
| `src/lib/` | Pool reads (slot0 via `extsload`, v4 quoter), the read-only RPC relay rules, rate limits, explicit EIP-1559 fees. |
| `contracts/` | `SheliumSealBook.sol`, `SheliumTrancheMath.sol` and Foundry tests (unit, fuzz, invariant, Elysium fork). |
| `examples/matcher.mjs` | A matcher script: reads a sheet file, quotes each open slot, fills the ones inside their limit. |
| `scripts/` | `verify-deployment` and the contract artifact builder. |
| `public/` | Brand images and wallet logos. |

## Run the tests

Node.js 20 or newer.

```
npm install
npm run typecheck
npm test
```

Contracts use [Foundry](https://book.getfoundry.sh/):

```
cd contracts
bash setup.sh
forge test
FORK_RPC=https://rpc.elysium.kinetiq.xyz forge test --match-contract Fork --evm-version cancun
```

### What was checked for this snapshot

- 2026-12-02 (UTC): Node.js 25.8.2, forge 1.5.1. `npm run typecheck` exit 0; `npm test` 51 pass / 0 fail; `npm run build` 24 routes (the local deploy page was removed after the deployment); `forge test` 36 passed (33 unit and fuzz tests in `SheliumSealBook.t.sol`, 3 invariants in `SheliumSealBook.invariant.t.sol`, 64 runs x 48 calls each); fork suite 4 passed against Elysium (a 0.5 HYPE buy paid exactly the v4 quoter's amount and delivered exactly 0.5 WHYPE; a limit 5 % under the market was refused; a 1 HYPE sell received exactly the quoted USDC).
- The browser end-to-end run (anvil fork of Elysium, injected wallets) is a local script that is not part of this repository.

## Look at the site

```
npm install
npm run build
npm start
```

Open http://localhost:4990. With no configuration the site reads the public Elysium RPC: the pool price, quotes and the sheet builder work at once. WalletConnect shows "Not configured on this site yet" unless `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` (32 hex characters) is set.

## Contracts

| Contract | Address | Explorer |
|---|---|---|
| SheliumSealBook | `0x2ba7a36f52988e41452d2f09775fa4dfe97cbe5e` (block 15,206,804) | [elysium.kinetiq.xyz](https://elysium.kinetiq.xyz/address/0x2ba7a36f52988e41452d2f09775fa4dfe97cbe5e) |

One deployment per pair. Constructor: `(base, quote, poolManager, baseIsWrappedNative)` = (WHYPE `0xbA876237B0F021A6c6D852d6c26E107997cC5E81`, USDC `0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65`, Uniswap v4 PoolManager `0xE2e105d3F7209A9DA11f83cCf3E7398a753823F1`, `true`). It records each order (trader, side, matcher, expiry, root, escrow, filled-slot bitmap) and holds only the escrow of open orders; `heldVsOwed()` shows balances against what it owes. The trader alone can cancel; after expiry anyone can return the escrow, and only to the trader; a matcher can fill slots inside their limits and nothing else. No owner, no admin, no fee, no upgrade. `checkFill()` returns the reasons a fill would be refused, so a page can show them before a wallet opens.

## Verify a deployment

```
npm run verify-deployment -- --book <address> --book-tx <creation transaction>
```

For the deployed book: `npm run verify-deployment -- --book 0x2ba7a36f52988e41452d2f09775fa4dfe97cbe5e --book-tx 0x14f6d742b40fa5721e9af46b6472723c36bf4f0539bb872efde240c45418dc4b` prints MATCH (checked 2 Dec 2026).

The script compares the code on Elysium with the build in this repository (immutables filled with the expected WHYPE, USDC and PoolManager), checks the creation input is this build plus the expected constructor arguments, and prints MATCH or the first difference. Set `VERIFY_RPC_URL` to use another RPC.

## Add the network to your wallet

| Field | Value |
|---|---|
| Network | Elysium |
| Chain ID | 99901 |
| Currency | HYPE |
| RPC | https://rpc.elysium.kinetiq.xyz |
| Explorer | https://elysium.kinetiq.xyz |

The site offers to add it when you connect.

## Data sources and limits

- Elysium RPC (public by default): blocks, gas, token balances, the pool's `slot0` and liquidity through `PoolManager.extsload`, the v4 quoter by `eth_call`, the book's views and events. `/api/market` is read once per 10 seconds for everyone; a failed read keeps the last good answer for 2 minutes and otherwise shows "—".
- The public book is rebuilt from the contract's own events from its deploy block; any block range that could not be read is listed as a gap.
- Sheets live in your browser's local storage until you export them. Nothing about a sheet is sent to the server; a matcher link carries the sheet after `#`, which browsers do not send.
- The site's `/api/rpc` relay is read-only, answers only the calls the pages make, and is rate limited per network.

## Token

$SHELIUM is the Shelium token on Elysium. Contract address: announced on https://shelium.xyz at launch. It has no promised value. Token features (Concept, not built): credits for an execution-history API; checking a proof stays free.

## Deploy your own

1. Import the repository into a Next.js host (framework preset Next.js, root `./`), then `npm run build`.
2. Optional environment variables (names and formats only):

| Variable | What it is for | Format |
|---|---|---|
| `ELYSIUM_RPC_URL` | Server reads from a private Elysium RPC | `https://…` |
| `NEXT_PUBLIC_ELYSIUM_RPC_URL` | Browser RPC override | `https://…` |
| `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` | WalletConnect | 32 hex characters |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Shared rate-limit store (Redis REST) | `https://…`, token string |
| `STORE_KEY_PREFIX` | Key prefix in that store | text, default `shelium:` |

3. Contract: deploy `SheliumSealBook` with the constructor arguments above (for example Foundry `forge create`), put the address, block and transaction into `src/config/contracts.ts`, run `npm run verify-deployment`.
4. After the deploy: `/` answers 200, `/api/health` says `ok: true` with chain id 99901, `/api/market` returns a pool price.

## Contributing

Fork the repository, branch from `main`, and run `npm run typecheck`, `npm test` and `npm run build`, and `bash setup.sh && forge test` in `contracts/` before opening a pull request. For a bug, open an issue with the expected and actual behavior and minimal steps. Keep private keys, seed phrases and environment values out of issues.

## Security

Please do not open a public issue for a suspected vulnerability. Use GitHub private vulnerability reporting: open the **Security** tab of this repository and choose **Report a vulnerability**. If that option is not available, write to security@shelium.xyz. The contracts, the API routes and the transactions the site builds are in scope; wallets, RPC providers, the explorer and the Uniswap v4 contracts are not. There is no bug bounty.

## Notices and license

This project's original code is released under the [MIT License](LICENSE). Self-hosted fonts: Plus Jakarta Sans, Cormorant Garamond and JetBrains Mono, under the SIL Open Font License 1.1 (license texts in `src/fonts/`). Wallet logos in `public/wallets/` belong to their projects and are used only to identify each wallet. The Shelium name, logo and artwork belong to the project and are not licensed for reuse as a brand.
