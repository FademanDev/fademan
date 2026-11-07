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

## 2026-11-04 · Post-Phase 3 · Vercel crons parked (owner request)

**Why**: a Vercel deploy on the Hobby plan failed with "Hobby accounts are limited to daily cron jobs" because `vercel.json` scheduled `settle` every 5 minutes, `import-callouts` every 15 minutes and `distribute` twice a day.

**Done**: original schedule copied to `vercel.crons.backup.json`; `vercel.json` now `{ "crons": [] }` so the build can be tested. `docs/DEPLOY-CHECKLIST.md` (Hosting row, step 1.3) and README updated. No TypeScript, env or migration changes.

**[TERBUKA]**: Vercel Pro (restore the backup as-is) vs `pg_cron` + `pg_net` on Supabase. The schedule must not be reduced to daily (settle cadence is part of the rules). Note for the owner: even with crons removed, a Vercel deploy still fails at runtime unless the full env is set with non-mock providers (`src/lib/env.ts` production guard, intentional).


## 2026-11-05 · Post-Phase 3 · Migration executed on the owner's Supabase cloud project

**Why**: Docker is still not running locally; the owner created a Supabase project, pasted `0001_fademan_init.sql` into the Dashboard SQL Editor and filled `NEXT_PUBLIC_SUPABASE_URL`, the anon key, the service role key and `CRON_SECRET` in `.env.local`. Claude never ran `supabase link`/`db push`; access was only through supabase-js and the app's API routes, with values loaded by `@next/env` and never printed. Throwaway scripts live in `.tmp-check/` (gitignored, excluded from ESLint).

**Schema check**: 7 tables, view `settled_calls`, 9 functions present; RLS denies anon on the 6 private tables (`42501`); anon reads `calls` through `calls_public_read`; anon INSERT on `calls` refused.

**Finding (security, fixed in `0002_revoke_function_execute.sql`, NOT yet applied by the owner)**: anon/authenticated could EXECUTE every function (`snapshot_day` ran and returned 0; `insert_call` ran up to the foreign key). Cause: Supabase default privileges grant EXECUTE to those roles and 0001 only revoked from `public`. 0002 revokes EXECUTE on all functions except `is_mint_blocked`, revokes SELECT on `settled_calls` (the view had inherited the default grant), and alters default privileges for future objects. ARCHITECTURE §4.7, README, DEPLOY-CHECKLIST 1.1 updated.

**SQL fixture tests (service role, same fixtures as `tests/score.test.ts` / `tests/ranking.test.ts`)**: 29/29 passed — `wrong_score` (86/90/100/10/null), `wallet_aggregates` (wrong 5 / right 2 / streak 3, blocked mint ignored), `leaderboard` order + tie-breaks + `excluded_from_pool` flag + `bad_period`, `snapshot_day` (rank/share/amount/dry_run, idempotent, excluded wallet filtered before top 10, `shares_length`), `insert_call` (`token_cooldown`, liquidity `excluded`, `daily_limit`), `claim_settle_batch` lease/re-pick, `crowd_accuracy`, `bump_rate_limit` window reset, anon feed policy.

**End-to-end (`next dev` with inline `SESSION_SECRET`/mock providers/`PAYOUT_MODE=dry_run`, cloud DB)**: 36/36 passed — cron 401 without/with wrong secret; nonce → ed25519 sign → verify (tampered message 401, replay 401 `nonce_used`), session cookie httpOnly, wallet upsert; `POST /api/calls`: 401 no session, 403 foreign Origin, 400 bad body, 201 with ticket and `callsLeftToday`, client-sent `mc_start`/`result` ignored, 409 cooldown, 400 blocked / not open, 429 `daily_limit` on the 6th; settle cron settled 5 (up→right, down→wrong, claim cleared, second run batch 0); `/api/score` 3R/2W → score 37; distribute cron wrote one `dry_run` row (rank 1, 25 %, 1 250 000, no tx) for yesterday and returned 0 on rerun; leaderboard/stats consistent; newsletter (noop) and import-callouts (0 wallets) 200; Realtime via anon key delivered the allowed-mint INSERT and not the blocked-mint INSERT; logout clears the cookie. All test rows deleted afterwards (every table back to 0 rows); dev log contains no key fragments.

