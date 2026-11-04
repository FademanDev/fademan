# FADEMAN — Progress log

Chronological checkpoints so a session can resume when context is lost. Newest at the bottom. Each entry: what is done, what is left, decisions, test results.

## 2026-11-04 · Phase 1 complete — cleanup + security

**Done**
- `.claude/settings.json` deny rules (git, gh, solana/spl-token/anchor CLIs, Supabase cloud commands incl. `npx` variants, `.env*` reads, `supabase/.temp`). Verified: `git status`, `npx supabase migration list`, `cat .env.local` are refused; `cat .env.example` allowed.
- Removed REKT leftovers: 4 Python scripts, `scratch/`, `docs/00-20`, `REKT-Project-Brief.md`, `reks-brief.md`, `walkthrough.md`, `rekt-landing-page (1).html`, 4 old assets + 3 default SVGs, `src/app/icon.png`, all 5 API routes, `KnowledgeGraph`, `VoxelParticles`, empty `Providers.tsx`, `src/utils/supabase.ts`, `supabase/schema.sql`, stale `.next/`.
- Dependencies: removed `wagmi`, `viem`, `@rainbow-me/rainbowkit`, `react-force-graph-3d`, `d3`, `@types/d3`, `@tanstack/react-query`; added `server-only@0.0.1`; bumped `@solana/web3.js` to `^1.99.0` (peer of wallet-adapter-react). `npm audit fix` (non-breaking) applied.
- New: `.gitignore`, `.env.example`, `src/lib/env.ts` (pure `validateEnv` + R4 guards), `src/lib/public-env.ts`, `src/lib/brand.ts`, `src/instrumentation.ts`, ESLint env rules, `globals.css` `@theme` tokens, `layout.tsx` (next/font: Gloock 400, Hanken Grotesk variable + italic, JetBrains Mono variable), `page.tsx` scaffold (hero + footer, template copy, no demo data), `icon.svg` (TODO(asset)), `public/assets/mascot/2d/*.webp` (10), `public/assets/mascot/3d/manifest.json` (empty), folder skeleton, README.
- Brief moved to `docs/FADEMAN-Dev-Brief.md`.

**Decisions**
- `SOLANA_PROVIDER=mock|helius` env added (brief lists only `HELIUS_RPC_URL`); mock forbidden in production; `PAYOUT_MODE≠dry_run` requires helius and no mock price provider.
- `NEXT_PUBLIC_FADE_MINT` may be empty only while `SOLANA_PROVIDER=mock` (T2 undecided) — [ASUMSI].
- JetBrains Mono loaded as a variable font (Turbopack rejects a multi-weight static query).
- Backpack via Wallet Standard (official adapter deprecated); per-wallet adapter packages instead of `-wallets` (Phase 3).

**Results**: `npm run lint` clean · `npx tsc --noEmit` clean · `npm run build` OK (routes `/`, `/_not-found`, `/icon.svg`, all static) · smoke tests (placeholders passed inline, no `.env.local`): `next start` without env → EnvError listing 11 variable names, HTTP 500; `next start` with mock providers → refused (R4); `next start` with non-mock placeholders → HTTP 200, `lang="en"`, CA empty state, disclaimer; `next dev` with mock → HTTP 200. No forbidden words in served HTML.

**Left for Phase 2**: see ARCHITECTURE.md §4-§9 and the plan blocks 2A/2B/2C.

## 2026-11-04 · Phase 2 · Block 2A — migration + pure logic + tests

