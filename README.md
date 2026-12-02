<p align="center">
  <img src="public/assets/brand/fademan-logo.png" width="128" height="128" alt="FADEMAN logo">
</p>

<h1 align="center">FADEMAN</h1>

<p align="center">
  <strong>The 24-hour prediction arena where being wrong pays.</strong><br>
  Log a call. Wait 24 hours. The wallets that miss the most split the daily $FADE airdrop.
</p>

<p align="center">
  Next.js 16 · React 19 · Tailwind 4 · Supabase · Elysium (Kinetiq)
</p>

---

## Contents

- [What it is](#what-it-is)
- [How a call works](#how-a-call-works)
- [Game rules](#game-rules)
- [Stack](#stack)
- [Project structure](#project-structure)
- [Getting started](#getting-started)
- [Environment](#environment)
- [API](#api)
- [Cron jobs](#cron-jobs)
- [Database](#database)
- [Payouts](#payouts)
- [Frontend and mascot](#frontend-and-mascot)
- [Security](#security)
- [Status](#status)
- [Documents](#documents)
- [Disclaimer](#disclaimer)

## What it is

FADEMAN is a prediction arena on **Elysium** by Kinetiq (EVM, gas HYPE; mainnet chain id 99901, testnet 99801). Holders of **$FADE** (ERC-20) log **calls**: UP or DOWN on a listed token, with a confidence level and a short thesis. A wallet can also be **linked**, and its on-chain buys are then imported as UP calls automatically.

Every call **settles** 24 hours later on market cap. The backend keeps a **Wrong Score** for every wallet, ranks wallets in the **Hall of Wrong**, and each UTC day the ten wallets with the highest **wrong rate** split the daily $FADE airdrop. Everyone else gets a live list of who to fade.

## How a call works

```
Sign in (wallet signature) ──► Call Desk: token + UP/DOWN + confidence + thesis
                                   │  server checks hold, daily limit, cooldown, liquidity
                                   ▼
                     call stored with market cap at T+0 (status: open)
                                   │  cron settle, T+24h
                                   ▼
             right / wrong / void (move under threshold) / excluded / disqualified
                                   │  cron distribute, 00:05 UTC
                                   ▼
       top 10 wrong rate of the day ──► daily $FADE pool split by rank
```

Linked wallets: buys of at least `MIN_BUY_USD` (USD value at import) are read from the chain RPC every 15 minutes and imported as UP calls with `source = 'onchain'`. A buy is a successful transaction in which the wallet's balance of a token went up while it paid with ETH, WETH or USDG; airdrops and transfers from others never count.

## Game rules

All numbers live in [`src/lib/rules.ts`](src/lib/rules.ts) and nowhere else. Values marked `TODO(decision): T3` there are still proposals.

| Rule | Value |
|---|---|
| Minimum $FADE held to call (and at settlement) | 10,000 |
| Calls per wallet per UTC day (all sources) | 5 |
| Cooldown per token | 24 h |
| Settlement window | 24 h after the call |
| Minimum liquidity at call time | $15,000 (below → `excluded`) |
| Void threshold | move under 0.5% → `void` |
| Settled calls needed to rank | 5 today · 25 week · 100 all time |
| Daily airdrop pool | 5,000,000 $FADE |
| Pool shares, rank 1-10 | 25 · 18 · 13 · 10 · 8 · 7 · 6 · 5 · 4 · 4 % |
| Minimum buy imported from a linked wallet | $5 |

**Wrong Score** = `min(100, round(wrong_rate × 90 + min(settled, 50) / 5))`, where `wrong_rate = wrong / (wrong + right)` ([`src/lib/score.ts`](src/lib/score.ts)).

`TEST_RULES=1` swaps in fast staging values (1 h settlement, 1 h cooldown, $1K liquidity, 2 calls to rank) and shows a `TEST RULES` label. It is only accepted while `PAYOUT_MODE=dry_run` and must be removed before launch.

## Stack

| Layer | Choice |
|---|---|
| Framework | Next.js 16.2 (App Router, Turbopack), React 19.2, TypeScript strict |
| Styling | Tailwind 4 (`@theme` tokens in `src/app/globals.css`), fonts via `next/font` (Gloock, Hanken Grotesk, JetBrains Mono) |
| Data | Supabase: Postgres + RLS + Realtime (read-only in the browser) |
| Chain | `viem` (server: ERC-20 reads, signature checks, payouts, buy import), `wagmi` + `@tanstack/react-query` (browser wallets through EIP-6963: MetaMask, Phantom in EVM mode, …; custom wallet picker) |
| Auth | EIP-191 message signature (`personal_sign`) verified on the server with `viem`, httpOnly session cookie |
| Market data | DexScreener chain `elysium` (market cap, liquidity, price), the chain's JSON-RPC (balances, decimals, linked-wallet buys, payouts) |
| Motion | CSS-first scroll motion, `gsap` (core) + `canvas-confetti` for the v2 UI, all off under `prefers-reduced-motion` |
| 3D | `three` + `@react-three/fiber` + `@react-three/drei`, **only** for the mascot, with a mandatory 2D fallback |
| Tests | Vitest |

## Project structure

```
src/
  app/                 routes, layout, global CSS; api/**/route.ts
  components/
    sections/          one component per landing section (Hero, CallDesk, HallOfWrong, FadeFeed, ...)
    ui/                BrandMark, Loader, Reveal, CountUp, EmptyState, Fab, ...
    mascot/            2D/3D mascot, capability detection, GLB scene
    wallet/            wallet providers, ConnectButton, session context
  hooks/
  lib/                 pure logic (rules, score, settle, ranking, distribution, payout) + server adapters
    auth/ chain/ price/ callouts/ tokens/ newsletter/ supabase/ client/
  types/
supabase/
  migrations/          0001-0005, applied in order
  ops/                 pg_cron_schedule.sql (scheduler, not a migration)
tests/                 vitest suites + fixtures
public/assets/         brand logo, mascot WebP (2d/) and GLB manifest (3d/)
```

## Getting started

Requirements: Node.js 20.9+ (the Next.js 16 minimum) and npm.

```bash
npm install
cp .env.example .env.local   # then fill it in, see Environment
npm run dev                  # http://localhost:3000
```

For a fully local run without RPC or market data, use the mock providers:

```
CHAIN_PROVIDER=mock
CHAIN_ID=99801
NEXT_PUBLIC_CHAIN_ID=99801
PRICE_PROVIDER=mock
CALLOUT_SOURCES=mock
PAYOUT_MODE=dry_run
```

`npm run dev` starts even when variables are missing: it logs which names are absent, every `/api/*` route answers 500 and the sections show their empty states. `npm run start` refuses to start until the environment is complete and consistent.

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` | Production build (no runtime secrets needed) |
| `npm run start` | Production server (mock providers are refused) |
| `npm run lint` | ESLint, including the "no `process.env` outside the env modules" rule |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run test` | Vitest unit tests (pure logic, env guards, payout state machine) |

## Environment

Every variable is read through [`src/lib/env.ts`](src/lib/env.ts) (server) or [`src/lib/public-env.ts`](src/lib/public-env.ts) (`NEXT_PUBLIC_*` only). There are **no fallback values in code**; `src/instrumentation.ts` validates the environment when the server starts and reports variable names only, never values. See [`.env.example`](.env.example) for comments on each one.

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase project, browser Realtime (read-only, RLS) |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only database writes |
| `NEXT_PUBLIC_APP_URL` | Public origin: sign-in message domain/URI, share links, Origin guard |
| `CHAIN_PROVIDER` | `mock` or `rpc` |
| `CHAIN_ID`, `NEXT_PUBLIC_CHAIN_ID` | `99901` (mainnet) or `99801` (testnet); both must be equal |
| `CHAIN_RPC_URL` | JSON-RPC URL (a provider URL with an API key is a secret) |
| `NEXT_PUBLIC_FADE_TOKEN` | $FADE ERC-20 address; empty before launch (desk closed, "Contract address to be announced at launch") |
| `DISPENSER_PRIVATE_KEY` | Payout key (secret, testnet/mainnet payouts only) |
| `PAYOUT_MODE` | `dry_run`, `testnet` or `mainnet` |
| `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` | Optional; empty hides the WalletConnect row (its SDK package is not installed) |
| `PRICE_PROVIDER` | `mock` or `dexscreener` (mainnet only) |
| `CALLOUT_SOURCES` | Comma list: `rpc` (buys from linked wallets), `mock` (local only); empty = off |
| `TOKEN_LIST_SOURCES` | Automatic Call Desk list: `dexscreener`, `activity`; empty = manual |
| `TEST_RULES` | `1` = fast staging rules (dry_run only) |
| `CRON_SECRET` | Shared secret for `/api/cron/*` |
| `SESSION_SECRET` | HMAC key for the session cookie |
| `NEWSLETTER_PROVIDER`, `NEWSLETTER_API_KEY` | `noop`, `buttondown`, `beehiiv` or `mailchimp` |

Consistency rules enforced at start-up: mock providers are refused in production (except `PRICE_PROVIDER=mock` with `PAYOUT_MODE=testnet`); any `PAYOUT_MODE` other than `dry_run` needs `CHAIN_PROVIDER=rpc`, the token address and a dispenser key; `testnet` ⇔ chain 99801, `mainnet` ⇔ chain 99901; `PRICE_PROVIDER=dexscreener`, `CALLOUT_SOURCES=rpc` and `TOKEN_LIST_SOURCES` need chain 99901; `TEST_RULES` only with `dry_run`.

Never commit `.env.local`. In production the environment is managed in the Vercel project.

## API

Route handlers live in `src/app/api/**`. Errors are always `{ "error": { "code": "...", "message": "..." } }`. State-changing routes check the request `Origin` first, then the session cookie. The client never sends prices, balances or results.

| Route | Methods | Purpose |
|---|---|---|
| `/api/auth/nonce` | POST | Single-use nonce (10 min, purpose `login` or `link_onchain`) |
| `/api/auth/verify` | POST | Verify the signed message, open a session |
| `/api/auth/session` | GET | Current session |
| `/api/auth/logout` | POST | Close the session |
| `/api/calls` | GET, POST | List calls / log a call (`mint`, `direction`, `confidence`, `thesis` only) |
| `/api/callouts/link` | GET, POST, DELETE | Linked-wallet status, link, unlink |
| `/api/tokens` | GET | Call Desk token list |
| `/api/score` | GET | Wrong Score for a wallet |
| `/api/leaderboard` | GET | Hall of Wrong (today / week / all time) |
| `/api/stats` | GET | Stats bar figures |
| `/api/newsletter` | POST | The Daily Fade signup |

## Cron jobs

Every `/api/cron/*` route checks `CRON_SECRET` (`Authorization: Bearer` or `x-cron-secret`, constant-time compare) before touching the database, RPC or anything else.

| Job | Schedule (UTC) | Does |
|---|---|---|
| `settle` | every 5 min | Settles calls past T+24h |
| `import-callouts` | every 15 min | Imports linked-wallet buys as UP calls |
| `distribute` | 00:05 (+ retry 00:35) | Ranks yesterday and pays the top 10 |
| `refresh-tokens` | 00:10 | Rebuilds the automatic Call Desk list |
| `newsletter` | 00:30 | Sends The Daily Fade |

The schedule runs on Supabase `pg_cron` + `pg_net`, defined in [`supabase/ops/pg_cron_schedule.sql`](supabase/ops/pg_cron_schedule.sql) (app URL and secret stored in Supabase Vault). It is run once by the project owner in the SQL Editor and is deliberately not a migration. The GitHub Actions workflow `.github/workflows/cron.yml` remains for manual runs. Locally:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" localhost:3000/api/cron/settle
```

## Database

Migrations live in `supabase/migrations/` and are applied in order:

1. `0001_fademan_init.sql`: tables, enums, RLS
2. `0002_revoke_function_execute.sql`
3. `0003_revoke_wrong_score_public.sql`
4. `0004_robinhood_chain.sql`: EVM addresses (lowercase `0x`), nonce-bound payout columns
5. `0005_robinhood_v2.sql`: buy import (`source = 'onchain'`, `wallets.onchain_linked_at`, `link_onchain`), `token_rules.managed` (manual / auto)

`supabase/ops/` holds SQL that is not a migration: the pg_cron schedule and the tokenized-stock blocklist.

Every table has RLS; writes go through the service role only, and `blocked` tokens are filtered on the server and in the Realtime policy. Test migrations on a local instance (`npx supabase start`, then `npx supabase db reset`; needs Docker). Rule numbers are never stored in SQL: the app passes them from `src/lib/rules.ts`.

## Payouts

| `PAYOUT_MODE` | Behaviour |
|---|---|
| `dry_run` | Ranks and records the distribution, sends nothing |
| `testnet` | Real ERC-20 transfers on Elysium Testnet (testing) |
| `mainnet` | Real transfers on mainnet (after launch, small pool first) |

Each payout is an ERC-20 `transfer` from the dispenser account, with decimals read from the token contract. Payouts are idempotent per `(day, address)` and **nonce-bound**: a row reserves one dispenser nonce, the transaction is signed locally, stored as `sent` with its hash, raw bytes and nonce, then broadcast. A slow transaction is only ever re-broadcast as the identical raw transaction, so it cannot pay twice; a new nonce is taken only after the old one provably reverted. States: `pending → sent → confirmed | failed (send | reverted | timeout | nonce_conflict)`; `timeout` and `nonce_conflict` stop for manual review.

## Frontend and mascot

The page follows the FADEMAN v2 design: loader, sticky header with ticker tape, hero, stats bar, marquee, How it works, Call Desk, Fade your own callouts, Your Wrong Score, Hall of Wrong with the next distribution and podium, Fade Feed, Why hold $FADE, Trust the desk, House rules, The Desk, The Daily Fade, footer and a "Log a call" button. Colours, fonts and spacing are tokens in `src/app/globals.css`; see [`DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md).

The mascot renders a WebP pose first (`public/assets/mascot/2d/`, ten poses) and switches to a 3D GLB scene only when the device can handle it and `public/assets/mascot/3d/manifest.json` lists the pose. `?mascot=2d` forces 2D. No GLB models ship yet, so the site runs fully on the 2D fallback. Spec: [`docs/MASCOT-3D-ASSET-SPEC.md`](docs/MASCOT-3D-ASSET-SPEC.md).

`prefers-reduced-motion: reduce` turns every animation off, including 3D.

## Security

- No secrets, keys, mints, URLs or fallback values in code; ESLint rejects `process.env` outside the two env modules.
- `SUPABASE_SERVICE_ROLE_KEY`, `CHAIN_RPC_URL`, `DISPENSER_PRIVATE_KEY`, `CRON_SECRET` and `SESSION_SECRET` are server-only and never logged; error text is redacted for 64-hex values, JWTs and the RPC URL.
- Wallet signatures are verified on the server against a message the server rebuilds (domain + chain ID), with single-use nonces bound to their purpose.
- Addresses are stored and compared in lowercase `0x` form (database CHECKs enforce it); the EIP-55 checksum form is for display only.
- Structured JSON logs without secrets.

## Status

The Elysium edition (2026-12-03, built on the Robinhood Chain v2 code) is complete in code: wallet sign-in, Call Desk, settlement, Hall of Wrong, linked-wallet buy import over the chain RPC, automatic token list, nonce-bound payouts, and `lint`, `typecheck`, `build` and tests pass. Earlier Solana and Robinhood Chain editions live on their own branches.

Remaining before launch, tracked in [`docs/DEPLOY-CHECKLIST.md`](docs/DEPLOY-CHECKLIST.md) §7: apply migrations 0001-0005 on a new Supabase project, move the scheduler, browser wallet tests, staging with `TEST_RULES`, a testnet payout cycle, then the $FADE launch and mainnet.

## Documents

| File | Read when |
|---|---|
| [`docs/FADEMAN-Dev-Brief.md`](docs/FADEMAN-Dev-Brief.md) | Source of truth for mechanics, data, API and anti-farming rules |
| [`PRD.md`](PRD.md) | Features, acceptance criteria, game rules, NFRs, open questions T1-T9 |
| [`ARCHITECTURE.md`](ARCHITECTURE.md) | Folder structure, schema + RLS, endpoints, cron, auth/settle/payout flows, env, ADRs |
| [`DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md) | Tokens, components, sections, mascot catalogue, motion, copy rules, visual QA |
| [`USER_FLOWS.md`](USER_FLOWS.md) | Step-by-step flows, every rejection, empty states, canonical UI messages |
| [`docs/DEPLOY-CHECKLIST.md`](docs/DEPLOY-CHECKLIST.md) | Rollout steps (§7 = Elysium edition; §5 = Robinhood Chain v2) |
| [`docs/PROGRESS.md`](docs/PROGRESS.md) | Chronological checkpoints |
| [`docs/MASCOT-3D-ASSET-SPEC.md`](docs/MASCOT-3D-ASSET-SPEC.md) | GLB contract for the 3D mascot |
| [`docs/PLAN-AUTO-TOKEN-LIST.md`](docs/PLAN-AUTO-TOKEN-LIST.md) | Automatic Call Desk token list |
| [`CLAUDE.md`](CLAUDE.md) | Working rules for this repo (conventions, security, phases) |

## Disclaimer

$FADE is a meme token with no promise of value. Nothing on this page is trading advice, including the calls on the leaderboard.