**Results**: `npm run lint` clean · `npx tsc --noEmit` clean · `npm run build` OK · 95 unit tests pass.

**Left**: owner applies `0002` in the SQL Editor → re-verify that anon RPC returns `42501`; real wallet extension test; GLB assets; T1-T9; cron hosting decision.

## 2026-11-05 · Post-Phase 3 · 0002 applied by the owner, verified; 0003 written

**Verified after 0002 (anon key)**: `42501` on `wallet_aggregates`, `leaderboard`, `crowd_accuracy`, `bump_rate_limit`, `claim_settle_batch`, `snapshot_day` and on `select settled_calls`; `is_mint_blocked` and the `calls` feed still readable; service role still executes all 9 functions and reads the view.

**Gap**: `wrong_score` still executable by anon. 0001 never revoked it from PUBLIC (every other function was), so 0002's revoke from anon/authenticated left the Postgres default PUBLIC grant. No data access (pure immutable helper), but it breaks the "no RPC from the browser" rule. `0003_revoke_wrong_score_public.sql` (one statement) written; ARCHITECTURE §2/§4.7, README, DEPLOY-CHECKLIST updated. **Waiting for the owner to apply 0003**, then `.tmp-check/verify0002.mjs` must print ALL GOOD.

## 2026-11-05 · Post-Phase 3 · 0003 applied by the owner, verified → cloud schema complete

**Verified (anon key)**: `42501` on all 7 non-policy functions (incl. `wrong_score`) and on `settled_calls`; `is_mint_blocked` + `calls` feed still readable. **Service role**: all 9 functions and the view OK. The cloud project now matches `supabase/migrations/0001-0003`. DB left with 0 rows in every table.

**Left**: real wallet extension test by the owner, GLB assets, T1-T9, cron hosting decision. Phases 4-5 remain LOCKED.

## 2026-11-06 · Chain switch Solana → Robinhood Chain · Phase 4A code migration (owner decision)

**Why**: the Vercel deploy returned 500 on every `/api/*` (env.ts refuses mock providers in production, by design). While discussing Phase 4 the owner moved the project to **Robinhood Chain** (EVM, Arbitrum Orbit L2; testnet 46630, mainnet 4663). Decisions D1-D8 and the full design are in the approved plan (`~/.claude/plans/saya-udah-testing-manual-shiny-dijkstra.md`): testnet first; **F6 pump.fun import removed**; wagmi + viem with a custom modal; DexScreener for prices; copy substitution "Solana" → "Robinhood Chain" only; brief addendum; Phase 4 split into **4A (code, mock + dry_run)** and **4B (testnet deploy)**; wallets to pass: MetaMask, Phantom (EVM), Robinhood Wallet via WalletConnect; 500 stays generic.

**Docs (plan §5)**: `PRD.md` v0.4, `docs/DEPLOY-CHECKLIST.md` v2 (4B testnet / 5 mainnet), addendum on top of `docs/FADEMAN-Dev-Brief.md`, `ARCHITECTURE.md` v0.5 (ADR-14 chain switch, ADR-15 nonce-bound payouts; ADR-12/13 ids were already taken), `USER_FLOWS.md` v0.4, `DESIGN_SYSTEM.md` v0.4, `CLAUDE.md` v0.3, `README.md`, `.env.example`.

