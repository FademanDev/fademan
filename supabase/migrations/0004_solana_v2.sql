-- FADEMAN · migration 0004 (Solana edition) · outside calls + blockhash-bound payouts
-- Source: owner decisions 2026-11-09 (back to Solana; docs/FADEMAN-Dev-Brief.md is the original brief again).
-- Runs on a NEW Supabase project after 0001-0003 (0001 is already the Solana schema: base58 CHECKs, purpose
-- login|link_pumpfun, source desk|pumpfun, wallets.pumpfun_linked_at). The Robinhood Chain migrations
-- (0004_robinhood_chain, 0005_callout_import) live on the Robinhood branch only.
--
-- PREFLIGHT:
--   select conname from pg_constraint where conrelid in ('public.calls','public.daily_results')::regclass[] order by 1;
--   -- expected to include: calls_source_check, calls_pumpfun_ref, calls_source_ref_unique, daily_results_status_consistent
-- VERIFY (after):
--   select conname, pg_get_constraintdef(oid) from pg_constraint
--   where conname in ('calls_source_check','calls_external_ref','daily_results_fail_kind','daily_results_status_consistent');
--   select column_name from information_schema.columns where table_schema = 'public'
--     and table_name in ('calls','daily_results') and column_name in ('source_created_at','tx_raw','last_valid_block_height','fail_kind'); -- 4 rows
--   select pg_get_function_identity_arguments(oid) from pg_proc where proname = 'insert_call';  -- ends with p_source_created_at
--   select has_function_privilege('anon', 'public.insert_call(text, text, text, text, smallint, text, text, text, timestamptz, numeric, numeric, text, numeric, integer, integer, integer, timestamptz)', 'execute'); -- f

-- ---------------------------------------------------------------------------
-- calls: `onchain` = buys from a linked wallet (Helius); pump.fun stays; posting time on the source
-- ---------------------------------------------------------------------------
alter table public.calls drop constraint calls_source_check;
alter table public.calls add constraint calls_source_check check (source in ('desk', 'pumpfun', 'onchain'));
alter table public.calls drop constraint calls_pumpfun_ref;
alter table public.calls add constraint calls_external_ref check (source = 'desk' or source_ref is not null);
alter table public.calls add column source_created_at timestamptz;
comment on column public.calls.source_ref is 'pump.fun callout id (source = pumpfun) or signature:mint (source = onchain); null for desk calls.';
comment on column public.calls.source_created_at is 'When the callout was posted / the buy landed; created_at is the import time (mc_start read then).';
comment on column public.wallets.pumpfun_linked_at is 'Link consent for outside calls: pump.fun callouts and buys at or after this time are imported; null = not linked.';

-- ---------------------------------------------------------------------------
-- daily_results: blockhash-bound payout (sign → persist sent → broadcast; identical raw re-broadcast until expiry)
-- ---------------------------------------------------------------------------
alter table public.daily_results
  add column tx_raw                  text,
  add column last_valid_block_height bigint check (last_valid_block_height >= 0),
  add column fail_kind               text;
alter table public.daily_results add constraint daily_results_fail_kind check (fail_kind is null or fail_kind in ('send', 'reverted', 'expired'));
alter table public.daily_results add constraint daily_results_tx_hash_format check (tx_hash is null or tx_hash ~ '^[1-9A-HJ-NP-Za-km-z]{64,90}$');
alter table public.daily_results drop constraint daily_results_status_consistent;
alter table public.daily_results add constraint daily_results_status_consistent check (
  (payout_status = 'sent' and tx_hash is not null and tx_raw is not null and last_valid_block_height is not null and paid_at is null) or
  (payout_status = 'confirmed' and tx_hash is not null and paid_at is not null) or
  (payout_status = 'failed' and paid_at is null and fail_kind is not null) or
  (payout_status = 'pending' and tx_hash is null and tx_raw is null and paid_at is null) or
  (payout_status = 'dry_run' and tx_hash is null and paid_at is null)
);

-- ---------------------------------------------------------------------------
-- insert_call: same body as 0001 plus p_source_created_at (default null, so desk calls are unchanged).
-- The old signature is dropped so PostgREST resolves one function; privileges are re-applied (pattern of 0002).
-- ---------------------------------------------------------------------------
drop function public.insert_call(text, text, text, text, smallint, text, text, text, timestamptz, numeric, numeric, text, numeric, integer, integer, integer);

create function public.insert_call(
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
