-- FADEMAN · migration 0004 · Robinhood Chain (EVM): 0x addresses, pump.fun removed, nonce-bound payouts
-- Source: approved plan 2026-11-06 (ADR-14 chain switch, ADR-15 nonce-bound payouts), ARCHITECTURE §4.1-4.5, §4.10, §6.6.
--
-- PRECONDITION: every table is EMPTY (true on the owner's cloud project, verified 2026-11-05). Base58 rows cannot
-- satisfy the new CHECKs. If a table is not empty: truncate in FK order
--   (daily_results, calls, auth_nonces, rate_limits, job_runs, wallets, token_rules)
-- or rename the tables to *_solana_archive and run 0001-0004 fresh. Never "convert" addresses.
--
-- PREFLIGHT (run first, confirm these constraint names exist):
--   select conrelid::regclass, conname from pg_constraint
--   where conrelid in ('public.wallets','public.auth_nonces','public.token_rules','public.calls','public.daily_results')::regclass[]
--   order by 1, 2;
-- Expected: wallets_address_check, auth_nonces_address_check, auth_nonces_purpose_check, token_rules_mint_check,
--           calls_source_check, calls_pumpfun_ref, calls_source_ref_unique, daily_results_status_consistent.
--
-- RLS, policies and the 0002/0003 grants are NOT touched. `create or replace function` keeps existing privileges.

-- ---------------------------------------------------------------------------
-- wallets: 0x lowercase addresses; pump.fun link column gone
-- ---------------------------------------------------------------------------
alter table public.wallets drop constraint wallets_address_check;
alter table public.wallets add constraint wallets_address_check check (address ~ '^0x[0-9a-f]{40}$');
alter table public.wallets drop column pumpfun_linked_at;
comment on column public.wallets.address is 'EVM address, lowercase 0x + 40 hex (EIP-55 only for display).';

-- ---------------------------------------------------------------------------
-- auth_nonces: 0x addresses; only the login purpose remains
-- ---------------------------------------------------------------------------
alter table public.auth_nonces drop constraint auth_nonces_address_check;
alter table public.auth_nonces add constraint auth_nonces_address_check check (address ~ '^0x[0-9a-f]{40}$');
alter table public.auth_nonces drop constraint auth_nonces_purpose_check;
alter table public.auth_nonces add constraint auth_nonces_purpose_check check (purpose in ('login'));

-- ---------------------------------------------------------------------------
-- token_rules: the column keeps its name `mint`; it now holds the ERC-20 contract address
-- ---------------------------------------------------------------------------
alter table public.token_rules drop constraint token_rules_mint_check;
alter table public.token_rules add constraint token_rules_mint_check check (mint ~ '^0x[0-9a-f]{40}$');
comment on column public.token_rules.mint is 'ERC-20 token address, lowercase 0x + 40 hex (column name kept from the Solana era; TODO(decision): rename to token).';

-- ---------------------------------------------------------------------------
-- calls: desk only; mint format enforced
-- ---------------------------------------------------------------------------
alter table public.calls drop constraint calls_source_check;
alter table public.calls add constraint calls_source_check check (source in ('desk'));
alter table public.calls drop constraint calls_pumpfun_ref;
alter table public.calls add constraint calls_mint_format check (mint ~ '^0x[0-9a-f]{40}$');
-- source_ref + calls_source_ref_unique are kept (always null now): dropping them would force a new insert_call
-- signature and a re-run of the 0002 revokes. TODO(decision): clean-up migration later.
comment on column public.calls.source_ref is 'Unused since 2026-11-06 (pump.fun import removed); always null.';

-- ---------------------------------------------------------------------------
-- daily_results: nonce-bound payout state (ADR-15)
-- ---------------------------------------------------------------------------
alter table public.daily_results
  add column tx_nonce  bigint check (tx_nonce >= 0),
  add column tx_from   text   check (tx_from ~ '^0x[0-9a-f]{40}$'),
  add column tx_raw    text,
  add column fail_kind text   check (fail_kind in ('send', 'timeout', 'reverted', 'nonce_conflict'));
alter table public.daily_results add constraint daily_results_tx_hash_format check (tx_hash is null or tx_hash ~ '^0x[0-9a-f]{64}$');
alter table public.daily_results drop constraint daily_results_status_consistent;
alter table public.daily_results add constraint daily_results_status_consistent check (
  (payout_status in ('sent', 'confirmed') and tx_hash is not null and tx_raw is not null and tx_nonce is not null and tx_from is not null) or
  (payout_status = 'failed' and paid_at is null and fail_kind is not null) or
  -- pending may already carry a reserved tx_nonce/tx_from (run died between reservation and signing)
  (payout_status = 'pending' and tx_hash is null and tx_raw is null and paid_at is null and fail_kind is null) or
  (payout_status = 'dry_run' and tx_hash is null and tx_nonce is null and paid_at is null)
);
comment on column public.daily_results.tx_nonce is 'Dispenser nonce bound to this row. Changes only after a reverted receipt (retry takes a new nonce).';
comment on column public.daily_results.tx_raw is 'Signed raw transaction (public data). Re-broadcast verbatim after a timeout so hash and nonce never change.';
comment on column public.daily_results.fail_kind is 'send = signing failed (retryable, nonce kept) · reverted = mined but reverted (retryable, new nonce) · timeout / nonce_conflict = terminal, manual review.';

-- ---------------------------------------------------------------------------
-- insert_call: lowercase guards (belt and braces; the server already normalises). Same signature → grants kept.
-- ---------------------------------------------------------------------------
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
  p_window_hours  integer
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
    address, mint, symbol, direction, confidence, thesis, source, source_ref,
    created_at, expires_at, mc_start, liq_start, result, price_source
  ) values (
    p_address, p_mint, p_symbol, p_direction, p_confidence, p_thesis, p_source, p_source_ref,
    p_created_at, p_created_at + make_interval(hours => p_window_hours), p_mc_start, p_liq_start,
    case when p_liq_start < p_min_liquidity then 'excluded' else 'open' end,
    p_price_source
  )
  returning * into v_row;
  return v_row;
end;
$$;