**Code, per block (each ended lint/tsc/build/test green)**
- Block 1 · F6 removed: `pumpfun.ts`, `callouts.ts`, `api/callouts/*`, `cron/import-callouts`, `Callouts.tsx`, nav link, CSS, enums (`source=desk`, `purpose=login`), `pumpfun_linked_at`, `pumpfunDegraded`, `co_*` messages, `getMarketAt*`. Tests 95 → 90.
- Block 2+3 · env + chain + price: `env-types.ts`/`env.ts` rewritten (`CHAIN_PROVIDER mock|rpc`, `CHAIN_ID` = `NEXT_PUBLIC_CHAIN_ID`, `CHAIN_RPC_URL`, `NEXT_PUBLIC_FADE_TOKEN` 0x lowercase, `DISPENSER_PRIVATE_KEY` 0x64hex, `PAYOUT_MODE dry_run|testnet|mainnet` with chain-id agreement, `PRICE_PROVIDER mock|dexscreener`, `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID`); `src/lib/chain/{chains,types,mock,rpc,hold,index}.ts` (viem `robinhood`/`robinhoodTestnet`, ERC-20 `balanceOf`/`decimals`, `meetsMinimumHold` in raw units); `src/lib/price/dexscreener.ts` (`/token-pairs/v1/{slug}/{token}`, parser pure, cache key lowercase; slug `robinhood` [TERBUKA]); `src/lib/solana/*` and `solana-tracker.ts` deleted. `viem 2.57.16` installed. Tests 104.
- Block 4 · auth/format: `auth/address.ts` (lowercase storage, EIP-55 display, `sameAddress`), `auth/verify.ts` (EIP-191 via `viem.verifyMessage`, 130-hex signature, injectable verifier), `auth/message.ts` (header "FADEMAN wants you to sign in with your Robinhood Chain account:", checksum address line, `Chain ID:` line), routes normalise addresses, `shortAddress` → `0xd8dA…6045`, `explorer.ts` from viem's chain table. Tests 109.
- Block 5 · payouts: `payout.ts` nonce-bound state machine (reserve nonce → sign → persist `sent` → broadcast; re-broadcast identical raw on timeout; `fail_kind send|reverted|timeout|nonce_conflict`; `PayoutRaceError`; `errorText` redacts 64-hex), `chain/payout-rpc.ts` (viem sign/broadcast/receipt, `parseDispenserKey`), `distribution.ts` transitions, `cron/distribute` conditional persists, `supabase/migrations/0004_robinhood_chain.sql` (0x CHECKs, pump.fun enums/column dropped, `daily_results.tx_nonce/tx_from/tx_raw/fail_kind`, new status constraint, `insert_call` lower() guards). Tests 118.
- Block 6 · wallet: `wagmi 3.7.11` + `@tanstack/react-query 5.106.1`; `lib/wallet/{config,connectors}.ts`, `components/wallet/{WalletProviders,WalletModalProvider,WalletModal,SessionProvider,ConnectButton}.tsx`; `wallet.css` deleted, `.wallet-*` styles in `components.css`; copy D5 in `brand.ts`, `Hero.tsx` (CA box = EIP-55), `HowItWorks.tsx`; messages `wrong_network`, `wallet_empty`, `wallet_unconfigured`; nine `@solana/*`/`bs58`/`tweetnacl` packages removed. Tests 122.

**Results**: `npm run lint` clean (one justified `no-img-element` exception for EIP-6963 icons) · `npx tsc --noEmit` clean · `npm run build` OK · 122 unit tests pass.

**Left (4A)**: owner applies `0004_robinhood_chain.sql` in the SQL Editor (tables are empty) → `.tmp-check/verify0004.mjs` + `.tmp-check/e2e-evm.mjs` smoke against the cloud DB → owner's browser test (MetaMask, Phantom EVM, Robinhood Wallet) at localhost with `.env.local` completed per `.env.example`. Then "mulai Fase 4B".

## 2026-11-06 · Phase 4A · migration 0004 applied by the owner, smoke passed

**0004 verified on the cloud DB** (`.tmp-check/verify0004.mjs`, 20/20): base58 and upper-case addresses refused (`23514`), lowercase accepted; `pumpfun_linked_at` gone; `purpose` only `login`, `source` only `desk`; `calls.mint` format enforced; `daily_results` accepts `dry_run` with null nonce columns, refuses `sent` without `tx_nonce/tx_raw/tx_from`, refuses `failed` without `fail_kind`, accepts `pending` with a reserved nonce, refuses a non-hex `tx_hash`; `insert_call` lowercases address and mint; anon still `42501` on `insert_call` and still reads `calls`.

