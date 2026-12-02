-- FADEMAN · ops · block look-alike tokens on Elysium (99901) for the Call Desk, the buy import and the feeds
-- (2026-12-03, Elysium edition).
--
-- Why: Kinetiq warns that look-alike WHYPE and stablecoin tokens exist on Elysium. The canonical WHYPE, USDC and KNTQ
-- are quote tokens in src/lib/chain/quote-tokens.ts, so they are never callable anyway. The tokens below are NOT the
-- canonical ones but carry the same symbols; a player who buys one would otherwise see it imported as a "buy", and the
-- `activity` source of the automatic list could then offer it on the Call Desk. `blocked` always wins: the cron
-- refresh-tokens never touches a blocked or manual row, the Call Desk never offers it, the buy import skips it, the
-- feeds hide it.
--
-- Evidence (read on chain and on DexScreener `elysium`, 2026-12-03):
--   0x5ab377328592c03b5e7adb09254adb043f91fa11  name "Wrapped HYPE", symbol WHYPE, ≈478 HYPE backing, quotes elyspump pairs
--   0x01f5d30d9a680b2f806949b3214e9fc5f29490da  name "Wrapped HYPE", symbol WHYPE, ≈0.2 HYPE backing, traded as a base token
--   0x5a9303cabf7af56344e77a0a178f9f4a0c2c7b95  name "USDH", 1e29 total supply, 93-byte code, no liquidity
-- Canonical (NOT here; Kinetiq docs elysium.kinetiq.xyz/docs/contract-addresses): WHYPE 0xba87…5e81, USDC 0xb47c…0b65.
--
-- NOT a migration: this is a list that goes stale. REVIEW IT BEFORE RUNNING; add new look-alikes by hand when seen.
-- [ASUMSI] the owner confirms the list.
--
-- Runs on the ELYSIUM Supabase project only, after 0005_robinhood_v2.sql (needs token_rules.managed). Never on the
-- Robinhood or Solana project. Safe to run again.

insert into public.token_rules (mint, symbol, allowed, blocked, block_reason, managed)
select v.mint, v.symbol, false, true, v.reason, 'manual'
from (values
  ('0x5ab377328592c03b5e7adb09254adb043f91fa11', 'WHYPE', 'look-alike quote token (not canonical WHYPE)'),
  ('0x01f5d30d9a680b2f806949b3214e9fc5f29490da', 'WHYPE', 'look-alike quote token (not canonical WHYPE)'),
  ('0x5a9303cabf7af56344e77a0a178f9f4a0c2c7b95', 'USDH', 'unverified stablecoin look-alike')
) as v(mint, symbol, reason)
on conflict (mint) do update
  set allowed = false, blocked = true, block_reason = excluded.block_reason, managed = 'manual', updated_at = now();

-- VERIFY:
--   select mint, symbol, allowed, blocked, block_reason, managed from public.token_rules where blocked order by symbol;  -- 3 rows
-- UNDO one token:
--   delete from public.token_rules where mint = '0x…' and block_reason like '%look-alike%';
