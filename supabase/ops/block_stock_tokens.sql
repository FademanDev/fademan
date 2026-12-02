-- FADEMAN · ops · block tokenized stocks on the Call Desk and in the buy import (owner decision 2026-11-14)
--
-- Why: most liquid tokens on Robinhood Chain are tokenized stocks (NVDA, SPY, TSLA, …). They usually move less than
-- ±0.5% in 24 hours, so calls on them settle as void, and they are not what the arena is about. The owner chose:
-- automatic token list ON, stocks kept out through the MANUAL blocklist. `blocked` always wins: the cron refresh-tokens
-- never touches a blocked or manual row, the Call Desk never offers it, the buy import skips it, the feeds hide it.
--
-- NOT a migration: this is a list that goes stale. REVIEW IT BEFORE RUNNING and re-generate when new stock tokens list
-- (node .tmp-check/probe-quotes.mjs .tmp-check/robinhood-pairs.json && node .tmp-check/gen-stock-blocklist.mjs <this file>).
-- Generated 2026-11-14 from DexScreener (chain `robinhood`): every token whose DexScreener name ends with
-- "Robinhood Token". 26 tokens. [ASUMSI] that naming rule = tokenized stock; the owner confirms the list.
-- A token that is NOT listed here and is a stock stays importable until it is added.
--
-- Runs on the Robinhood Supabase project only (Robinhood edition; NOT used on Elysium, see block_elysium_tokens.sql),
-- after 0005_robinhood_v2.sql (needs token_rules.managed). Safe to run again.

insert into public.token_rules (mint, symbol, allowed, blocked, block_reason, managed)
select v.mint, v.symbol, false, true, 'tokenized stock', 'manual'
from (values
  ('0x117cc2133c37b721f49de2a7a74833232b3b4c0c', 'SPY'), -- SPDR S&P 500 ETF Trust • Robinhood Token · liq ≈ $2,637,435
  ('0xd0601ce157db5bdc3162bbac2a2c8af5320d9eec', 'NVDA'), -- NVIDIA • Robinhood Token · liq ≈ $1,951,031
  ('0x4a0e65a3eccec6dbe60ae065f2e7bb85fae35eea', 'SPCX'), -- Space Exploration Technologies Corp. Class A Common Stock • Robinhood  · liq ≈ $788,489
  ('0xec262a75e413fafd0df80480274532c79d42da09', 'MSTR'), -- Strategy Inc. • Robinhood Token · liq ≈ $754,435
  ('0x05a3d1cd21d0c88145e82600e62e7e496e0f222b', 'AMC'), -- AMC Entertainment • Robinhood Token · liq ≈ $684,780
  ('0x322f0929c4625ed5bad873c95208d54e1c003b2d', 'TSLA'), -- Tesla • Robinhood Token · liq ≈ $558,493
  ('0x6330d8c3178a418788df01a47479c0ce7ccf450b', 'COIN'), -- Coinbase • Robinhood Token · liq ≈ $495,476
  ('0xa3284897ad7c8fed700b04f573cf64e4f6c10f2c', 'NVDA'), --  NVIDIA Robinhood Token  · liq ≈ $463,155
  ('0xc0d6457c16cc70d6790dd43521c899c87ce02f35', 'META'), -- Meta Platforms • Robinhood Token · liq ≈ $429,757
  ('0xccee82fe024c36fa15e1005ede3e9e4787e23d09', 'HIMS'), -- Hims & Hers Health • Robinhood Token · liq ≈ $427,813
  ('0xc9a981fee1f9dec688bb123ccdecc63d0debfc4e', 'GLD'), -- SPDR Gold Trust • Robinhood Token · liq ≈ $215,439
  ('0x2e0847e8910a9732eb3fb1bb4b70a580adad4fe3', 'GOOGL'), -- Alphabet Class A • Robinhood Token · liq ≈ $202,338
  ('0x9a7842eded60b0fe1e03eec342c82a397c821ed0', 'BMNR'), -- BitMine Immersion Technologies • Robinhood Token · liq ≈ $187,590
  ('0xf0c4bf4c582cb3836e98394b1d4e7b7281101be8', 'RBLX'), -- Roblox • Robinhood Token · liq ≈ $164,464
  ('0xaf3d76f1834a1d425780943c99ea8a608f8a93f9', 'AAPL'), -- Apple • Robinhood Token · liq ≈ $163,569
  ('0x894e1ec2d74ffe5aef8dc8a9e84686accb964f2a', 'PLTR'), -- Palantir Technologies • Robinhood Token · liq ≈ $79,078
  ('0xdf0992e440dd0be65bd8439b609d6d4366bf1cb5', 'CRCL'), -- Circle Internet Group • Robinhood Token · liq ≈ $60,571
  ('0x1b0e319c6a659f002271b69db8a7df2f911c153e', 'GME'), -- GameStop • Robinhood Token · liq ≈ $53,647
  ('0x980dcf6766fa79f5cf0c4aadb3ab477ff15a9619', 'IBM'), -- IBM • Robinhood Token · liq ≈ $53,414
  ('0x86923f96303d656e4aa86d9d42d1e57ad2023fdc', 'AMD'), -- AMD • Robinhood Token · liq ≈ $37,986
  ('0xe0444ef8bf4ed74f74fd73686e2ddf4c1c5591e8', 'NFLX'), -- Netflix • Robinhood Token · liq ≈ $17,848
  ('0x48e39e56acdba37b09020c0b734a613c9a2f100a', 'BB'), -- Blackberry • Robinhood Token · liq ≈ $6,173
  ('0xd5f3879160bc7c32ebb4dc785f8a4f505888de68', 'QQQ'), -- Invesco QQQ • Robinhood Token · liq ≈ $4,355
  ('0x5e81213613b6b86eab4c6c50d718d34359459786', 'TTWO'), -- Take-Two Interactive Software • Robinhood Token · liq ≈ $3,215
  ('0x1d11f0496982706c5e14a514d4e79f2e6bde4516', 'DJT'), -- Trump Media & Technology Group • Robinhood Token · liq ≈ $366
  ('0xcef9027c7d6985b85f0ba431125073529a947a68', 'BULL')  -- Webull • Robinhood Token · liq ≈ $337
) as v(mint, symbol)
on conflict (mint) do update
  set allowed = false, blocked = true, block_reason = 'tokenized stock', managed = 'manual', updated_at = now();

-- VERIFY:
--   select mint, symbol, allowed, blocked, managed from public.token_rules where block_reason = 'tokenized stock' order by symbol;  -- 26 rows
-- UNDO one token (it becomes callable again only if you also set allowed, or let the cron pick it up as 'auto'):
--   delete from public.token_rules where mint = '0x…' and block_reason = 'tokenized stock';
