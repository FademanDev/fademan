# FADEMAN — Deploy checklist (Phase 4B Robinhood Chain testnet, Phase 5 mainnet)

> **2026-12-03: FADEMAN moves to Elysium by Kinetiq (mainnet 99901, testnet 99801, gas HYPE). Use §7** (on-chain reservation: `docs/deployment/elysium/`). §5-§6 are the Robinhood Chain v2 edition and stay for rollback. Earlier note, 2026-11-14: FADEMAN is on Robinhood Chain again (edition v2, branch `robinhood-v2`), use §5. §0-§3 are the first Robinhood edition (chain facts in §0 still hold; the Axiom rollout in §3 is dead). §4 is the Solana edition and stays for rollback.

| | |
|---|---|
| Version | v2 · 2026-11-06 (v0.1 of 2026-11-04 described Solana devnet and is superseded) |
| Status | **Phase 4B UNLOCKED 2026-11-06** (owner wrote "mulai Fase 4B" after the 4A smoke passed). **Phase 5 UNLOCKED 2026-11-08** (owner: go to mainnet today without the CA; see §2.0 pre-launch mode). The testnet payout cycle was abandoned before its first settle. Progress is tracked in `docs/PROGRESS.md` |

Chain: **Robinhood Chain** (EVM, Arbitrum Orbit L2). Phase 4B proves one full cycle (call → settle → distribute with a real ERC-20 transfer) on Robinhood Chain **Testnet**; Phase 5 goes to mainnet with a small pool first. The server never connects to Robinhood Chain during 4A; 4B may use testnet only; mainnet only in Phase 5.

### Chain facts (verified 2026-11-06 via `docs.robinhood.com/chain/connecting`; reference only, never hardcoded in code)

| Item | Testnet (Phase 4B) | Mainnet (Phase 5) |
|---|---|---|
| Chain ID | 46630 (`0xB626`) | 4663 (`0x1237`) |
| Public RPC | `https://rpc.testnet.chain.robinhood.com` | `https://rpc.mainnet.chain.robinhood.com` |
| Explorer (Blockscout) | `https://explorer.testnet.chain.robinhood.com` | `https://robinhoodchain.blockscout.com` |
| Gas | ETH (18 decimals) from `faucet.testnet.chain.robinhood.com` or bridged from Sepolia | ETH |
| `viem/chains` definition | `robinhoodTestnet` | `robinhood` (viem ≥ 2.55) |
| RPC providers | Alchemy (official), Chainstack, QuickNode, GetBlock, Dwellir, or the public RPC | same |

One third-party aggregator lists the testnet as 46646; the official docs say 46630. Use 46630.

## 0. Decisions that must be closed first

| ID | Decision | Needed by |
|---|---|---|
| T1 | Ticker: `$FADE` vs `$FADEMAN` / `$WRONG` (`src/lib/brand.ts` `TOKEN_SYMBOL`) | Phase 5 (copy) |
| T2 | ERC-20 $FADE contract address on Robinhood Chain; who deploys it and how (Pons / standard deploy); fate of old-token and Solana $FADE holders (`NEXT_PUBLIC_FADE_TOKEN`) | Phase 4B (owner-deployed test token), Phase 5 (real token) |
| T3 | Numbers: min hold 10,000, pool 5,000,000, shares 25/18/…/4, min liquidity $15K, void ±0.5% (`src/lib/rules.ts`) | Phase 4B |
| T4 | **Closed 2026-11-06:** DexScreener (`PRICE_PROVIDER=dexscreener`, no key). Chain slug `robinhood` **verified** the same day against live pairs. Testnet tokens are not indexed → `PRICE_PROVIDER=mock` is allowed while `PAYOUT_MODE=testnet` (owner decision, see 1.2) | — |
| T5 | Allowlist policy for `token_rules` (manual / automatic / both) and the initial list, keyed by 0x contract address | Phase 4B |
| T6 | **Closed 2026-11-06:** F6 pump.fun import removed entirely; no import test exists | — |
| T7 | Newsletter provider (`NEWSLETTER_PROVIDER`; only Buttondown is implemented) | Phase 5 |
| T8 | Domain; fate of the old domain (`NEXT_PUBLIC_APP_URL`, sign-in message URI) | Phase 4B (preview domain), Phase 5 |
| T9 | Owner of the tragedy blocklist and the sybil review before the first payout | Phase 5 |
| WalletConnect | WalletConnect Cloud project id (`NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID`), required for Robinhood Wallet (decision D7). Public value, created by the owner | Phase 4B |
| RPC provider | **Decided 2026-11-06 for 4B:** the public `https://rpc.testnet.chain.robinhood.com` (Alchemy in Phase 5). One URL from env with limited retries; no fallback list. **Note:** from an Indonesian ISP connection the Robinhood RPC hostnames can be DNS-hijacked ("Internet Positif" block page certificate); the Vercel server is unaffected, but the owner's browser wallet needs a VPN or DNS-over-HTTPS (1.1.1.1 / 8.8.8.8) to add/switch to chain 46630 | Phase 4B |
| CSP | Content-Security-Policy is not set (`next.config.ts`); needs nonce/hash tuning for the custom wallet modal, the WalletConnect relay (`wss://relay.walletconnect.com`) and three.js | Phase 5 |
| Hosting | Vercel plan vs cron frequency (settle every 5 minutes); alternative `pg_cron` + `pg_net`. **[TERBUKA]** 2026-11-04: Vercel Hobby rejects any schedule more frequent than daily, so the real schedule is parked in `vercel.crons.backup.json` and `vercel.json` ships `"crons": []`. **Decided 2026-11-06 for 4B: GitHub Actions** (`.github/workflows/cron.yml`, repository secrets `FADEMAN_APP_URL` and `FADEMAN_CRON_SECRET`) calls the cron routes on the same schedule; `vercel.json` keeps `"crons": []`. GitHub schedules can lag a few minutes; acceptable on testnet, reconsider Vercel Pro / `pg_cron` for mainnet. Do not downgrade the schedule to daily: `SETTLE_MAX_ATTEMPTS` and the T+24 h settle assume a 5-minute cadence. The backup holds only `settle`, `distribute`, `newsletter`. **Decided 2026-11-10: Supabase `pg_cron` + `pg_net`** (`supabase/ops/pg_cron_schedule.sql`, §4.2a): GitHub `schedule` fired 8 times in a day instead of ~16 per hour. `cron.yml` keeps only manual *Run workflow*. | Phase 4B |

## 1. Phase 4B — Robinhood Chain testnet

### 1.1 What the owner prepares (never in the repo)

