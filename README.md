# FADEMAN

A 24-hour prediction arena on **Robinhood Chain** (EVM, Arbitrum Orbit L2; chain switched from Solana on 2026-11-06). Holders of the $FADE ERC-20 log their own UP/DOWN **calls** on listed tokens. The backend **settles** every call at T+24h on market cap, keeps a **Wrong Score**, and the ten wallets with the highest **wrong rate** each UTC day split the daily airdrop. Everyone else gets a live list of who to fade.

This repository replaces the former REKT FABEL codebase. Mechanics, data model, API and security rules come from `docs/FADEMAN-Dev-Brief.md` (read its 2026-11-06 addendum first); the five project documents in the root are the detailed plan.

## Documents

| File | Read when |
|---|---|
| `CLAUDE.md` | Working rules for this repo (phases, security rules, conventions) |
| `docs/FADEMAN-Dev-Brief.md` | Source of truth for mechanics, data, API, anti-farming rules |
| `PRD.md` | Features, acceptance criteria, game rules, NFRs, open questions T1-T9 |
| `ARCHITECTURE.md` | Folder structure, schema + RLS, endpoints, cron, auth/settle/payout flows, env, 3D mascot |
| `DESIGN_SYSTEM.md` | Tokens, components, sections, mascot catalogue, motion, copy rules, visual QA |
| `USER_FLOWS.md` | Step-by-step flows, every rejection, empty states, canonical UI messages |
| `docs/PROGRESS.md` | Chronological checkpoints per phase/block |

## Stack

Next.js 16 (App Router, Turbopack), React 19, Tailwind 4 (`@theme` tokens in `src/app/globals.css`), Supabase (Postgres + RLS + Realtime), `viem` (Robinhood Chain definitions, EIP-191 verification, ERC-20 reads and transfers), `wagmi` + `@tanstack/react-query` (wallets: EIP-6963 injected such as MetaMask and Phantom in EVM mode, WalletConnect for Robinhood Wallet) with a custom modal, DexScreener for market cap and liquidity.

**3D exception.** The brief says "no 3D"; the project owner carved out one exception: the mascot. `three` + `@react-three/fiber` + `@react-three/drei` are used **only** in `src/components/mascot/`, loaded with `next/dynamic` when the section nears the viewport, with a mandatory 2D WebP fallback (no WebGL, `prefers-reduced-motion`, missing GLB, weak device). No GLB models exist yet; the site runs fully on the 2D fallback until they are added to `public/assets/mascot/3d/`.

## Phases

