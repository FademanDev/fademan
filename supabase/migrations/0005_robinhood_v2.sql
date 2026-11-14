-- FADEMAN · migration 0005 · Robinhood Chain edition v2 (2026-11-14): buy import, automatic token list
-- Source: owner decisions 2026-11-14 (back to Robinhood Chain; buys read from the chain RPC; automatic Call Desk token
-- list), docs/PLAN-CALLOUT-IMPORT.md (Plan B semantics: a buy from a linked wallet = an UP call, source 'onchain'),
-- docs/PLAN-AUTO-TOKEN-LIST.md. Brings to this database what was built on the Solana branch after 2026-11-09
-- (0004_solana_v2.sql and 0005_auto_token_list.sql there), in EVM form.
--
-- RUNS ON: the Robinhood Supabase project that already has 0001-0003 + 0004_robinhood_chain.sql applied.
-- NOT on the Solana project (base58 CHECKs, different payout columns). Works whether or not the Axiom migration
-- 0005_callout_import.sql (branch callout-import-test) was applied: on the owner's Robinhood project it WAS applied
-- (found 2026-11-14: calls_source_check allowed 'axiom'). Its leftovers (calls_axiom_ref, wallets.axiom_linked_at,
-- integration_sessions, claim_integration_lease) are inert here; optional cleanup SQL is at the end of this file.
-- Written to be safe to re-run (if exists / if not exists / create or replace).
--
-- PREFLIGHT (run first; every line must be true):
--   select pg_get_constraintdef(oid) from pg_constraint where conname = 'wallets_address_check';      -- ...'^0x[0-9a-f]{40}$'
--   select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'daily_results'
--     and column_name in ('tx_nonce', 'tx_from', 'tx_raw', 'fail_kind');                                -- 4
--   select conname from pg_constraint where conname = 'calls_source_ref_unique';                        -- 1 row (import dedup relies on it)
--   select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'wallets'
--     and column_name = 'pumpfun_linked_at';                                                            -- 0
--
-- LEFTOVER TEST DATA from the testnet phase (2026-11-06..08): this migration does not delete anything. Before launch,
-- look first, then clear what is test data (FK order). Existing token_rules rows become managed = 'manual' and stay
-- `allowed` forever unless removed (the testnet seeds 0x…0001-0005 were placeholders):
--   select 'wallets' t, count(*) from public.wallets union all select 'calls', count(*) from public.calls
--   union all select 'daily_results', count(*) from public.daily_results union all select 'token_rules', count(*) from public.token_rules;
--   -- truncate public.daily_results, public.calls, public.auth_nonces, public.rate_limits, public.job_runs, public.wallets, public.token_rules;
--
-- RLS, policies and the 0002/0003 grants on other objects are NOT touched.

-- ---------------------------------------------------------------------------
-- calls: `onchain` = a buy from a linked wallet (chain RPC); the time the buy landed
-- ---------------------------------------------------------------------------
alter table public.calls drop constraint if exists calls_source_check;
alter table public.calls add constraint calls_source_check check (source in ('desk', 'onchain'));
alter table public.calls drop constraint if exists calls_external_ref;
alter table public.calls add constraint calls_external_ref check (source = 'desk' or source_ref is not null);
alter table public.calls add column if not exists source_created_at timestamptz;
comment on column public.calls.source_ref is 'txHash:token (lowercase) for source = onchain; null for desk calls. Unique per source (calls_source_ref_unique).';
comment on column public.calls.source_created_at is 'When the buy landed on chain (block time); created_at is the import time (mc_start is read then).';

-- ---------------------------------------------------------------------------
-- wallets: link consent for the buy import
-- ---------------------------------------------------------------------------
alter table public.wallets add column if not exists onchain_linked_at timestamptz;
comment on column public.wallets.onchain_linked_at is 'Link consent for the buy import: buys at or after this time become UP calls; null = not linked. (The brief''s pumpfun_linked_at on Solana.)';