- [ ] A **testnet dispenser EOA** (fresh key, `0x` + 64 hex) funded with testnet ETH for gas from the faucet or bridged from Sepolia. Its private key goes only into the hosting env as `DISPENSER_PRIVATE_KEY`; never into a file in this repo.
- [ ] **Deploy a test ERC-20** (standard OpenZeppelin `ERC20`, 18 decimals) on the testnet via Remix or Foundry **outside this repo** (no Solidity/Foundry in the repo). Record the contract address and send a supply to the dispenser EOA. This address is `NEXT_PUBLIC_FADE_TOKEN` for 4B.
- [ ] WalletConnect Cloud project id (with the preview domain in its allowed origins).
- [ ] RPC URL: the public `https://rpc.testnet.chain.robinhood.com` (decision 2026-11-06). Follow `docs/TESTNET-TOKEN-REMIX.md` for the token, dispenser and funding steps.
- [ ] GitHub repository secrets `FADEMAN_APP_URL` and `FADEMAN_CRON_SECRET` for `.github/workflows/cron.yml` (the workflow only runs once the repo is on GitHub with Actions enabled).
- [ ] Supabase project for testnet (separate from production). Apply **every** file in `supabase/migrations/` in order: `0001_fademan_init.sql`, `0002_revoke_function_execute.sql`, `0003_revoke_wrong_score_public.sql`, **`0004_robinhood_chain.sql` (new: `0x` lowercase address CHECKs, `purpose in ('login')`, `source in ('desk')`, drop `pumpfun_linked_at`, payout columns `tx_nonce`/`tx_from`/`tx_raw`/`fail_kind`, new `daily_results_status_consistent`)**. Apply from the owner's machine or CI, or by pasting each file into the Dashboard SQL Editor; not from a dev session. If the tables already hold Solana-format rows, truncate in FK order (`daily_results, calls, auth_nonces, rate_limits, job_runs, wallets, token_rules`) or rename them to `*_solana_archive` and apply 0001-0004 fresh; never "convert" addresses. After applying, confirm with the anon key that `snapshot_day` is refused (`42501`) and that a base58 or upper-case address is rejected by `wallets_address_check`.
- [ ] Vercel project (or other host) with a preview domain.
- [ ] Secrets: `CRON_SECRET`, `SESSION_SECRET` (`openssl rand -hex 32` each), optional `NEWSLETTER_API_KEY`.
- [ ] Wallets for the manual test: MetaMask (injected), Phantom in EVM mode (EIP-6963), Robinhood Wallet (WalletConnect).

### 1.2 Environment (testnet)

```
NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
NEXT_PUBLIC_APP_URL=https://<preview-domain>
CHAIN_PROVIDER=rpc
CHAIN_ID=46630
NEXT_PUBLIC_CHAIN_ID=46630
CHAIN_RPC_URL=https://rpc.testnet.chain.robinhood.com   (or the Alchemy URL)
NEXT_PUBLIC_FADE_TOKEN=0x<test ERC-20 contract, 40 hex>
DISPENSER_PRIVATE_KEY=<0x + 64 hex, testnet dispenser only>
PAYOUT_MODE=testnet
NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID=<project id>
PRICE_PROVIDER=mock          (testnet exception, decided 2026-11-06; dexscreener on mainnet)
CRON_SECRET, SESSION_SECRET
NEWSLETTER_PROVIDER=noop (or buttondown + NEWSLETTER_API_KEY)
```

`src/lib/env.ts` refuses: mock providers in production; `CHAIN_ID` ≠ `NEXT_PUBLIC_CHAIN_ID`; `PAYOUT_MODE=testnet` with a chain id other than 46630 (`mainnet` ⇔ 4663); `PAYOUT_MODE≠dry_run` without `CHAIN_PROVIDER=rpc`; `CHAIN_PROVIDER=rpc` without `CHAIN_RPC_URL` or with an unsupported chain id; `NEXT_PUBLIC_FADE_TOKEN` not matching `^0x[0-9a-fA-F]{40}$`; `DISPENSER_PRIVATE_KEY` not matching `^0x[0-9a-fA-F]{64}$` (the value never appears in the error). The old names (`SOLANA_PROVIDER`, `HELIUS_RPC_URL`, `NEXT_PUBLIC_FADE_MINT`, `SOLANA_DISPENSER_PRIVATE_KEY`, `PRICE_API_KEY`) are gone; delete them from the host env. The server will not start until the set above is consistent.

**Price on testnet (decided 2026-11-06).** DexScreener indexes mainnet only; the test ERC-20 has no pair. `src/lib/env.ts` therefore allows `PRICE_PROVIDER=mock` together with `CHAIN_PROVIDER=rpc` while `PAYOUT_MODE=testnet`, also when `VERCEL_ENV=production`. Chain, balances and transfers are real; only market cap is the deterministic mock. `PAYOUT_MODE=mainnet` with a mock price is still refused, and the chain is never mocked outside `dry_run`.

### 1.3 Steps

1. Deploy; confirm the server starts (no `EnvError` in logs) and `/api/stats` returns `payoutMode: "testnet"` (and no `pumpfunDegraded` field). **Troubleshooting (seen 2026-11-07):** if *every* route answers `500 internal`, including `GET /api/auth/session` (which only reads env + cookie, no database), the Production env failed `validateEnv()`; the response stays generic by decision D8, so open Vercel → Logs and search `api.unhandled`: `err.message` lists the offending variable **names** (never values). Usual causes: `CHAIN_PROVIDER=mock` copied from `.env.local` (refused in production), `CHAIN_PROVIDER=rpc` without `CHAIN_RPC_URL`/`NEXT_PUBLIC_FADE_TOKEN`, `PAYOUT_MODE=testnet` without `DISPENSER_PRIVATE_KEY`, `NEXT_PUBLIC_APP_URL` still pointing at an old `*.vercel.app` domain (that one gives `403 bad_origin`, not 500). After fixing, **Redeploy**: `NEXT_PUBLIC_*` values are inlined at build time.
2. Seed `token_rules` with 2-3 tokens by **lowercase 0x contract address** that the price provider can quote (or the mock, per the [TERBUKA] above); `blocked = false`, `allowed = true`. The $FADE test token itself must not be in the allowlist (`token_is_fade`).
3. Enable crons: push the repo to GitHub, add the secrets `FADEMAN_APP_URL` and `FADEMAN_CRON_SECRET`, enable Actions; trigger `cron` once via *Run workflow* (`settle`) and verify `job_runs` rows appear for `settle`, `distribute`, `newsletter` over the next day. (`vercel.json` keeps `"crons": []`; Vercel Pro / `pg_cron` remain the mainnet alternatives.)
4. Wallet test from the owner's machine with MetaMask, Phantom (EVM mode) and Robinhood Wallet (WalletConnect QR): with the wallet on another network the button reads "Switch network" and the add-network prompt for chain 46630 appears (`switchChain` → `wallet_addEthereumChain`); sign in (message header `FADEMAN wants you to sign in with your Robinhood Chain account:` with `Chain ID: 46630`); the pill shows the EIP-55 address as `0x…` 6…4; changing the account logs out. Log 5+ calls across wallets, wait 24 h (or temporarily lower `CALL_WINDOW_HOURS` in a testnet-only branch), confirm settle results and the feed.
5. Let `distribute` run at 00:05 UTC: rows `pending → sent → confirmed`, each with `tx_nonce`, `tx_from` (= dispenser, lowercase), `tx_raw`, and a `tx_hash` visible at `https://explorer.testnet.chain.robinhood.com/tx/<hash>`. Check that the on-chain transfer equals `amount × 10^decimals` of the test token.
6. Failure path: empty the dispenser (tokens or gas) for one run → the row becomes `failed` with `fail_kind` and `last_error`, `paid_at` null; refund, then confirm the 00:35 UTC retry pays it exactly once.
7. **Slow-tx test ("must not be paid twice")**: make one transfer stall (for example a paused RPC or a fee below the network minimum) so the row stays `sent` past `PAYOUT_CONFIRM_TIMEOUT_MS`. Expected: the next run re-broadcasts the **same** `tx_raw` (same hash, same nonce) or ends in `failed/timeout`; it never signs a second transaction with a new nonce. When the original tx finally mines, the row ends `confirmed` and the explorer shows exactly one transfer for that `(day, address)`. `failed/timeout` and `failed/nonce_conflict` are terminal and need manual review (same-nonce fee bump is a 4B feature, **[TERBUKA]**).
8. Newsletter: subscribe with a real address; confirm double opt-in and the 00:30 UTC issue (or the `noop` log).
9. Record outcomes in `docs/PROGRESS.md`.

