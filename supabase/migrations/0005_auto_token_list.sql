-- FADEMAN · migration 0005 (Solana edition) · automatic Call Desk token list (T5 = combined)
-- Source: docs/PLAN-AUTO-TOKEN-LIST.md v0.4 (owner decision 2026-11-10). Runs after 0001-0003 + 0004_solana_v2.
-- Additive only: existing rows become managed = 'manual' and are never touched by the cron refresh-tokens.
-- No new function, no policy change: token_rules stays RLS-enabled with no policy (service role only).
--
-- PREFLIGHT:
--   select column_name from information_schema.columns where table_schema = 'public' and table_name = 'token_rules' order by 1;
--   -- expected: allowed, block_reason, blocked, mint, symbol, updated_at (no managed / liq_usd / pair_created_at / checked_at)
-- VERIFY (after):
--   select column_name, data_type, column_default from information_schema.columns
--   where table_schema = 'public' and table_name = 'token_rules'
--     and column_name in ('managed', 'liq_usd', 'pair_created_at', 'checked_at');      -- 4 rows, managed default 'manual'
--   select conname, pg_get_constraintdef(oid) from pg_constraint where conname in ('token_rules_managed_check', 'token_rules_liq_usd_check');
--   select managed, count(*) from public.token_rules group by managed;                  -- only 'manual' until the first run

alter table public.token_rules
  add column managed         text not null default 'manual',
  add column liq_usd         numeric(20, 2),
  add column pair_created_at timestamptz,
  add column checked_at      timestamptz;

alter table public.token_rules add constraint token_rules_managed_check check (managed in ('manual', 'auto'));
alter table public.token_rules add constraint token_rules_liq_usd_check check (liq_usd is null or liq_usd >= 0);

comment on table public.token_rules is
  'Allowlist of callable tokens and the tragedy blocklist. manual rows: the team via SQL; auto rows: cron refresh-tokens. Blocked always wins.';
comment on column public.token_rules.managed is
  'manual = set by the team (never changed by the cron); auto = written by refresh-tokens (allowed toggled daily). Set to manual to pin a token.';
comment on column public.token_rules.liq_usd is 'Deepest-pair liquidity (USD) at the last automatic check.';
comment on column public.token_rules.pair_created_at is 'Oldest known pair creation time at the last automatic check.';
comment on column public.token_rules.checked_at is 'Last time refresh-tokens evaluated this row.';