| Phase | Scope | Status |
|---|---|---|
| 1 | Cleanup + security (remove REKT, close the six brief findings, env validation, tooling guards) | done |
| 2 | Backend, data, logic: migrations + RLS, wallet auth, Call Desk, settlement, score/ranking, dry-run distribution, newsletter, unit tests | done (Solana; migrations 0001-0003 verified on the owner's cloud project 2026-11-05) |
| 3 | Frontend from the FADEMAN template, wallet, living mascot with 2D fallback, local QA, asset spec + deploy checklist docs | done (Solana) |
| 4A | Code migration to Robinhood Chain (EVM): wagmi/viem wallet, EIP-191 sign-in, ERC-20 reads, DexScreener, nonce-bound payouts, migration 0004, pump.fun import removed | in progress (code done; 0004 + smoke pending the owner) |
| 4B | Deploy to **Robinhood Chain Testnet** (chain id 46630) with real ERC-20 transfers; mock price allowed on testnet; crons via GitHub Actions | **unlocked 2026-11-06**, in progress |
| 5 | Deploy to mainnet (chain id 4663) | **locked** |

Through Phase 4A only `PAYOUT_MODE=dry_run` exists and the server never opens an RPC; chain and price sources are mocked (`CHAIN_PROVIDER=mock`, `PRICE_PROVIDER=mock`). Mock providers are refused when `NODE_ENV` or `VERCEL_ENV` is `production`, with one exception decided for Phase 4B: `PRICE_PROVIDER=mock` is accepted while `PAYOUT_MODE=testnet` because DexScreener does not index the testnet.

## Commands

```bash
npm install
npm run dev        # next dev   (needs .env.local, see below)
npm run build      # next build (no runtime secrets needed)
npm run start      # next start (production mode: mock providers are refused)
npm run lint       # eslint, incl. the "no process.env fallback" rule
npm run typecheck  # tsc --noEmit
npm run test       # vitest unit tests for src/lib (pure logic, env guards, payout state machine)
```

## Environment

Copy `.env.example` to `.env.local` and fill it in. Every variable is read through `src/lib/env.ts` (server) or `src/lib/public-env.ts` (`NEXT_PUBLIC_*` only). There are **no fallback values in code**: `src/instrumentation.ts` validates the environment when the server starts (names only are reported, never values). `next start` / production refuses to start if anything is missing or inconsistent. `next dev` only logs a `env.incomplete` warning and keeps serving, so the frontend can be viewed before Supabase and the secrets exist; every `/api/*` route answers 500 and the sections show their empty/error states until `.env.local` is complete. ESLint rejects `process.env.X || "..."` and any `process.env` read outside the two env modules.

Never commit `.env.local`. The service-role key, RPC URL (may embed a provider key), dispenser private key, cron secret and session secret are server-only. `CHAIN_ID` and `NEXT_PUBLIC_CHAIN_ID` must be equal (46630 testnet, 4663 mainnet).

## Security notes

- The previous (REKT) codebase had an RPC provider key hardcoded in a public repo. Rotate it at the provider; deleting the file does not remove it from git history.
- Payouts are nonce-bound (ADR-15): the signed raw transaction is persisted before it is broadcast and re-broadcast verbatim on timeout, so a slow transaction is never paid twice; `timeout` and `nonce_conflict` rows need manual review.
- `.claude/settings.json` denies git, Solana CLI (legacy), Supabase cloud commands and reading `.env*` files for Claude Code sessions. It is an extra layer, not a security boundary: it matches command text only.
- Supabase migrations live in `supabase/migrations`. They are tested on a local Supabase instance (Docker) only; nothing is pushed to a cloud project from a dev session.

## API and cron

Route handlers live in `src/app/api/**`. Error responses are `{ error: { code, message } }`. Every state-changing route checks the request `Origin` first, then the session cookie; every `/api/cron/*` route checks `CRON_SECRET` (`Authorization: Bearer` or `x-cron-secret`) before any work. The cron schedule lives in `vercel.crons.backup.json`; `vercel.json` ships an empty `crons` list because Vercel Hobby only allows daily jobs (see `docs/DEPLOY-CHECKLIST.md`, Hosting). Since Phase 4B the schedule runs from GitHub Actions (`.github/workflows/cron.yml`, repository secrets `FADEMAN_APP_URL` and `FADEMAN_CRON_SECRET`); locally run a cron with `curl -H "Authorization: Bearer $CRON_SECRET" localhost:3000/api/cron/settle`.

The Supabase schema is `supabase/migrations/` (`0001_fademan_init.sql`, `0002_revoke_function_execute.sql`, `0003_revoke_wrong_score_public.sql`, `0004_robinhood_chain.sql`; apply in order; 0004 requires empty tables). Test it on a local instance (`npx supabase start` then `npx supabase db reset`, needs Docker) or, when the owner provides a project, by pasting each file into the Dashboard SQL Editor; never `supabase link`/`db push` from a dev session. Rule numbers are never stored in SQL; the app passes them from `src/lib/rules.ts`.

## Frontend notes

Sections are one component each in `src/components/sections/`; copy is verbatim from the template (with the owner's 2026-11-06 substitution "Solana" → "Robinhood Chain") and rule numbers interpolated from `src/lib/rules.ts`. Template CSS is ported class-for-class to `src/app/components.css` on top of the `@theme` tokens. The wallet modal is a custom component (`src/components/wallet/WalletModal.tsx`, styles `.wallet-*` in `components.css`) listing EIP-6963 wallets and WalletConnect; `ConnectButton` shows Connect wallet → Switch network → Sign in → `0xd8dA…6045`.

Mascots: `<Mascot pose size live state>` renders the WebP first (with a CSS perspective rig: pointer tilt, stacked depth, masked gloss, floating chips, floor shadow), then crossfades to a GLB scene only when the device is capable and `public/assets/mascot/3d/manifest.json` lists the pose. `?mascot=2d` forces 2D, `?mascot=placeholder` shows the procedural pipeline-check rig, and `prefers-reduced-motion` turns every animation off. See `docs/MASCOT-3D-ASSET-SPEC.md`.

## Assets

`public/assets/mascot/2d/*.webp` are the ten mascot poses copied from the FADEMAN landing template (`template-fademan/`, which is read-only). `public/assets/mascot/3d/manifest.json` lists which GLB poses exist (none yet; see `docs/MASCOT-3D-ASSET-SPEC.md`, written in Phase 3). `src/app/icon.svg` is a temporary favicon (`TODO(asset)`).

## Disclaimer

$FADE is a meme token with no promise of value. Nothing on this page is trading advice, including the calls on the leaderboard.
