<p align="center">
  <img src="public/assets/brand/fademan-logo.png" width="128" height="128" alt="FADEMAN logo">
</p>

<h1 align="center">FADEMAN</h1>

<p align="center">
  <strong>The 24-hour prediction arena where being wrong pays.</strong><br>
  Log a call. Wait 24 hours. The wallets that miss the most split the daily $FADE airdrop.
</p>

<p align="center">
  Next.js 16 · React 19 · Tailwind 4 · Supabase · Solana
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

FADEMAN is a prediction arena on **Solana**. Holders of **$FADE** (SPL token) log **calls**: UP or DOWN on a listed token, with a confidence level and a short thesis. A wallet can also be **linked**, and its on-chain buys are then imported as UP calls automatically.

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

Linked wallets: buys of at least `MIN_BUY_USD` (USD value at purchase) found through Helius are imported every 15 minutes as UP calls with `source = 'onchain'`.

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
| Chain | `@solana/web3.js`, `@solana/spl-token` (classic SPL + Token-2022), `@solana/wallet-adapter-*` (Phantom, Solflare, Backpack and any Wallet Standard wallet) |
| Auth | Sign-In With Solana message, ed25519 verified on the server (`tweetnacl` + `bs58`), httpOnly session cookie |
| Market data | DexScreener (market cap, liquidity), Helius RPC (balances, mint decimals, linked-wallet history, payouts) |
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
SOLANA_PROVIDER=mock
PRICE_PROVIDER=mock
CALLOUT_SOURCES=mock
PAYOUT_MODE=dry_run
NEXT_PUBLIC_SOLANA_CLUSTER=devnet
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
| `SOLANA_PROVIDER` | `mock` or `helius` |
| `NEXT_PUBLIC_SOLANA_CLUSTER` | `mainnet-beta` or `devnet` |
| `HELIUS_RPC_URL` | Helius RPC (secret, embeds the API key) |
| `NEXT_PUBLIC_FADE_MINT` | $FADE mint; empty before launch (desk closed, "Contract address to be announced at launch") |
| `SOLANA_DISPENSER_PRIVATE_KEY` | Payout keypair (secret, devnet/mainnet payouts only) |
| `PAYOUT_MODE` | `dry_run`, `devnet` or `mainnet` |
| `PRICE_PROVIDER` | `mock` or `dexscreener` |
| `CALLOUT_SOURCES` | Comma list: `helius`, `pumpfun` (dormant), `mock` (local only); empty = off |
| `PUMPFUN_API_BASE` | Required only with `pumpfun` |
| `TOKEN_LIST_SOURCES` | Automatic Call Desk list: `dexscreener`, `activity`; empty = manual |
| `TEST_RULES` | `1` = fast staging rules (dry_run only) |
| `CRON_SECRET` | Shared secret for `/api/cron/*` |
| `SESSION_SECRET` | HMAC key for the session cookie |
| `NEWSLETTER_PROVIDER`, `NEWSLETTER_API_KEY` | `noop`, `buttondown`, `beehiiv` or `mailchimp` |

Consistency rules enforced at start-up: mock providers are refused in production (except `PRICE_PROVIDER=mock` with `PAYOUT_MODE=devnet`); any `PAYOUT_MODE` other than `dry_run` needs `SOLANA_PROVIDER=helius`, a mint and a dispenser key; `devnet` ⇔ cluster `devnet`, `mainnet` ⇔ cluster `mainnet-beta`; `TEST_RULES` only with `dry_run`.

Never commit `.env.local`. In production the environment is managed in the Vercel project.

## API

Route handlers live in `src/app/api/**`. Errors are always `{ "error": { "code": "...", "message": "..." } }`. State-changing routes check the request `Origin` first, then the session cookie. The client never sends prices, balances or results.

| Route | Methods | Purpose |
|---|---|---|
| `/api/auth/nonce` | POST | Single-use nonce (10 min, purpose `login` or `link_pumpfun`) |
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
4. `0004_solana_v2.sql`: Solana edition (base58 addresses, case-sensitive)
5. `0005_auto_token_list.sql`: `token_rules.managed` (manual / auto)

Every table has RLS; writes go through the service role only, and `blocked` tokens are filtered on the server and in the Realtime policy. Test migrations on a local instance (`npx supabase start`, then `npx supabase db reset`; needs Docker). Rule numbers are never stored in SQL: the app passes them from `src/lib/rules.ts`.

## Payouts

| `PAYOUT_MODE` | Behaviour |
|---|---|
| `dry_run` | Ranks and records the distribution, sends nothing |
| `devnet` | Real SPL transfers on Solana devnet (testing) |
| `mainnet` | Real transfers on mainnet-beta (after launch, small pool first) |

