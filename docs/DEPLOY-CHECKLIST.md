# FADEMAN — Deploy checklist (Phase 4 devnet, Phase 5 mainnet)

| | |
|---|---|
| Version | v0.1 · 2026-11-04 |
| Status | **Document only. Phases 4 and 5 are LOCKED** until the project owner writes "mulai Fase 4" / "mulai Fase 5". Nothing here has been executed |

The brief uses **devnet** as the test stage (not "testnet"). Phase 4 proves one full cycle (call → settle → distribute with a real SPL transfer) on devnet; Phase 5 goes to mainnet with a small pool first.

## 0. Decisions that must be closed first

| ID | Decision | Needed by |
|---|---|---|
| T1 | Ticker: `$FADE` vs `$FADEMAN` / `$WRONG` (`src/lib/brand.ts` `TOKEN_SYMBOL`) | Phase 5 (copy) |
| T2 | Mint / CA: new token or the old $REKT mint; fate of old holders (`NEXT_PUBLIC_FADE_MINT`) | Phase 4 (devnet test mint), Phase 5 (real) |
| T3 | Numbers: min hold 10,000, pool 5,000,000, shares 25/18/…/4, min liquidity $15K, void ±0.5% (`src/lib/rules.ts`) | Phase 4 |
| T4 | Market-cap/liquidity source (`PRICE_PROVIDER`), plan and rate limits; historical quote for callout import | Phase 4 |
| T5 | Allowlist policy for `token_rules` (manual / automatic / both) and the initial list | Phase 4 |
| T6 | pump.fun: unofficial endpoint (unverified: no per-wallet callouts endpoint in the capture) or official access | Phase 4 import test |
| T7 | Newsletter provider (`NEWSLETTER_PROVIDER`; only Buttondown is implemented) | Phase 5 |
| T8 | Domain; fate of `rektfabel.xyz` (`NEXT_PUBLIC_APP_URL`, sign-in message URI) | Phase 4 (preview domain), Phase 5 |
| T9 | Owner of the tragedy blocklist and the sybil review before the first payout | Phase 5 |
| CSP | Content-Security-Policy is not set (`next.config.ts`); needs nonce/hash tuning for wallet adapter and three.js | Phase 5 |
| Hosting | Vercel plan vs cron frequency (settle every 5 minutes); alternative `pg_cron` + `pg_net` | Phase 4 |

## 1. Phase 4 — devnet

### 1.1 What the owner prepares (never in the repo)

- [ ] Rotate the old leaked Helius key (if not done); create a **devnet** Helius RPC URL.
- [ ] Devnet test mint created by the owner (`spl-token create-token` with the final decimals) and a **devnet dispenser wallet** funded with test tokens + SOL for fees. Export its secret key (base58 or JSON array) only into the hosting env.
- [ ] Supabase project for devnet (separate from production). Apply `supabase/migrations/0001_fademan_init.sql` via `supabase db push` **from the owner's machine or CI**, not from a dev session.
- [ ] Vercel project (or other host) with a preview domain.
- [ ] Secrets: `CRON_SECRET`, `SESSION_SECRET` (`openssl rand -hex 32` each), `PRICE_API_KEY`, optional `NEWSLETTER_API_KEY`.

### 1.2 Environment (devnet)

```
NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
NEXT_PUBLIC_APP_URL=https://<preview-domain>
NEXT_PUBLIC_FADE_MINT=<devnet test mint>
SOLANA_PROVIDER=helius
HELIUS_RPC_URL=<devnet url with api-key>
SOLANA_DISPENSER_PRIVATE_KEY=<devnet dispenser>
PAYOUT_MODE=devnet
PRICE_PROVIDER=solana-tracker   (or the provider chosen in T4)
PRICE_API_KEY=<key>
CRON_SECRET, SESSION_SECRET
NEWSLETTER_PROVIDER=noop (or buttondown + NEWSLETTER_API_KEY)
```

`src/lib/env.ts` refuses: mock providers in production, `PAYOUT_MODE=devnet` without helius, a mainnet RPC URL with devnet mode. The server will not start until the set above is consistent.

### 1.3 Steps

1. Deploy; confirm the server starts (no `EnvError` in logs) and `/api/stats` returns `payoutMode: "devnet"`.
2. Seed `token_rules` with 2-3 devnet tokens the price provider can quote; `blocked = false`, `allowed = true`.
3. Enable crons (`vercel.json` is picked up automatically on Vercel; otherwise schedule `pg_cron` → `pg_net` POSTs with the `x-cron-secret` header). Verify `job_runs` rows appear.
4. Wallet test from the owner's machine with Phantom (devnet mode), Solflare, Backpack: sign in, log 5+ calls across wallets, wait 24 h (or temporarily lower `CALL_WINDOW_HOURS` in a devnet-only branch), confirm settle results and feed.
5. Let `distribute` run at 00:05 UTC: rows `pending → sent → confirmed` with real signatures on the devnet explorer; retry path by forcing one failure (empty dispenser).
6. Link a pump.fun profile and verify the import (or document that T6 blocks it).
7. Newsletter: subscribe with a real address; confirm double opt-in and the 00:30 UTC issue.
8. Record outcomes in `docs/PROGRESS.md`.

### 1.4 Rollback (devnet)

Devnet has no real value. Rollback = disable crons, set `PAYOUT_MODE=dry_run`, redeploy. Keep the Supabase data for diagnosis.

## 2. Phase 5 — mainnet

### 2.1 Before

- [ ] T1-T9 closed; `rules.ts` numbers final; copy reviewed (no price promises; disclaimer verbatim).
- [ ] All secrets rotated for mainnet; dispenser wallet funded with **a few days of pool only**; its key never shared.
- [ ] Production Supabase project; migration applied; `token_rules` allowlist and blocklist loaded; sybil review process agreed (T9).
- [ ] Mainnet Helius URL; `PAYOUT_MODE=mainnet`; env guard passes.
- [ ] CSP decided and tested with the wallet modal and the mascot canvas.
- [ ] Final visual check by Bimo (brief milestone 9).

### 2.2 Staged launch

1. Deploy with `PAYOUT_MODE=dry_run` on mainnet data for 1-2 days; inspect `daily_results` dry-run rows.
2. Switch to `PAYOUT_MODE=mainnet` with a **reduced `DAILY_POOL`** (owner's number) for the first payouts; confirm on-chain.
3. Raise the pool to the decided value; announce.

### 2.3 Rollback (mainnet)

- Payout problem: set `PAYOUT_MODE=dry_run` and redeploy (stops transfers within one deploy; snapshots keep being written). Investigate `daily_results.last_error` and `job_runs`.
- Price source problem: calls stay `open` and are retried; after 12 attempts they are flagged for manual review (`settle_error`), never auto-voided.
- Compromised dispenser key: move remaining tokens to a new wallet, set the new key, rotate `CRON_SECRET` and `SESSION_SECRET` (all sessions expire).
- Bad token in the feed: `UPDATE token_rules SET blocked = true` removes it from feed, scores and ranking immediately (RLS + queries filter on it).