-- ---------------------------------------------------------------------------
-- auth_nonces: second signing purpose (link the wallet's buys)
-- ---------------------------------------------------------------------------
-- Nonces live 10 minutes; rows with an old purpose (link_axiom from the Axiom migration, link_pumpfun) would make the new
-- CHECK fail and roll the whole migration back, so they are removed first.
delete from public.auth_nonces where purpose not in ('login', 'link_onchain');
alter table public.auth_nonces drop constraint if exists auth_nonces_purpose_check;
alter table public.auth_nonces add constraint auth_nonces_purpose_check check (purpose in ('login', 'link_onchain'));

-- ---------------------------------------------------------------------------
-- token_rules: automatic Call Desk token list (cron refresh-tokens). Existing rows become 'manual'.
-- ---------------------------------------------------------------------------
alter table public.token_rules
  add column if not exists managed         text not null default 'manual',
  add column if not exists liq_usd         numeric(20, 2),
  add column if not exists pair_created_at timestamptz,
  add column if not exists checked_at      timestamptz;
alter table public.token_rules drop constraint if exists token_rules_managed_check;
alter table public.token_rules add constraint token_rules_managed_check check (managed in ('manual', 'auto'));
alter table public.token_rules drop constraint if exists token_rules_liq_usd_check;
alter table public.token_rules add constraint token_rules_liq_usd_check check (liq_usd is null or liq_usd >= 0);
comment on table public.token_rules is
  'Allowlist of callable tokens and the blocklist (tragedy coins, tokenized stocks). manual rows: the team via SQL; auto rows: cron refresh-tokens. Blocked always wins.';
comment on column public.token_rules.managed is
  'manual = set by the team (never changed by the cron); auto = written by refresh-tokens (allowed toggled daily). Set to manual to pin a token.';
comment on column public.token_rules.liq_usd is 'Deepest-pair liquidity (USD) at the last automatic check.';
comment on column public.token_rules.pair_created_at is 'Oldest known pair creation time at the last automatic check.';
comment on column public.token_rules.checked_at is 'Last time refresh-tokens evaluated this row.';

-- ---------------------------------------------------------------------------
-- insert_call: body of 0004_robinhood_chain (lowercase guards) plus p_source_created_at (default null, so desk calls
-- and callers that still send 16 named arguments are unchanged). The 16-argument signature is dropped so PostgREST
-- resolves exactly one function; privileges are re-applied (pattern of 0002).
-- ---------------------------------------------------------------------------
drop function if exists public.insert_call(text, text, text, text, smallint, text, text, text, timestamptz, numeric, numeric, text, numeric, integer, integer, integer);

create or replace function public.insert_call(
  p_address       text,
  p_mint          text,
  p_symbol        text,
  p_direction     text,
  p_confidence    smallint,
  p_thesis        text,
  p_source        text,
  p_source_ref    text,
  p_created_at    timestamptz,
  p_mc_start      numeric,
  p_liq_start     numeric,
  p_price_source  text,
  p_min_liquidity numeric,
  p_max_per_day   integer,
  p_cooldown_hours integer,
  p_window_hours  integer,
  p_source_created_at timestamptz default null
)
returns public.calls
language plpgsql
security definer
set search_path = public
as $$
declare
  v_day_start timestamptz := date_trunc('day', p_created_at at time zone 'UTC') at time zone 'UTC';
  v_count     integer;
  v_row       public.calls;
begin
  -- lowercase BEFORE the lock, so two spellings of one address take the same lock
  p_address := lower(p_address);
  p_mint := lower(p_mint);

  perform pg_advisory_xact_lock(hashtext(p_address));

  select count(*) into v_count
  from public.calls
  where address = p_address
    and created_at >= v_day_start
    and created_at <  v_day_start + interval '1 day';
  if v_count >= p_max_per_day then
    raise exception 'daily_limit' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from public.calls
    where address = p_address
      and mint = p_mint
      and created_at >  p_created_at - make_interval(hours => p_cooldown_hours)
      and created_at <= p_created_at
  ) then
    raise exception 'token_cooldown' using errcode = 'P0001';
  end if;

  insert into public.calls (
    address, mint, symbol, direction, confidence, thesis, source, source_ref, source_created_at,
    created_at, expires_at, mc_start, liq_start, result, price_source
  ) values (
    p_address, p_mint, p_symbol, p_direction, p_confidence, p_thesis, p_source, p_source_ref, p_source_created_at,
    p_created_at, p_created_at + make_interval(hours => p_window_hours), p_mc_start, p_liq_start,
    case when p_liq_start < p_min_liquidity then 'excluded' else 'open' end,
    p_price_source
  )
  returning * into v_row;
  return v_row;
end;
$$;
revoke all on function public.insert_call(text, text, text, text, smallint, text, text, text, timestamptz, numeric, numeric, text, numeric, integer, integer, integer, timestamptz) from public;
revoke execute on function public.insert_call(text, text, text, text, smallint, text, text, text, timestamptz, numeric, numeric, text, numeric, integer, integer, integer, timestamptz) from anon, authenticated;
grant execute on function public.insert_call(text, text, text, text, smallint, text, text, text, timestamptz, numeric, numeric, text, numeric, integer, integer, integer, timestamptz) to service_role;

-- PostgREST caches function signatures.
notify pgrst, 'reload schema';

-- VERIFY (after):
--   select pg_get_constraintdef(oid) from pg_constraint where conname in ('calls_source_check', 'calls_external_ref', 'auth_nonces_purpose_check', 'token_rules_managed_check');
--   select column_name from information_schema.columns where table_schema = 'public'
--     and (table_name, column_name) in (('calls', 'source_created_at'), ('wallets', 'onchain_linked_at'), ('token_rules', 'managed'));   -- 3 rows
--   select pronargs from pg_proc where proname = 'insert_call' and pronamespace = 'public'::regnamespace;                              -- one row: 17
--   select has_function_privilege('anon', oid, 'execute'), has_function_privilege('service_role', oid, 'execute')
--     from pg_proc where proname = 'insert_call' and pronamespace = 'public'::regnamespace;                                           -- f, t
--   Then: node .tmp-check/verify0005.mjs
--
-- OPTIONAL CLEANUP of the abandoned Axiom plan (only if 0005_callout_import.sql was applied; owner's call, not required):
--   alter table public.calls drop constraint if exists calls_axiom_ref;
--   alter table public.wallets drop column if exists axiom_linked_at;
--   drop function if exists public.claim_integration_lease(text, integer);
--   drop table if exists public.integration_sessions;   -- held sealed Axiom session tokens