Each payout is an SPL transfer (`createAssociatedTokenAccountIdempotent` + `transferChecked`, decimals read from the mint) from the dispenser keypair. Payouts are idempotent per `(day, address)` and **blockhash-bound**: the transaction is signed locally, stored as `sent` with its signature, raw bytes and `last_valid_block_height`, then broadcast. While the blockhash is valid only the same raw transaction is re-sent; a row becomes `expired` only once the chain is past `last_valid_block_height` and the signature is still unknown. States: `pending → sent → confirmed | failed (send | reverted | expired)`.

## Frontend and mascot

The page follows the FADEMAN v2 design: loader, sticky header with ticker tape, hero, stats bar, marquee, How it works, Call Desk, Fade your own callouts, Your Wrong Score, Hall of Wrong with the next distribution and podium, Fade Feed, Why hold $FADE, Trust the desk, House rules, The Desk, The Daily Fade, footer and a "Log a call" button. Colours, fonts and spacing are tokens in `src/app/globals.css`; see [`DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md).

The mascot renders a WebP pose first (`public/assets/mascot/2d/`, ten poses) and switches to a 3D GLB scene only when the device can handle it and `public/assets/mascot/3d/manifest.json` lists the pose. `?mascot=2d` forces 2D. No GLB models ship yet, so the site runs fully on the 2D fallback. Spec: [`docs/MASCOT-3D-ASSET-SPEC.md`](docs/MASCOT-3D-ASSET-SPEC.md).

`prefers-reduced-motion: reduce` turns every animation off, including 3D.

## Security

- No secrets, keys, mints, URLs or fallback values in code; ESLint rejects `process.env` outside the two env modules.
- `SUPABASE_SERVICE_ROLE_KEY`, `HELIUS_RPC_URL`, `SOLANA_DISPENSER_PRIVATE_KEY`, `CRON_SECRET` and `SESSION_SECRET` are server-only and never logged; error text is redacted for long base58 strings, byte arrays, 64-hex values and JWTs.
- Wallet signatures are verified on the server against a message the server rebuilds (domain + chain ID), with single-use nonces bound to their purpose.
- Solana addresses and mints are case-sensitive: stored and compared exactly, never lowercased.
- Structured JSON logs without secrets.

## Status

The Solana edition is complete in code: wallet sign-in, Call Desk, settlement, Hall of Wrong, linked-wallet buy import (Helius), automatic token list, blockhash-bound payouts, and `lint`, `typecheck`, `build` and tests pass. pump.fun callout import is built but dormant because pump.fun blocks server clients.

Remaining before launch, tracked in [`docs/DEPLOY-CHECKLIST.md`](docs/DEPLOY-CHECKLIST.md) §4: apply migrations on the production Supabase project, verify Helius against real wallets, staging with `TEST_RULES`, a devnet payout cycle, then the $FADE launch and mainnet.

## Documents

| File | Read when |
|---|---|
| [`docs/FADEMAN-Dev-Brief.md`](docs/FADEMAN-Dev-Brief.md) | Source of truth for mechanics, data, API and anti-farming rules |
| [`PRD.md`](PRD.md) | Features, acceptance criteria, game rules, NFRs, open questions T1-T9 |
| [`ARCHITECTURE.md`](ARCHITECTURE.md) | Folder structure, schema + RLS, endpoints, cron, auth/settle/payout flows, env, ADRs |
| [`DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md) | Tokens, components, sections, mascot catalogue, motion, copy rules, visual QA |
| [`USER_FLOWS.md`](USER_FLOWS.md) | Step-by-step flows, every rejection, empty states, canonical UI messages |
| [`docs/DEPLOY-CHECKLIST.md`](docs/DEPLOY-CHECKLIST.md) | Rollout steps (§4 = Solana edition) |
| [`docs/PROGRESS.md`](docs/PROGRESS.md) | Chronological checkpoints |
| [`docs/MASCOT-3D-ASSET-SPEC.md`](docs/MASCOT-3D-ASSET-SPEC.md) | GLB contract for the 3D mascot |
| [`docs/PLAN-AUTO-TOKEN-LIST.md`](docs/PLAN-AUTO-TOKEN-LIST.md) | Automatic Call Desk token list |
| [`CLAUDE.md`](CLAUDE.md) | Working rules for this repo (conventions, security, phases) |

## Disclaimer

$FADE is a meme token with no promise of value. Nothing on this page is trading advice, including the calls on the leaderboard.
