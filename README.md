# FADEMAN

A 24-hour prediction arena on Solana. Holders of $FADE log their own UP/DOWN **calls** on listed tokens (or import their own pump.fun callouts). The backend **settles** every call at T+24h on market cap, keeps a **Wrong Score**, and the ten wallets with the highest **wrong rate** each UTC day split the daily airdrop. Everyone else gets a live list of who to fade.

This repository replaces the former REKT FABEL codebase. Mechanics, data model, API and security rules come from `docs/FADEMAN-Dev-Brief.md`; the five project documents in the root are the detailed plan.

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

Next.js 16 (App Router, Turbopack), React 19, Tailwind 4 (`@theme` tokens in `src/app/globals.css`), Supabase (Postgres + RLS + Realtime), `@solana/web3.js` 1.x + `@solana/spl-token`, Solana wallet adapter (Phase 3), `tweetnacl` + `bs58` for server-side signature verification (Phase 2).

**3D exception.** The brief says "no 3D"; the project owner carved out one exception: the mascot. `three` + `@react-three/fiber` + `@react-three/drei` are used **only** in `src/components/mascot/`, loaded with `next/dynamic` when the section nears the viewport, with a mandatory 2D WebP fallback (no WebGL, `prefers-reduced-motion`, missing GLB, weak device). No GLB models exist yet; the site runs fully on the 2D fallback until they are added to `public/assets/mascot/3d/`.

## Phases

| Phase | Scope | Status |
|---|---|---|
| 1 | Cleanup + security (remove REKT, close the six brief findings, env validation, tooling guards) | done |
| 2 | Backend, data, logic: migrations + RLS, wallet auth, Call Desk, settlement, score/ranking, pump.fun import, dry-run distribution, newsletter, unit tests | done (DB execution pending local Docker test) |
| 3 | Frontend from the FADEMAN template, wallet adapter, living mascot with 2D fallback, local QA, asset spec + deploy checklist docs | done (wallet extensions and Realtime need the owner's manual test) |
| 4 | Deploy to **devnet** (the brief uses devnet, not "testnet", as the test stage) | **locked** |
| 5 | Deploy to mainnet | **locked** |

During Phases 1-3 only `PAYOUT_MODE=dry_run` exists and nothing touches a Solana network; RPC and price sources are mocked (`SOLANA_PROVIDER=mock`, `PRICE_PROVIDER=mock`). Mock providers are refused when `NODE_ENV` or `VERCEL_ENV` is `production`.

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

Never commit `.env.local`. The service-role key, Helius URL, dispenser key, cron secret and session secret are server-only.

## Security notes

- The previous codebase had a Helius API key hardcoded in a public repo. Rotate it in the Helius dashboard; deleting the file does not remove it from git history.
- `.claude/settings.json` denies git, Solana CLI, Supabase cloud commands and reading `.env*` files for Claude Code sessions. It is an extra layer, not a security boundary: it matches command text only.
- Supabase migrations live in `supabase/migrations`. They are tested on a local Supabase instance (Docker) only; nothing is pushed to a cloud project from a dev session.

## API and cron

Route handlers live in `src/app/api/**`. Error responses are `{ error: { code, message } }`. Every state-changing route checks the request `Origin` first, then the session cookie; every `/api/cron/*` route checks `CRON_SECRET` (`Authorization: Bearer` or `x-cron-secret`) before any work. The cron schedule lives in `vercel.crons.backup.json`; `vercel.json` ships an empty `crons` list because Vercel Hobby only allows daily jobs (see `docs/DEPLOY-CHECKLIST.md`, Hosting). Crons are not deployed in Phases 1-3; run crons locally with `curl -H "Authorization: Bearer $CRON_SECRET" localhost:3000/api/cron/settle`.

The Supabase schema is `supabase/migrations/` (`0001_fademan_init.sql`, `0002_revoke_function_execute.sql`, `0003_revoke_wrong_score_public.sql`; apply in order). Test it on a local instance (`npx supabase start` then `npx supabase db reset`, needs Docker) or, when the owner provides a project, by pasting each file into the Dashboard SQL Editor; never `supabase link`/`db push` from a dev session. Rule numbers are never stored in SQL; the app passes them from `src/lib/rules.ts`.

## Frontend notes

Sections are one component each in `src/components/sections/`; copy is verbatim from the template with rule numbers interpolated from `src/lib/rules.ts`. Template CSS is ported class-for-class to `src/app/components.css` on top of the `@theme` tokens. The wallet modal (`@solana/wallet-adapter-react-ui`) is restyled in `src/app/wallet.css`; Backpack connects through Wallet Standard auto-detection.

Mascots: `<Mascot pose size live state>` renders the WebP first (with a CSS perspective rig: pointer tilt, stacked depth, masked gloss, floating chips, floor shadow), then crossfades to a GLB scene only when the device is capable and `public/assets/mascot/3d/manifest.json` lists the pose. `?mascot=2d` forces 2D, `?mascot=placeholder` shows the procedural pipeline-check rig, and `prefers-reduced-motion` turns every animation off. See `docs/MASCOT-3D-ASSET-SPEC.md`.

## Assets

`public/assets/mascot/2d/*.webp` are the ten mascot poses copied from the FADEMAN landing template (`template-fademan/`, which is read-only). `public/assets/mascot/3d/manifest.json` lists which GLB poses exist (none yet; see `docs/MASCOT-3D-ASSET-SPEC.md`, written in Phase 3). `src/app/icon.svg` is a temporary favicon (`TODO(asset)`).

## Disclaimer

$FADE is a meme token with no promise of value. Nothing on this page is trading advice, including the calls on the leaderboard.