### 1.4 Rollback (testnet)

Testnet has no real value. Rollback = disable crons, set `PAYOUT_MODE=dry_run`, redeploy. Keep the Supabase data for diagnosis (`daily_results.tx_*`, `fail_kind`, `last_error`, `job_runs`).

## 2. Phase 5 — mainnet

### 2.0 Pre-launch mode (decided 2026-11-08: mainnet live before the $FADE contract exists)

Owner decisions 2026-11-08: (1) Phase 5 opens now; (2) the CA is installed later via env + **Redeploy** (Vercel applies *any* env change only on redeploy, so "no redeploy" was not achievable; a DB-stored CA was declined); (3) the existing `fademan-one` Vercel project and the same Supabase project move to mainnet (testnet data purged); (4) GitHub cron secrets point at mainnet only.

Code: `NEXT_PUBLIC_FADE_TOKEN` may be empty while `PAYOUT_MODE=dry_run` (`env.ts`); on a real chain without a token `deskClosed()` makes `POST /api/calls` answer `403 desk_closed` ("The desk opens at launch."), `holdsMinimum` return false without an RPC call, and the Call Desk overlay show the same line with no Connect button. The Hero CA box and the footer Network column show "Contract address to be announced at launch" (owner wording 2026-11-09). If the Production env still carries the **testnet** token from Phase 4B, clear `NEXT_PUBLIC_FADE_TOKEN` and redeploy, otherwise the testnet address is shown as the CA. Everything else (sign-in on 4663, feed, Hall of Wrong, stats, crons, dry-run snapshots) runs normally.

**Owner steps (same Vercel project):**

1. Supabase SQL Editor, purge the testnet rows in FK order (the mints are mock placeholders and the wallet rows hold testnet balances):
   ```sql
   delete from public.daily_results; delete from public.calls; delete from public.auth_nonces;
   delete from public.rate_limits; delete from public.job_runs; delete from public.wallets; delete from public.token_rules;
   ```
2. Vercel → Production env (then **Redeploy**):
   ```
   CHAIN_PROVIDER=rpc
   CHAIN_ID=4663
   NEXT_PUBLIC_CHAIN_ID=4663
   CHAIN_RPC_URL=https://rpc.mainnet.chain.robinhood.com
   PAYOUT_MODE=dry_run
   PRICE_PROVIDER=dexscreener
   NEXT_PUBLIC_FADE_TOKEN=            (delete the variable or leave it empty)
   DISPENSER_PRIVATE_KEY=             (delete: the testnet key must never stay in a mainnet env)
   CRON_SECRET, SESSION_SECRET        (rotate: openssl rand -hex 32; update the GitHub secret FADEMAN_CRON_SECRET)
   NEXT_PUBLIC_APP_URL                (unchanged until the production domain, T8)
   NEWSLETTER_PROVIDER=noop
   ```
3. Verify: `curl https://fademan-one.vercel.app/api/auth/session` → `{"address":null}`; `/api/stats` → `payoutMode: "dry_run"`; `/api/tokens` → `[]` until seeded; in the browser the wallet switches to chain 4663, the sign-in message says `Chain ID: 4663`, the CA box reads "Contract address to be announced at launch" and COPY is disabled, the desk overlay reads "The desk opens at launch." with no Connect button.
4. `token_rules` for mainnet: only tokens with a live DexScreener pair on chain `robinhood` quote; a token without a pair is a dead market and every call on it is `excluded`. Snapshot 2026-11-08 via `/latest/dex/search`: 9 pairs on `robinhood`, a single base token above `MIN_LIQUIDITY_USD` (≈$108K liquidity), the next one at ≈$15K (borderline). **[TERBUKA]** the owner/Bimo pick the allowlist; the desk cannot open with an empty allowlist anyway.
5. GitHub: `FADEMAN_APP_URL` unchanged, `FADEMAN_CRON_SECRET` = the rotated value. Crons now hit mainnet in dry run (settle reads DexScreener, distribute writes `dry_run` rows, no transfers).

**Installing the CA later (one Redeploy):** set `NEXT_PUBLIC_FADE_TOKEN=0x<mainnet $FADE>`, add `DISPENSER_PRIVATE_KEY` of a **new mainnet dispenser** funded with a few days of pool + ETH, keep `PAYOUT_MODE=dry_run` for the 1-2 day observation of §2.2 step 1, then switch to `PAYOUT_MODE=mainnet` with a reduced `DAILY_POOL` (§2.2 step 2). Each change is an env edit + Redeploy (≈1-2 minutes, no downtime).

**Not covered by the pre-launch deploy:** the "slow tx is never paid twice" test (§1.3 step 7) and the failure path (step 6) never ran on testnet. Run them on mainnet with the reduced pool before raising it, or re-run on testnet in a separate Vercel project.

### 2.1 Before

