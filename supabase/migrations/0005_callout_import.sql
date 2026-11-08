-- FADEMAN · migration 0005 · outside callout import (Axiom, Plan A)
-- Source: owner decision 2026-11-09 (docs/PLAN-CALLOUT-IMPORT.md Plan A; K1 liquidity $15K, K2 allowlist not checked
-- at import, K3 created_at = import time + source_created_at), brief "Impor callout pump.fun" adapted to Axiom.
--
-- Additive only: no data is rewritten. Safe on a non-empty database (desk calls keep source = 'desk').
-- Applied by the owner in the Supabase SQL Editor (no CLI against the cloud project).
--
-- PREFLIGHT (run first, confirm these exist):
--   select conname from pg_constraint where conrelid in ('public.calls','public.auth_nonces')::regclass[] order by 1;
--   -- expected to include: calls_source_check, calls_source_ref_unique, auth_nonces_purpose_check
--   select pg_get_function_identity_arguments(oid) from pg_proc where proname = 'insert_call';
--   -- expected: one row ending in "... p_cooldown_hours integer, p_window_hours integer"
--
-- VERIFY (run after):
--   select conname, pg_get_constraintdef(oid) from pg_constraint
--   where conname in ('calls_source_check','calls_axiom_ref','auth_nonces_purpose_check');
--   select column_name from information_schema.columns
--   where table_schema = 'public' and ((table_name = 'calls' and column_name = 'source_created_at')
--      or (table_name = 'wallets' and column_name = 'axiom_linked_at'));             -- 2 rows
--   select relname, relrowsecurity from pg_class where relname in ('integration_sessions','import_cursors'); -- both t
--   select pg_get_function_identity_arguments(oid) from pg_proc where proname = 'insert_call';  -- ends with p_source_created_at
--   select has_function_privilege('anon', 'public.insert_call(text, text, text, text, smallint, text, text, text, timestamptz, numeric, numeric, text, numeric, integer, integer, integer, timestamptz)', 'execute'); -- f
--   select has_function_privilege('anon', 'public.claim_integration_lease(text, integer)', 'execute');  -- f

-- ---------------------------------------------------------------------------
-- calls: new source 'axiom' (source_ref required), posting time on the source platform
-- ---------------------------------------------------------------------------
alter table public.calls drop constraint calls_source_check;
alter table public.calls add constraint calls_source_check check (source in ('desk', 'axiom'));
alter table public.calls add constraint calls_axiom_ref check (source <> 'axiom' or source_ref is not null);
alter table public.calls add column source_created_at timestamptz;
comment on column public.calls.source_ref is 'Callout id on the source platform (source = axiom); null for desk calls.';
comment on column public.calls.source_created_at is 'When an imported callout was posted on its platform; created_at is the import time (mc_start read then).';

-- ---------------------------------------------------------------------------
-- wallets + auth_nonces: opt-in link, signed with purpose link_axiom
-- ---------------------------------------------------------------------------
alter table public.wallets add column axiom_linked_at timestamptz;
comment on column public.wallets.axiom_linked_at is 'Axiom callouts posted at or after this time are imported; null = not linked.';

alter table public.auth_nonces drop constraint auth_nonces_purpose_check;
alter table public.auth_nonces add constraint auth_nonces_purpose_check check (purpose in ('login', 'link_axiom'));

-- ---------------------------------------------------------------------------
-- integration_sessions: sealed (AES-256-GCM, key only in env) session tokens of the dedicated Axiom account.
-- import_cursors: per-provider read position. Service role only (RLS on, no policy).
-- ---------------------------------------------------------------------------
create table public.integration_sessions (
  provider          text primary key check (provider in ('axiom')),
  ciphertext        text not null,
  iv                text not null,
  tag               text not null,
  access_ciphertext text,
  access_iv         text,
  access_tag        text,
  access_expires_at timestamptz,
  lease_until       timestamptz,
  updated_at        timestamptz not null default now()
);
alter table public.integration_sessions enable row level security;
revoke all on table public.integration_sessions from anon, authenticated;

create table public.import_cursors (
  provider     text primary key,
  last_seen_at timestamptz,
  last_ref     text,
  updated_at   timestamptz not null default now()
);
alter table public.import_cursors enable row level security;
revoke all on table public.import_cursors from anon, authenticated;

-- Atomic lease so only one run refreshes a rotating token at a time. True = this caller holds the lease.
create or replace function public.claim_integration_lease(p_provider text, p_lease_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  update public.integration_sessions
     set lease_until = now() + make_interval(secs => p_lease_seconds)
   where provider = p_provider
     and (lease_until is null or lease_until < now());
  get diagnostics v_count = row_count;
  return v_count = 1;
end;
$$;
revoke all on function public.claim_integration_lease(text, integer) from public;
revoke execute on function public.claim_integration_lease(text, integer) from anon, authenticated;
grant execute on function public.claim_integration_lease(text, integer) to service_role;

-- ---------------------------------------------------------------------------
-- insert_call: same body as 0004 plus p_source_created_at (default null, so desk calls are unchanged).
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