**Done**: `supabase/migrations/0001_fademan_init.sql` (7 tables, RLS on all, anon SELECT policy on `calls` via `is_mint_blocked()` SECURITY DEFINER, realtime publication, functions `insert_call` (advisory lock, daily cap + cooldown), `claim_settle_batch` (lease instead of long FOR UPDATE), view `settled_calls`, `wrong_score`, `wallet_aggregates` (streak via gaps-and-islands), `leaderboard`, `snapshot_day` (idempotent, exclusions before top 10), `crowd_accuracy`, `bump_rate_limit`). Pure libs `rules.ts`, `score.ts`, `settle.ts`, `ranking.ts`, `antisybil.ts`, `distribution.ts`, `auth/{message,nonce,verify}.ts`, `origin-guard.ts`, `ticket.ts`. Tests: 72 → 89 (score, settle, ranking, distribution/antisybil, auth, origin-guard, env, session, ticket, payout, pumpfun).
**Decisions**: numbers passed into SQL functions from `rules.ts` (single source); `vitest 5.0.5` (5.1.0 was 2 days old), `@types/node ^22` (vitest peer), `bs58 6.0.0` installed directly (was only transitive), tsconfig target ES2020 (BigInt for SPL amounts), `vitest.config.mts` (ESM).
**Left**: DB-level execution of the migration needs Docker (daemon not running).

## 2026-11-04 · Phase 2 · Block 2B — server infra + auth + adapters

**Done**: `env.ts` guards R4 + 7 unit tests of combinations; `log.ts` (redaction), `http.ts` (ApiError, `{ error: { code, message } }`, origin guard), `messages.ts` (USER_FLOWS §14), `cron-auth.ts` (timingSafeEqual, first line), `rate-limit.ts` (DB-backed, per IP and per address), `supabase/{server,anon}.ts` (`server-only`), `auth/session.ts` (HMAC cookie, 7d, Secure in prod, constant-time) + `auth/current.ts` + `auth/consume-nonce.ts` (single-use burn with `used_at IS NULL` filter); adapters `price/{mock,solana-tracker}`, `solana/{mock,helius}`, `newsletter/{noop,buttondown}`; `next.config.ts` security headers (CSP deferred: TODO(decision)).
**Decisions**: `getMarketAt` falls back to current price flagged `:at-import`; rate limit fails open on DB error (logged) [ASUMSI]; Buttondown as the only implemented provider, others throw until T7.

## 2026-11-04 · Phase 2 · Block 2C — routes + cron + payout + docs

**Done**: routes `auth/{nonce,verify,session,logout}`, `calls` (POST body only `mint, direction, confidence, thesis`; GET public list), `tokens`, `score`, `leaderboard`, `stats`, `callouts/{link,manual}`, `newsletter`; cron `settle` (claim → quote per mint → balance per wallet → `decideResult` → write guarded by claim token; nonce cleanup), `import-callouts`, `distribute` (SQL snapshot + payout branch only when mode ≠ dry_run), `newsletter` (Daily Fade, once per day via `job_runs.meta`); `payout.ts` state machine + `payout-chain.ts` (web3.js/spl-token, decimals from mint); `pumpfun.ts` single module with defensive parsers; `vercel.json` (not deployed); lint/tsc/build/tests green.
**Finding (T6)**: the pump.fun capture lists `advanced-api-v2.pump.fun` `/callouts` and `/callout/list/{listId}` with **no response schema and no documented per-wallet filter**; `listId` = wallet is an [ASUMSI]. Automatic import cannot be verified without a live capture.
**Smoke (next dev, DB unreachable on purpose)**: cron without/wrong secret → 401 before any DB call; right secret → 500 generic after auth; foreign Origin → 403; same origin without session → 401 canonical; bad bodies → 400 with template messages; `/api/stats` → 500 generic (fixed: previously swallowed DB errors and returned zeros); security headers on every response; 0 secret values in logs.
**Left**: DB execution test (Docker daemon not running), Phase 3 frontend.

## 2026-11-04 · Phase 3 complete — frontend + mascot + local QA