- [ ] T1-T9 closed (T2: the real $FADE ERC-20 contract on Robinhood Chain mainnet); `rules.ts` numbers final; copy reviewed (no price promises; disclaimer verbatim).
- [ ] All secrets rotated for mainnet; a **new mainnet dispenser EOA** (never the testnet key) funded with **a few days of pool only** plus ETH for gas; its key never shared.
- [ ] Production Supabase project; migrations 0001-0004 applied in order; `token_rules` allowlist and blocklist loaded (lowercase 0x); sybil review process agreed (T9).
- [ ] `CHAIN_ID=4663`, `NEXT_PUBLIC_CHAIN_ID=4663`, mainnet `CHAIN_RPC_URL`, `PAYOUT_MODE=mainnet`, `PRICE_PROVIDER=dexscreener` with the chain slug verified against a real mainnet pair; env guard passes (no mock anywhere).
- [ ] WalletConnect project id with the production domain (T8) in its allowed origins.
- [ ] CSP decided and tested with the wallet modal, the WalletConnect relay and the mascot canvas.
- [ ] Final visual check by Bimo (brief milestone 9).

### 2.2 Staged launch

1. Deploy with `PAYOUT_MODE=dry_run` on mainnet data for 1-2 days; inspect `daily_results` dry-run rows and the DexScreener quotes stored in `calls.mc_start` / `liq_start`.
2. Switch to `PAYOUT_MODE=mainnet` with a **reduced `DAILY_POOL`** (owner's number) for the first payouts; confirm each `tx_hash` at `https://robinhoodchain.blockscout.com/tx/<hash>`.
3. Raise the pool to the decided value; announce.

### 2.3 Rollback (mainnet)

- Payout problem: set `PAYOUT_MODE=dry_run` and redeploy (stops transfers within one deploy; snapshots keep being written). Investigate `daily_results.last_error`, `fail_kind` and `job_runs`.
- Stuck `sent` rows: never resend by hand with a new nonce while the original hash may still be pending; wait for `confirmed`, `failed/timeout` or `failed/nonce_conflict`, then review the dispenser address in Blockscout.
- Price source problem: calls stay `open` and are retried; after 12 attempts they are flagged for manual review (`settle_error`), never auto-voided. A token with no DexScreener pair quotes as a dead market and is `excluded` at submit.
- Compromised dispenser key: move remaining tokens and ETH to a new EOA, set the new `DISPENSER_PRIVATE_KEY`, rotate `CRON_SECRET` and `SESSION_SECRET` (all sessions expire).
- Bad token in the feed: `UPDATE token_rules SET blocked = true` removes it from feed, scores and ranking immediately (RLS + queries filter on it).

## 3. Callout import (Axiom, Plan A, opened 2026-11-09)

Code ships dormant: with `CALLOUT_SOURCES` empty the cron `import-callouts` (every 15 min) is a no-op and the Callouts section only links wallets (disabled pre-launch). Order matters; do not skip the gate.

1. **Langkah 0 (owner).** Create a dedicated Axiom account for FADEMAN and **never fund it**. Log in, DevTools → Network, and send to the dev session *without cookie values*: the request that loads Robinhood callouts (host, path, method, query; per wallet or global feed), a redacted sample response (callout id, caller wallet 0x, token CA, chain, time), and the refresh request (URL, method, what it sends and receives). Note whether `auth-refresh-token` changes after > 15 min.
2. **Adapter.** Done 2026-11-09 from the capture: feed `GET https://rh-api1.axiom.trade/callouts-feed`, refresh `POST https://api10.axiom.trade/refresh-access-token` body `{"v":2}` (fixtures in `tests/fixtures/axiom/`).
3. **Gate (owner).** GitHub → Settings → Secrets: `AXIOM_SPIKE_REFRESH_TOKEN` = the account's `auth-refresh-token` value. Actions → `axiom-spike` → Run workflow with refresh_url `https://api10.axiom.trade/refresh-access-token`, refresh_method `POST`, callouts_url `https://rh-api1.axiom.trade/callouts-feed`. `RESULT: PASS` = JSON callouts reached a datacenter runner with the session only. `FAIL` (challenge, 403, needs browser headers) = **Plan A stops**; keep `CALLOUT_SOURCES` empty and go to Plan B. Delete the secret afterwards (the run rotated the token). HTTP 425 on refresh (first run, 2026-11-09): log in fresh, copy the refresh token, **close every Axiom tab without logging out**, update the secret and run again right away; if it repeats, run `scripts/axiom-spike.mjs` once from the owner's own machine to tell a datacenter refusal from a request-shape refusal. Either way a repeated 425 stops Plan A.
4. **Database.** SQL Editor: run the PREFLIGHT queries at the top of `supabase/migrations/0005_callout_import.sql`, then the file, then its VERIFY queries.
5. **Env** (Vercel Production, then **Redeploy**):
   ```
   CALLOUT_SOURCES=axiom
   AXIOM_API_BASE=https://rh-api1.axiom.trade
   AXIOM_REFRESH_URL=https://api10.axiom.trade/refresh-access-token
   INTEGRATION_TOKEN_KEY=<openssl rand -hex 32; SECRET, keep a copy in the password manager>
   ```
6. **Seed the session.** Log in to the dedicated account again (fresh token), copy the `auth-refresh-token` value, then locally:
   ```bash
   pbpaste | INTEGRATION_TOKEN_KEY=<same value as Vercel> node scripts/seed-axiom-session.mjs
   ```
   Paste the printed SQL (ciphertext only) into the SQL Editor; clear the clipboard; **close every Axiom tab without logging out** (logging out revokes the token; an open tab rotates it).
7. **Verify.** Actions → `cron` → Run workflow → `import-callouts`: 200 and `job_runs` row `ok = true`. Link a test wallet that holds ≥ 10,000 $FADE in the Callouts section, post a callout on Axiom with that wallet, wait ≤ 15 min: a call with `source = 'axiom'` appears `open` (or `excluded` under $15K liquidity) in "Imported callouts" and the Fade Feed.

**Never open the dedicated account in a browser after seeding.** Owner observation 2026-11-09: an open Axiom tab refreshes (and rotates) the token every ~1.5-2.5 min (00:08:17, 00:09:53, 00:12:31 GMT), which kills the server's stored session within minutes. Copy a token and close the whole browser profile within seconds, for the spike and for the seed alike.

**Session lost** (job fails, `/api/stats.calloutsDegraded = true`): repeat step 6. No redeploy needed.
**Rollback:** `CALLOUT_SOURCES=` (empty) + Redeploy. Imported calls keep settling normally. `delete from public.integration_sessions;` removes the stored session.

## 4. Solana edition (2026-11-09)

Decided by Bimo/owner on 2026-11-09. Code: branch `solana-migration` (owner commits and merges). Rollback to Robinhood = deploy the Robinhood branch with its old env and Supabase project.

### 4.1 What the owner prepares (never in the repo)

1. **New Supabase project.** SQL Editor, in order: `0001_fademan_init.sql`, `0002_revoke_function_execute.sql`, `0003_revoke_wrong_score_public.sql`, then `0004_solana_v2.sql` (PREFLIGHT and VERIFY queries in its header), then `0005_auto_token_list.sql` (2026-11-10, automatic Call Desk token list; additive, existing rows become `managed = 'manual'`). Copy URL, anon key, service role key.
2. **Helius** account: one mainnet RPC URL (and a devnet one for payout tests). The URL embeds the key → secret.
3. **Stand-in token for staging:** any cheap SPL token you hold at least 10,000 of (e.g. a pump.fun coin). Its mint goes into `NEXT_PUBLIC_FADE_MINT` until the real $FADE CA exists. The CA box will show it, so keep the domain unannounced while it is set.
4. **Devnet dispenser keypair** (only for the payout test, §4.4); never reuse it on mainnet.

### 4.2 Staging on the production deployment (`thefademan.lol`, owner decision 2026-11-09)

Vercel → Production env, then **Redeploy** (remove the Robinhood-only names: `CHAIN_*`, `NEXT_PUBLIC_CHAIN_ID`, `CHAIN_RPC_URL`, `NEXT_PUBLIC_FADE_TOKEN`, `DISPENSER_PRIVATE_KEY`, `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID`, `AXIOM_*`, `INTEGRATION_TOKEN_KEY`):

```
NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY   (new project)
NEXT_PUBLIC_APP_URL=https://thefademan.lol
SOLANA_PROVIDER=helius
NEXT_PUBLIC_SOLANA_CLUSTER=mainnet-beta
HELIUS_RPC_URL=<mainnet Helius URL>
NEXT_PUBLIC_FADE_MINT=<stand-in token mint>
PAYOUT_MODE=dry_run
PRICE_PROVIDER=dexscreener
CALLOUT_SOURCES=helius
TEST_RULES=1
TOKEN_LIST_SOURCES=dexscreener,activity   (2026-11-10; empty = the token list stays manual)
CRON_SECRET, SESSION_SECRET   (new values; update the GitHub secret FADEMAN_CRON_SECRET)
NEWSLETTER_PROVIDER=noop
```

Scheduler: Supabase pg_cron (§4.2a) calls the crons on their schedule (settle 5 min, import 15 min, distribute 00:05/00:35, newsletter 00:30, refresh-tokens 00:10). The Vault secret `fademan_app_url` must be this domain and `fademan_cron_secret` = `CRON_SECRET`. GitHub (manual runs only): `FADEMAN_APP_URL` points at the same domain, `FADEMAN_CRON_SECRET` = `CRON_SECRET`.

### 4.2a Cron scheduler: Supabase pg_cron + pg_net (owner decision 2026-11-10)

GitHub Actions `schedule` proved unreliable (8 scheduled runs in a day instead of ~16 per hour, gaps up to 4 hours): linked-wallet buys were dropped as `stale`, settle drifted past T+24h, and "Callout import is delayed" showed. The routes are unchanged; only the caller moves into the database. Everything below runs in Dashboard → SQL Editor (no Supabase CLI against the cloud project).

1. **Vault** (Dashboard → Project Settings/Integrations → Vault → Add new secret), exact names:
   - `fademan_app_url` = the deployment origin with `https://`, no trailing slash
   - `fademan_cron_secret` = the same value as `CRON_SECRET` in Vercel
2. **Run** `supabase/ops/pg_cron_schedule.sql` (enables `pg_cron` + `pg_net`, creates `fademan_ops.call_cron(job)`, schedules six `fademan-*` jobs in UTC). Safe to run again.
3. **Verify right away:**
   - `select fademan_ops.call_cron('settle');` then, a few seconds later, `select id, status_code, timed_out, error_msg, left(content, 300) from net._http_response order by id desc limit 5;` → `200` + settle JSON. `401` = Vault secret ≠ `CRON_SECRET`; 404/timeout = wrong `fademan_app_url`.
   - `select jobname, schedule, active from cron.job where jobname like 'fademan-%';` → 6 rows, all active.
4. **Verify after ~30 min:** `select job, ok, started_at from public.job_runs order by started_at desc limit 20;` → `settle` about every 5 min and `import-callouts` about every 15 min; the "Callout import is delayed" banner is gone. After 00:40 UTC the next day: `distribute`, `refresh-tokens`, `newsletter` rows.
5. **Then** push the new `.github/workflows/cron.yml` (no `schedule`, manual *Run workflow* only). Until then both run; that is safe (every route is idempotent) but doubles the calls.
6. **Rollback:** `select cron.unschedule(jobname) from cron.job where jobname like 'fademan-%';` and run the GitHub workflow manually (or restore its `schedule` block) meanwhile. Full rollback block at the bottom of the SQL file.

Not tested on a local Supabase (no Docker on the dev machine, 2026-11-10); first execution is on the cloud project.

**Seed `token_rules`** for the Call Desk (desk calls only; imported buys do not need the allowlist): `insert into public.token_rules (mint, symbol, allowed) values ('<mint>', 'SYMB', true);` for a few liquid Solana tokens (DexScreener pair ≥ $1K liquidity under TEST_RULES).

**Or the automatic list (2026-11-10, `docs/PLAN-AUTO-TOKEN-LIST.md`; T5 = combined still needs Bimo's OK):** after `0005_auto_token_list.sql` and `TOKEN_LIST_SOURCES` + Redeploy, Actions → cron → Run workflow → `refresh-tokens`. Check:
- `select job, ok, processed, error, meta from public.job_runs where job = 'refresh-tokens' order by id desc limit 1;` → `ok = true`, `meta.allowed` ≈ 30.
- `select managed, allowed, count(*) from public.token_rules group by 1, 2;` → `auto` rows; the Call Desk dropdown lists them.
- Daily review: `select mint, symbol, liq_usd, pair_created_at from public.token_rules where managed = 'auto' and allowed order by liq_usd desc;`
- Block a token: `update public.token_rules set blocked = true, block_reason = '<why>' where mint = '<mint>';` → run `refresh-tokens` again → it does not come back. Pin a token: `set managed = 'manual'` (the cron never touches it again).
- A failed run (`ok = false`) changes nothing: yesterday's list stays.

**Verify (TEST_RULES: calls settle after 1h, 2 calls enter Today):**
1. `/api/auth/session` → `{"address":null}`; `/api/stats` → `payoutMode: "dry_run"`, `testRules: true`. The Hall of Wrong shows `TEST RULES` and `DRY RUN`.
2. Connect Phantom (or Solflare/Backpack) → Sign in: the message says "…with your Solana account" and `Cluster: mainnet-beta`.
3. Call Desk: two calls on two allowed tokens → `open`.
4. Fade your own callouts → Sign to link. Buy ≥ $5 of a liquid token from the same wallet → within ≤ 15 min (pg_cron `fademan-import-callouts`; or Actions → cron → Run workflow `import-callouts`) a call with source `onchain` shows in "Imported callouts" and the Fade Feed.
5. ~1h05 later: calls settled (right/wrong/void); with 2 settled calls the wallet appears in Hall of Wrong → Today; clicking the row lists its calls.
6. Next 00:05 UTC (or Run workflow `distribute` after midnight): `daily_results` rows with `payout_status = dry_run`.

### 4.3 Before launch (mandatory)

- [ ] **Remove `TEST_RULES`** (the `TEST RULES` label must disappear).
- [ ] Set `NEXT_PUBLIC_FADE_MINT` to the **real $FADE** mint.
- [ ] Purge staging rows (FK order): `delete from public.daily_results; delete from public.calls; delete from public.auth_nonces; delete from public.rate_limits; delete from public.job_runs; delete from public.wallets; delete from public.token_rules;` then seed the real `token_rules` (manual rows and/or Run workflow `refresh-tokens`; re-add the blocklist).
- [ ] Redeploy and re-run §4.2 checks 1-2.

### 4.4 Payout test on devnet (before any mainnet transfer)

Local or a separate deployment: `SOLANA_PROVIDER=helius`, devnet `HELIUS_RPC_URL`, `NEXT_PUBLIC_SOLANA_CLUSTER=devnet`, `PRICE_PROVIDER=mock`, `PAYOUT_MODE=devnet`, a devnet SPL mint you created as `NEXT_PUBLIC_FADE_MINT`, the devnet dispenser key funded with devnet SOL and the token. Produce a snapshot (calls settled for ≥ 1 wallet), run `distribute`, then check on Solscan (devnet): a `sent` row becomes `confirmed`; a run during congestion re-broadcasts the **same** signature; a row whose blockhash expired becomes `failed/expired` and the 00:35 run sends a new transaction. Never two successful transfers for one row.

### 4.5 Mainnet payouts

After §4.3-4.4: new mainnet dispenser keypair holding a few days of pool + SOL for fees, `SOLANA_DISPENSER_PRIVATE_KEY`, `PAYOUT_MODE=mainnet` with a reduced `DAILY_POOL` first; confirm the first transfers on Solscan; then raise the pool.

### 4.6 Known limits

- **pump.fun import is dormant**: every pump.fun frontend API host answers a Cloudflare challenge to non-browser clients (checked 2026-11-09). Only enable `CALLOUT_SOURCES=pumpfun` (with `PUMPFUN_API_BASE`) after a server-side request returns JSON without any bypass.
- **Helius budget:** each import run reads up to 25 signatures + their transactions per linked wallet every 15 min. Watch credits on the free plan as linked wallets grow.
- Buys are detected from balance changes in transactions the wallet signed; transfers/airdrops from others never count; a buy must be worth ≥ `MIN_BUY_USD` ($5) at the DexScreener price.

## 5. Robinhood Chain edition v2 (2026-11-14)

Decided by the owner on 2026-11-14. Code: branch `robinhood-v2` (created by the agent on request; the owner commits and pushes). Rollback to Solana = deploy the Solana branch with its env and its Supabase project (§4). Chain facts (RPC URLs, explorer, chain ids) are in §0.

What changed against §1-§3: no Axiom; outside calls = **buys from linked wallets read from the chain RPC** (`CALLOUT_SOURCES=rpc`); automatic Call Desk token list on chain `robinhood`; `TEST_RULES`; pg_cron scheduler; `PRICE_PROVIDER=dexscreener` is refused off the mainnet.

### 5.1 What the owner prepares (never in the repo)

1. **The Robinhood Supabase project** (the one that got 0001-0004 on 2026-11-05/06). Make sure it is not paused. `.env.local` and Vercel point at it.
2. **Look at what is left in it** (testnet phase 2026-11-06..08): `select 'wallets' t, count(*) from public.wallets union all select 'calls', count(*) from public.calls union all select 'daily_results', count(*) from public.daily_results union all select 'token_rules', count(*) from public.token_rules;`
3. **RPC URL** for mainnet 4663: the public one (§0) works for balances and for the buy import (checked 2026-11-14: `eth_getLogs` without a contract filter, up to 30,000 blocks per request). A keyed provider URL is a secret; the code never writes it into errors or logs.
4. **Stand-in ERC-20 for staging** (optional): any cheap token on Robinhood Chain you hold at least 10,000 of, as `NEXT_PUBLIC_FADE_TOKEN`, until the real $FADE CA exists. Keep the domain unannounced while it is set.

### 5.2 Cut-over, in this order

1. **Stop the Solana scheduler.** In the **Solana** Supabase project → SQL Editor: `select cron.unschedule(jobname) from cron.job where jobname like 'fademan-%';`. Otherwise two schedulers call the same deployment.
2. **Robinhood project → SQL Editor:** run `supabase/migrations/0005_robinhood_v2.sql` (PREFLIGHT in its header first, VERIFY after). It deletes nothing. Then, locally with `.env.local` pointing at this project: `node .tmp-check/verify0005.mjs` (it aborts if the database accepts a base58 address).
3. **Clear leftover test rows** if step 5.1.2 showed any (FK order): `truncate public.daily_results, public.calls, public.auth_nonces, public.rate_limits, public.job_runs, public.wallets, public.token_rules;`. Old `token_rules` rows would otherwise stay `allowed` as `manual`.
4. **Blocklist for tokenized stocks:** review `supabase/ops/block_stock_tokens.sql` (26 tokens, generated 2026-11-14), then run it.
5. **Vault + scheduler** on the Robinhood project: secrets `fademan_app_url` and `fademan_cron_secret`, then `supabase/ops/pg_cron_schedule.sql` (steps and checks in §4.2a; the file is chain-neutral).
6. **Vercel → Production env, then Redeploy.** Remove the Solana names (`SOLANA_PROVIDER`, `NEXT_PUBLIC_SOLANA_CLUSTER`, `HELIUS_RPC_URL`, `NEXT_PUBLIC_FADE_MINT`, `SOLANA_DISPENSER_PRIVATE_KEY`, `PUMPFUN_API_BASE`):

```
NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY   (Robinhood project)
NEXT_PUBLIC_APP_URL=https://<domain>
CHAIN_PROVIDER=rpc
CHAIN_ID=4663
NEXT_PUBLIC_CHAIN_ID=4663
CHAIN_RPC_URL=<mainnet RPC URL>
NEXT_PUBLIC_FADE_TOKEN=            (empty = pre-launch, desk closed; or the stand-in token for staging)
PAYOUT_MODE=dry_run
PRICE_PROVIDER=dexscreener
CALLOUT_SOURCES=rpc
TOKEN_LIST_SOURCES=dexscreener,activity
TEST_RULES=1                       (staging only)
NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID=   (leave empty, see 5.5)
CRON_SECRET, SESSION_SECRET        (NEW values: old sessions carry Solana addresses)
NEWSLETTER_PROVIDER=noop
```

Any payout mode other than `dry_run` also needs `DISPENSER_PRIVATE_KEY`; `PAYOUT_MODE=testnet` needs `CHAIN_ID=46630` and `PRICE_PROVIDER=mock`.

### 5.3 Verify (with a stand-in token and TEST_RULES)

1. `/api/auth/session` → `{"address":null}`; `/api/stats` → `payoutMode: "dry_run"`, `testRules: true`. Footer → Network: `Robinhood Chain`, `Chain ID 4663`, Explorer.
2. Connect wallet → the custom picker lists the browser wallets (MetaMask, Phantom in EVM mode, …). Wrong network → `Switch network`. Sign in: the message starts with `FADEMAN wants you to sign in with your Robinhood Chain account:` and carries `Chain ID: 4663`.
3. Automatic token list: SQL Editor `select fademan_ops.call_cron('refresh-tokens');`, then `select ok, error, meta from public.job_runs where job = 'refresh-tokens' order by id desc limit 1;` → `ok = true`. On 2026-11-14 the live candidates were 12 tokens (CASHCAT, VRAX, BUN, ORBIO, PRIORS, AI, BONER, TENDIES, STONKBROKER, STONKS, RIP, 富贵). The Call Desk dropdown lists them.
4. Call Desk: two calls on two tokens → `open`.
5. Fade your own callouts → **Sign to link** (the second message: `Count this wallet's buys on Robinhood Chain as UP calls on FADEMAN. …`). **This message has never been shown to MetaMask or Phantom before: confirm both display and sign it.** Then buy ≥ $5 of a listed token with ETH, WETH or USDG from the same wallet → within ≤ 15 min a call with source `onchain` shows under "Imported buys" and in the Fade Feed. `select meta from public.job_runs where job = 'import-callouts' order by id desc limit 1;` shows `fetched`, `imported` and the skip reasons.
6. ~1h05 later: calls settled; with 2 settled calls the wallet appears in Hall of Wrong → Today; clicking the row lists its calls (source `Desk` / `Buy`).
7. Next 00:05 UTC: `daily_results` rows with `payout_status = dry_run`.

### 5.4 Before launch (mandatory)

- [ ] **Remove `TEST_RULES`**.
- [ ] `NEXT_PUBLIC_FADE_TOKEN` = the **real $FADE** contract.
- [ ] Purge staging rows (5.2 step 3), re-run `block_stock_tokens.sql`, let `refresh-tokens` rebuild the list.
- [ ] Owner confirms the quote-token set in `src/lib/chain/quote-tokens.ts` (WETH `0x0bd7…ad73`, USDG `0x5fc5…d168`).
- [ ] Bimo confirms the "Fade your own callouts" copy and the hero sticker `ETH UP`.
- [ ] Payouts: testnet cycle first (§1.4, never completed in 2026), then mainnet with a small pool (§2.2).

### 5.5 Known limits and open points

- **WalletConnect is off.** `@wagmi/connectors` needs the separate package `@walletconnect/ethereum-provider` (optional peer, not installed, not on the approved dependency list). With an empty `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` the row is hidden, so Robinhood Wallet (mobile) cannot connect yet. Decision needed: approve the package or stay with browser wallets.
- **Buy import misses:** native ETH paid from a contract account (smart wallets); swaps paid with anything other than ETH, WETH or USDG (e.g. memecoins paired against a tokenized stock); wallets with more than 100 transactions inside the 60-minute window lose the oldest. Fee-on-transfer and rebasing tokens are not handled.
- **The stock blocklist is manual.** A new stock token that is not on it can be imported as a buy and later enter the automatic list through the `activity` source. Re-generate the SQL when new ones list.
- **Impostor tokens:** more than a dozen fake `USDG` tokens with six-figure liquidity exist on the chain. The trending source did not return them on 2026-11-14, but the `activity` source would list one after a player buys it. Block by hand when seen.
- **Smart-account sign-in** (ERC-1271) is not supported: EOA signatures only.
- Not tested on a local Supabase (no Docker on the dev machine); `0005_robinhood_v2.sql` first runs on the cloud project.

## 6. On-chain reservation before the CA (playbook, 2026-11-15)

Decided by the owner (Bimo asked for a Cognita-style list of addresses). Contracts: `contracts/` (`FadeDistributor`, factory `FademanDeployer`). Plan, decisions K0-K13, gates G1-G5: `docs/deployment/DEPLOYMENT_PLAN.md`. Playbook: `ROBINHOOD_PRE_CA_MAINNET_DEPLOYMENT.md`.

- **Before the CA (P1):** the owner creates keystores and broadcasts two transactions (T1 Safe, T2 factory) after the agent's dry runs. The agent runs Verify and writes `P1_RESERVATION_REPORT.md`, `ADDRESSES.md`, and the announcement. The distributor address is **RESERVED**: never put it in an env and never send funds to it.
- **After the CA (P2):** run `TOKEN_VALIDATION.md` (G3), then activation through the Safe (G4), then Verify P2.
- **Phase J (app):** `payout-rpc.ts` calls `FadeDistributor.payout`, adds `DISTRIBUTOR_ADDRESS`, and `DISPENSER_PRIVATE_KEY` becomes the operator key. Then fund the pool, run `dry_run` and a small pool, then the full pool (§2.2).
- The app steps in §5 (cut-over, staging) are independent of this and can run in parallel.

## 7. Elysium edition (2026-12-03)

Decided by the PM and the owner on 2026-12-03: Elysium by Kinetiq, mainnet **99901** (head dev confirmed; not the unrelated chain 1338/1339 viem calls "Elysium"). Every buy paid with native HYPE, WHYPE, USDC or KNTQ counts. Code: branch `elysium` (the owner creates it: `git switch -c elysium` before committing; the agent's branch creation was blocked). Rollback = deploy `robinhood-v2` with its env and the Robinhood Supabase project (§5).

What changed against §5: chain table in `src/lib/chain/chains.ts` (viem has no definition; ADR-25), quote tokens WHYPE/USDC/KNTQ, DexScreener slug `elysium`, copy "Robinhood Chain" → "Elysium", sticker `▲ HYPE UP` **[ASUMSI]**, per-wallet import quota (`IMPORT_RPC_MAX_TX_PER_WALLET`), look-alike blocklist `supabase/ops/block_elysium_tokens.sql`. Rules, scoring, ranking and payouts are unchanged.

### 7.0 Chain facts (read 2026-12-03)

| Item | Testnet | Mainnet |
|---|---|---|
| Chain ID | 99801 | 99901 |
| Public RPC | `https://testnet-rpc.elysium.kinetiq.xyz` | `https://rpc.elysium.kinetiq.xyz` (also `https://rpc-elysium-mainnet.t.conduit.xyz`) |
| Explorer (Blockscout) | `https://explorer-elysium-testnet.t.conduit.xyz` | `https://elysium.kinetiq.xyz/explorer` (`/address/…`, `/transaction/…` **[ASUMSI]**: behind a Vercel bot check, open one link in a browser) |
| Gas | HYPE, faucet `elysium.kinetiq.xyz/testnet-faucet` (browser only) | HYPE (bridge from HyperEVM) |
| Wallet setup | — | `https://elysium.kinetiq.xyz/docs/connecting-to-elysium` (`WALLET_HELP_URL`) |
| Blocks | — | ±0.1 s (±36,000 per hour); `eth_getLogs` caps a response at 10,000 logs (the adapter halves the range) |
| DexScreener | not indexed (use `PRICE_PROVIDER=mock`) | slug `elysium` |

### 7.1 What the owner prepares (never in the repo)

1. **A new Supabase project** for Elysium. The free plan allows two active projects: pause the Solana project or upgrade. Never run Elysium SQL on the Robinhood or Solana project.
2. **RPC URL** for 99901: the public one works for balances and the buy import (live check 2026-12-03: 12 busy wallets, 60-minute window, ≈40 s).
3. **New `CRON_SECRET` and `SESSION_SECRET`** for this deployment.

### 7.2 Cut-over, in this order

1. **Robinhood project → SQL Editor:** `select cron.unschedule(jobname) from cron.job where jobname like 'fademan-%';` (one scheduler only).
2. **Elysium project → SQL Editor:** run `supabase/migrations/0001…0005` **in order**, one file at a time (each file's PREFLIGHT/VERIFY header where present). Then, locally with `.env.local` pointing at the new project: `node .tmp-check/verify0005.mjs`.
3. **Blocklist:** review `supabase/ops/block_elysium_tokens.sql` (3 look-alikes: two fake WHYPE, one USDH), then run it. Do **not** run `block_stock_tokens.sql` (Robinhood only).
4. **Vault + scheduler** on the Elysium project: secrets `fademan_app_url` and `fademan_cron_secret`, then `supabase/ops/pg_cron_schedule.sql` (§4.2a).
5. **Vercel → Production env, then Redeploy:**

```
NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY   (NEW Elysium project)
NEXT_PUBLIC_APP_URL=https://<domain>
CHAIN_PROVIDER=rpc
CHAIN_ID=99901
NEXT_PUBLIC_CHAIN_ID=99901
CHAIN_RPC_URL=https://rpc.elysium.kinetiq.xyz      (or a keyed provider URL = secret)
NEXT_PUBLIC_FADE_TOKEN=                             (EMPTY = pre-CA: CA_PENDING, desk + link closed)
PAYOUT_MODE=dry_run
PRICE_PROVIDER=dexscreener
CALLOUT_SOURCES=rpc
TOKEN_LIST_SOURCES=dexscreener,activity             (see 7.5: trending gives 0 Elysium tokens today)
NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID=               (empty)
CRON_SECRET, SESSION_SECRET                         (NEW values)
NEWSLETTER_PROVIDER=noop
```

No `TEST_RULES` and no `DISPENSER_PRIVATE_KEY` in production pre-CA. Staging = the same plus a stand-in ERC-20 on 99901 as `NEXT_PUBLIC_FADE_TOKEN` and `TEST_RULES=1` on an unannounced domain; purge its rows before launch (§5.2 step 3 SQL).

### 7.3 Verify pre-CA (production)

1. `/api/auth/session` → `{"address":null}`; `/api/stats` → `payoutMode: "dry_run"`, `testRules: false`. Footer → Network: `Elysium`, `Chain ID 99901`, Explorer link opens.
2. Hero and footer show `Contract address to be announced at launch`. Call Desk shows the closed state; **Sign to link** answers `desk_closed`.
3. Connect wallet (MetaMask; Phantom if it offers custom EVM networks) → wrong network → `Switch network` adds/switches to Elysium 99901. Sign in: the message starts with `FADEMAN wants you to sign in with your Elysium account:` and carries `Chain ID: 99901`. **Never shown to a wallet before: confirm display and signature.**
4. `select job, ok, error, meta from public.job_runs order by id desc limit 10;` → crons run (`import-callouts` idle `desk_closed`).

### 7.4 After the CA (launch)

- [ ] Validate the CA (`docs/deployment/elysium/ACTIVATION_RUNBOOK.md` §1).
- [ ] `NEXT_PUBLIC_FADE_TOKEN=<CA>` (lowercase) → Redeploy. Link message on a real wallet (`Count this wallet's buys on Elysium as UP calls on FADEMAN. …`), then buy ≥ $5 of a listed token with HYPE/WHYPE/USDC/KNTQ → within ≤ 15 min an `onchain` call.
- [ ] Bimo confirms copy (`▲ HYPE UP`, "Fade your own callouts").
- [ ] Payouts (owner decision 2026-12-03: **dispenser, as in the brief; the reserved FadeDistributor is not activated**): `dry_run` on staging → one testnet cycle on 99801 (test ERC-20 + faucet HYPE) → manual sybil review → `PAYOUT_MODE=mainnet` + `DISPENSER_PRIVATE_KEY`, dispenser funded with one day's pool + a little HYPE → full schedule.

### 7.5 Known limits and open points

- **Token list source:** DexScreener trending metas held **0** Elysium pairs on 2026-12-03 (18 metas). With `dexscreener,activity` the list fills only from tokens players called or bought. Decision needed: curated seed SQL, an extra source (DexScreener token profiles/boosts: paid promotion, new tokens), or `activity` only.
- **Testnet skipped for contracts:** Safe v1.4.1 is absent on 99801; the reservation was rehearsed on a mainnet fork instead (`docs/deployment/elysium/FORK_REHEARSAL.md`). A testnet app payout cycle needs testnet HYPE (faucet behind a browser check) and a test ERC-20.
- **Import load:** bot wallets make ≈20k transfers per hour; the per-wallet quota (10) keeps a linked bot from starving others. A run with 12 busy wallets took ≈40 s against `maxDuration = 60`.
- **Buys paid with WHYPE** were not seen in 160 sampled transactions (routers take native HYPE); the code path equals USDC/KNTQ, both tested with real receipts.
- **KNTQ is a quote token:** it cannot be called on the Call Desk or enter the list.
- **Look-alike tokens** (WHYPE, USDH) exist; the blocklist is manual.
- **Fresh database:** 0001-0005 were never applied together to an empty project (no Docker locally). Read each VERIFY; stop on the first error and report it.
- WalletConnect **on since 2026-12-03** (`@walletconnect/ethereum-provider` 2.26.1 approved by the owner after the live site showed `Cannot find module '@walletconnect/ethereum-provider'` with a project id set). Smart-account sign-in (ERC-1271) unsupported; Phantom's support for custom chain 99901 is unknown.