**End-to-end 4A** (`.tmp-check/e2e-evm.mjs` against `next dev` reading the owner's `.env.local`: `CHAIN_PROVIDER=mock`, `CHAIN_ID=46630`, `PAYOUT_MODE=dry_run`, `PRICE_PROVIDER=mock`), 34/34: stats without `pumpfunDegraded`; removed routes 404; cron 401 without secret; nonce 201 with the Robinhood Chain header, EIP-55 address line and `Chain ID: 46630`; `purpose` ignored; base58 address 400; verify: tampered 401 `message_mismatch`, other key 401 `signature_invalid`, valid 200 + httpOnly cookie with lowercase address, replay 401 `nonce_used`; session without `pumpfunLinkedAt`; calls: 401/403/201 (checksum mint stored lowercase, client `mc_start`/`result` ignored), base58 mint 400, cooldown 409, blocked 400, not-open 400, 6th 429; settle 5 (mock chain 18 decimals); score via upper-case query 37; distribute `dry_run` row with null nonce columns, rerun 0; leaderboard, newsletter (noop); Realtime via anon delivers allowed-mint insert only; logout clears the cookie. All rows deleted afterwards. Dev log: no `env.incomplete`, no key-like strings.

**Note**: the owner's `.env.local` had lost `CRON_SECRET` and lacked `NEXT_PUBLIC_APP_URL` / `SESSION_SECRET` after the rename; the owner re-added them. A stale `next dev` (pre-migration code) had been holding the Next 16 single-instance lock; the owner stopped it.

**Left (4A)**: owner's browser test at `http://localhost:3000` — MetaMask, Phantom (EVM mode), Robinhood Wallet via WalletConnect (needs `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID`): modal lists wallets, Switch network → add chain 46630, Sign in → `0x…` pill, account change → signed out, Sign out. Then "mulai Fase 4B".

## 2026-11-06 · "mulai Fase 4B" · decisions + preparation (no deploy yet)

**Owner decisions**: (1) `PRICE_PROVIDER=mock` allowed with `CHAIN_PROVIDER=rpc` while `PAYOUT_MODE=testnet`, also in production; never on mainnet (`src/lib/env.ts`, `tests/env.test.ts` +1 → 123 tests). (2) Crons from **GitHub Actions**: `.github/workflows/cron.yml` (settle `*/5`, distribute `5,35 0`, newsletter `30 0`, manual dispatch; secrets `FADEMAN_APP_URL`, `FADEMAN_CRON_SECRET`); `vercel.json` stays `"crons": []`. (3) Server RPC = public `https://rpc.testnet.chain.robinhood.com`. (4) Owner deploys the test ERC-20 + dispenser via MetaMask/Remix following the new `docs/TESTNET-TOKEN-REMIX.md`. [ASUMSI] the existing cloud Supabase project (0001-0004, empty) serves as the testnet DB.

**Verified**: DexScreener chain slug is `robinhood` (live pairs via `/latest/dex/search`, fields `marketCap`/`fdv`/`liquidity.usd`) → code comment and docs updated. Robinhood testnet RPC answers (chain id 46630, block ≈149.1M, gas 0.01 gwei) once the owner's VPN is on.

**Finding**: from the owner's ISP every `*.robinhood.com` host (RPC, explorer, faucet, docs) is DNS-hijacked to `202.3.218.139` with an `internetbaik.telkomsel.com` certificate; Alchemy and DexScreener are not. Vercel is unaffected; the owner uses a VPN for wallet add-network/faucet/Remix. Noted in DEPLOY-CHECKLIST §0.

**Docs**: DEPLOY-CHECKLIST (status unlocked, T4/RPC/Hosting rows, §1.1 secrets + guide link, §1.2 env, §1.3 step 3), README, CLAUDE.md (status, security rule 1, network rule), PRD (§8, R7, T4), ARCHITECTURE (§9, §11).

**Results**: lint clean · tsc clean · build OK · 123 tests.

**Next (owner)**: follow `docs/TESTNET-TOKEN-REMIX.md`; hand over contract address, dispenser address, test wallet addresses; set the Vercel env (§1.2) and GitHub secrets; redeploy. **Next (session)**: seed `token_rules` on the cloud DB, smoke the preview deploy (`/api/stats` → `payoutMode: "testnet"`), fund test wallets check, first settle/distribute cycle with a real ERC-20 transfer, explorer hash in `daily_results`.

## 2026-11-07 · Phase 4B · test ERC-20 deployed by the owner (Remix, Robinhood Chain Testnet)

`FadeTest` (name "FADE Test", symbol FADE, 18 decimals) at **`0x30526E9499d518048A7BeA0D54d406B78dF73B9C`**, deployer `0x29231337D18D403D307707f919c83464DE5acc24`, tx `0xf78778295bb1cc001f1db68dafac501fdfb51ec383855bd8e54abf46f0cdef2f`, block 150025641. Verified read-only via the public RPC: code present (3,554 bytes), totalSupply 1,000,000,000 FADE all held by the deployer, deployer gas ≈0.00999 ETH. Remix gotcha recorded: MetaMask's per-site network selector (bottom row `app.remix.live`) must be set to Robinhood Chain Testnet, otherwise Remix reads mainnet and shows 0 ETH.

**Next (owner)**: dispenser account, token + ETH transfers, test wallets funded, addresses handed over, Vercel env + GitHub secrets.

## 2026-11-07 · Phase 4B · dispenser funded

Dispenser EOA **`0x08df00EB69c045091A921C4519f91a4f066422e2`** (created by the owner in MetaMask; private key goes only to the Vercel env). Verified via RPC: 500,000,000 FADE (tx `0xf7163b359f63b4cb7517c8e06f8de65d1efffa5992dc0407ffd6966217b936c4`, block 150028726), 0.004 ETH gas, nonce 0. Deployer keeps 500,000,000 FADE and ≈0.006 ETH.

## 2026-11-07 · Phase 4B · Vercel `fademan-one.vercel.app`: every `/api/*` 500 (env), diagnosed

**Symptom**: `POST /api/auth/nonce` → `500 { code: "internal" }` on Vercel while localhost signs in. **Probe** (curl, read-only): `GET /api/tokens`, `/api/stats`, `/api/leaderboard` and `/api/auth/session` all `500 internal`. `session` only calls `getEnv()` + cookie parsing, so the cause is `EnvError` (Production env fails `validateEnv()`), not the origin guard (would be `403 bad_origin`) and not Supabase. Root cause: the owner copied `.env.local` into Vercel, i.e. `CHAIN_PROVIDER=mock` + `PAYOUT_MODE=dry_run` with `NEXT_PUBLIC_FADE_TOKEN`/`DISPENSER_PRIVATE_KEY` empty; R4 refuses mock in production. The domain also changed (`fademan-dev` → `fademan-one`), so `NEXT_PUBLIC_APP_URL` must follow.

**Fix (owner, Vercel Production)**: `NEXT_PUBLIC_APP_URL=https://fademan-one.vercel.app`, `CHAIN_PROVIDER=rpc`, `CHAIN_RPC_URL=https://rpc.testnet.chain.robinhood.com`, `CHAIN_ID`/`NEXT_PUBLIC_CHAIN_ID=46630`, `NEXT_PUBLIC_FADE_TOKEN=0x30526e9499d518048a7bea0d54d406b78df73b9c` (deployed 2026-11-07, see above), `DISPENSER_PRIVATE_KEY` (exported from the MetaMask dispenser account `0x08df…22e2`), `PAYOUT_MODE=testnet` (or `dry_run` until the key is set), `PRICE_PROVIDER=mock`, `NEWSLETTER_PROVIDER=noop`; remove the unused `NEXT_PUBLIC_CONTRACT_ADDRESS` and `ADMIN_SECRET`; redeploy. `.env.local` stays `mock`/`dry_run` for local work.

**Not done, by decision D8**: a distinct `503 env_invalid` code was considered (approved in today's plan before D8 was re-read) and **skipped**; 500 stays generic. Reopen only if the owner reverses D8. Troubleshooting note added to `docs/DEPLOY-CHECKLIST.md` §1.3 step 1 instead. No code change this checkpoint.

**Next**: owner sets the env + redeploys → `curl https://fademan-one.vercel.app/api/auth/session` must return `{"address":null}`, `/api/stats` → `payoutMode`; then browser sign-in with MetaMask (message `URI: https://fademan-one.vercel.app`, `Chain ID: 46630`), seed `token_rules`, GitHub secrets `FADEMAN_APP_URL=https://fademan-one.vercel.app` + `FADEMAN_CRON_SECRET`.