**Done**
- Dependencies (R8-checked): `@solana/wallet-adapter-react 0.15.40`, `-react-ui 0.9.40`, `-base 0.9.28`, `-phantom 0.9.30`, `-solflare 0.6.34`, `@react-three/fiber 9.8.2`, `@react-three/drei 10.7.9`. `node_modules` rebuilt after a disk-full (`ENOSPC`) partial install corrupted the tree. Draco decoder copied to `public/draco/`.
- CSS: template ported class-for-class to `src/app/components.css` on the `@theme` tokens; `mascot.css` (2D rig, 3D frame, bubble/placard); `wallet.css` (adapter modal restyle).
- Sections (one component each): Tape, Nav (mobile Menu toggle), Hero, HowItWorks, CallDesk (gated / form / ticket / my calls), Callouts (link steps, real sign message, link, manual import, IMPORT PAUSED), WrongScore (real scan log, verdict card, period, judge another wallet, Share on X), HallOfWrong (countdown, Next distribution, tabs with `aria-controls`, DRY RUN tag, empty per tab), FadeFeed (Realtime + crowd accuracy), HouseRules, TheDesk (10 cards + 2 "Artwork pending" slots), DailyFade (newsletter form), Footer (disclaimer always visible).
- Wallet: WalletProviders (Phantom, Solflare, Wallet Standard → Backpack; adapter errors in restyled CustomAlert), SessionProvider/useSession (nonce → signMessage → verify, one retry on expired nonce, accountChanged → logout), ConnectButton (Connect wallet → Sign in → 7xQp…k3Fa + Sign out).
- Mascot: `Mascot` (2D first, 3D crossfade when capable + manifest lists the pose), `Mascot2D` CSS rig (pointer tilt, 4-12 stacked depth layers, masked gloss, floating chips, floor shadow, react pulse), `Mascot3D` (next/dynamic, ssr false), `MascotScene` (Canvas, frameloop never off-screen, dpr ≤ 1.5, brass lighting, ContactShadows, particles), `MascotRig` (GLB clips idle/react/talk/win/lose, Head pointer-follow), `PlaceholderRig` (`?mascot=placeholder`), `useMascotCapability` (`?mascot=2d`, reduced motion, WebGL2, memory/cores/saveData, manifest).
- Docs: `docs/MASCOT-3D-ASSET-SPEC.md`, `docs/DEPLOY-CHECKLIST.md` (document only), DESIGN_SYSTEM v0.3, ARCHITECTURE v0.3, PRD v0.3, CLAUDE.md status, README.
- Tests: 92 (format helpers added). Lint, tsc, build green.

**QA (Chrome headless, dev server with mock env, DB unreachable on purpose)**: 1440/768/390 full-page screenshots match the template layout (hero 2-col → 1-col with mascot first at ≤900, loop 4/2/1, cast 5/3/2, nav links hidden ≤620 with Menu toggle); `--force-prefers-reduced-motion` renders plain images without rig/chips; `?mascot=2d` forces 2D; `?mascot=placeholder` mounts the canvas, badge, particles and DOM bubble/placard; served HTML has no DEMO/EXAMPLE/sample/Fable/Anthropic; three.js absent from the 29 initial chunks; disclaimer present.

**Fixed during QA**: template `.mascot img{position:relative}` beat the rig's `position:absolute` (13 layers stacked vertically) → rig selectors raised to `.m2d-stack .m2d-*`; empty-state mascot sized by `.empty .empty-art`; Daily pool from `rules.ts` when stats fail; DOM bubble/placard shown only in 3D mode because `classic.webp` already paints them.

**Not verified here**: real wallet extensions (Phantom/Solflare/Backpack), Realtime with a database, GLB loading (no model exists), placeholder rig rendering under real WebGL (swiftshader shows the body dark and no head; needs a real GPU check), CustomAlert flows. See the Phase 3 report "Uji manual untuk pemilik".

## 2026-11-04 · Post-Phase 3 · dev server without env (owner request)

**Done**: `src/instrumentation.ts` now logs `env.incomplete` (variable names only) and keeps `next dev` running when `getEnv()` throws, so the frontend can be previewed before Supabase/secrets exist. `next start`/`VERCEL_ENV=production` still fail hard; no fallback values were added. `/api/*` answer 500 via `handle()`, sections render empty/error states, Fade Feed shows "Reconnecting…" (public Supabase env empty → Realtime off). New `tests/instrumentation.test.ts` (3). README, ARCHITECTURE §9, `.env.example` updated.

