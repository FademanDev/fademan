-- FADEMAN · migration 0001 · initial schema
-- Source: docs/FADEMAN-Dev-Brief.md "Model data dan API", ARCHITECTURE.md §4.
-- All tables have RLS enabled. Only the service role (server) writes. The anon key may only
-- SELECT from `calls` on non-blocked mints (Realtime feed). No seed data for production.
-- Rule numbers (limits, shares, thresholds) are NOT stored here; the app passes them from src/lib/rules.ts.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- wallets
-- ---------------------------------------------------------------------------
create table public.wallets (
  address            text primary key check (address ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  pumpfun_linked_at  timestamptz,
  excluded_from_pool boolean not null default false,   -- manual sybil review (no automatic detection)
  exclusion_reason   text,
  created_at         timestamptz not null default now(),
  last_login_at      timestamptz
);
comment on table public.wallets is 'One row per wallet, created at first sign-in.';
comment on column public.wallets.excluded_from_pool is 'Set manually after sybil review; wallet is filtered out before the top 10 is taken.';

-- ---------------------------------------------------------------------------
-- auth_nonces
-- ---------------------------------------------------------------------------
create table public.auth_nonces (
  nonce      text primary key check (nonce ~ '^[0-9a-f]{32}$'),
  address    text not null check (address ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  purpose    text not null check (purpose in ('login', 'link_pumpfun')),
  issued_at  timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at    timestamptz
);
create index auth_nonces_address_idx on public.auth_nonces (address, purpose, issued_at desc);
create index auth_nonces_expires_idx on public.auth_nonces (expires_at);

-- ---------------------------------------------------------------------------
-- token_rules
-- ---------------------------------------------------------------------------
create table public.token_rules (
  mint         text primary key check (mint ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  symbol       text not null check (char_length(symbol) between 1 and 16),
  allowed      boolean not null default false,
  blocked      boolean not null default false,
  block_reason text,
  updated_at   timestamptz not null default now()
);
comment on table public.token_rules is 'Allowlist of callable tokens and the tragedy blocklist. Managed by the team via SQL.';

-- ---------------------------------------------------------------------------
-- calls (single source of truth)
-- ---------------------------------------------------------------------------
create table public.calls (
  id              uuid primary key default gen_random_uuid(),
  address         text not null references public.wallets (address),
  mint            text not null,
  symbol          text not null,
  direction       text not null check (direction in ('up', 'down')),
  confidence      smallint check (confidence between 50 and 100),
  thesis          text check (char_length(thesis) <= 80),
  source          text not null check (source in ('desk', 'pumpfun')),
  source_ref      text,
  created_at      timestamptz not null default now(),
  expires_at      timestamptz not null,
  mc_start        numeric(20, 2) not null check (mc_start >= 0),
  liq_start       numeric(20, 2) not null check (liq_start >= 0),
  mc_end          numeric(20, 2),
  change_pct      numeric(10, 6),
  result          text not null default 'open'
                  check (result in ('open', 'right', 'wrong', 'void', 'excluded', 'disqualified')),
  settled_at      timestamptz,
  price_source    text,
  settle_attempts smallint not null default 0,
  settle_error    text,
  settle_claim    text,            -- lease token of the settle run currently processing this row
  settle_claimed_at timestamptz,
  constraint calls_source_ref_unique unique (source, source_ref),
  constraint calls_settled_consistent check (
    (result = 'open' and settled_at is null) or
    (result = 'excluded') or
    (result in ('right', 'wrong', 'void', 'disqualified') and settled_at is not null)
  ),
  constraint calls_pumpfun_ref check (source <> 'pumpfun' or source_ref is not null)
);
create index calls_result_expires_idx on public.calls (result, expires_at);
create index calls_address_created_idx on public.calls (address, created_at desc);
create index calls_address_mint_created_idx on public.calls (address, mint, created_at desc);
create index calls_settled_idx on public.calls (settled_at desc) where result in ('right', 'wrong');
comment on column public.calls.change_pct is 'Fraction: 0.0123 = +1.23%.';

-- ---------------------------------------------------------------------------
-- daily_results (payout snapshot, top 10 per UTC day)
-- ---------------------------------------------------------------------------
create table public.daily_results (
  day           date not null,
  address       text not null references public.wallets (address),
  settled       integer not null check (settled >= 0),
  wrong         integer not null check (wrong >= 0),
  "right"       integer not null check ("right" >= 0),
  wrong_rate    numeric(6, 5) not null check (wrong_rate between 0 and 1),
  rank          smallint not null check (rank between 1 and 10),
  share_pct     numeric(5, 2) not null check (share_pct between 0 and 100),
  amount        numeric(20, 6) not null check (amount >= 0),
  payout_status text not null default 'pending'
                check (payout_status in ('pending', 'sent', 'confirmed', 'failed', 'dry_run')),
  tx_hash       text,
  sent_at       timestamptz,
  paid_at       timestamptz,
  attempts      smallint not null default 0,
  last_error    text,
  primary key (day, address),
  constraint daily_results_day_rank_unique unique (day, rank),
  -- confirmed/sent always carry a tx hash; failed never carries paid_at; dry_run never carries a hash
  constraint daily_results_status_consistent check (
    (payout_status in ('sent', 'confirmed') and tx_hash is not null) or
    (payout_status = 'failed' and paid_at is null) or
    (payout_status = 'pending' and tx_hash is null and paid_at is null) or
    (payout_status = 'dry_run' and tx_hash is null and paid_at is null)
  ),
  constraint daily_results_confirmed_paid check (payout_status <> 'confirmed' or paid_at is not null)
);
create index daily_results_address_idx on public.daily_results (address, day desc);

-- ---------------------------------------------------------------------------
-- rate_limits, job_runs  [ASUMSI] ARCHITECTURE §4.6
-- ---------------------------------------------------------------------------
create table public.rate_limits (
  key          text primary key,
  window_start timestamptz not null,
  count        integer not null default 0
);

create table public.job_runs (
  id          bigserial primary key,
  job         text not null,
  started_at  timestamptz not null default now(),
  finished_at timestamptz,
  ok          boolean,
  processed   integer not null default 0,
  failed      integer not null default 0,
  error       text,
  meta        jsonb
);
create index job_runs_job_idx on public.job_runs (job, started_at desc);

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.wallets       enable row level security;
alter table public.auth_nonces   enable row level security;
alter table public.token_rules   enable row level security;
alter table public.calls         enable row level security;
alter table public.daily_results enable row level security;
alter table public.rate_limits   enable row level security;
alter table public.job_runs      enable row level security;

-- Supabase grants anon/authenticated table privileges by default; RLS with no policy denies everything.
-- Belt and braces: revoke writes from the public roles explicitly.
revoke insert, update, delete, truncate, references, trigger on all tables in schema public from anon, authenticated;
revoke select on public.wallets, public.auth_nonces, public.token_rules, public.daily_results, public.rate_limits, public.job_runs from anon, authenticated;

-- Blocked-mint check usable inside the anon policy without exposing token_rules.
create or replace function public.is_mint_blocked(p_mint text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select t.blocked from public.token_rules t where t.mint = p_mint), false);
$$;
revoke all on function public.is_mint_blocked(text) from public;
grant execute on function public.is_mint_blocked(text) to anon, authenticated, service_role;

-- Feed: anyone may read calls, except calls on blocked mints (never leaves the database).
create policy calls_public_read on public.calls
  for select
  to anon, authenticated
  using (not public.is_mint_blocked(mint));

-- Realtime: postgres_changes on calls honours the policy above.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'calls'
  ) then
    alter publication supabase_realtime add table public.calls;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Functions (service role only). Numbers come in as parameters from src/lib/rules.ts.
-- ---------------------------------------------------------------------------

-- Atomic call insert: re-checks the daily cap and the per-token cooldown under an advisory lock
-- so two concurrent requests for the same wallet cannot both pass (ADR-9).
-- Raises P0001 with message 'daily_limit' or 'token_cooldown'.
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
revoke all on function public.insert_call(text, text, text, text, smallint, text, text, text, timestamptz, numeric, numeric, text, numeric, integer, integer, integer) from public;

-- Settle batch lease: PostgREST cannot hold FOR UPDATE across the price fetch, so a run claims rows
-- with a token for a short lease. Updates later must match the token (see settle cron).
create or replace function public.claim_settle_batch(p_limit integer, p_claim text, p_lease_seconds integer)
returns setof public.calls
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
  with picked as (
    select id from public.calls
    where result = 'open'
      and expires_at <= now()
      and (settle_claimed_at is null or settle_claimed_at < now() - make_interval(secs => p_lease_seconds))
    order by expires_at
    limit p_limit
    for update skip locked
  )
  update public.calls c
  set settle_claim = p_claim, settle_claimed_at = now()
  from picked
  where c.id = picked.id
  returning c.*;
end;
$$;
revoke all on function public.claim_settle_batch(integer, text, integer) from public;

-- Settled calls on non-blocked mints: the only rows that count anywhere.
create or replace view public.settled_calls
with (security_invoker = true)
as
select c.*
from public.calls c
where c.result in ('right', 'wrong')
  and not public.is_mint_blocked(c.mint);

-- Same formula as src/lib/score.ts wrongScore().
create or replace function public.wrong_score(p_wrong integer, p_right integer)
returns integer
language sql
immutable
as $$
  select case when p_wrong + p_right = 0 then null
         else least(100, round((p_wrong::numeric / (p_wrong + p_right)) * 90 + least(p_wrong + p_right, 50) / 5.0))::integer end;
$$;

-- Per-wallet aggregates for calls settled in [p_from, p_to). NULL bounds = unbounded.
-- Mirrors src/lib/score.ts (longestWrongStreak) and ranking.ts (first_call_at = first call ever).
create or replace function public.wallet_aggregates(p_from timestamptz, p_to timestamptz)
returns table (
  address text, wrong integer, "right" integer, settled integer, wrong_rate numeric,
  first_call_at timestamptz, longest_wrong_streak integer
)
language sql
stable
security definer
set search_path = public
as $$
  with s as (
    select * from public.settled_calls
    where (p_from is null or settled_at >= p_from) and (p_to is null or settled_at < p_to)
  ),
  ordered as (
    select address, result, settled_at,
           row_number() over (partition by address order by settled_at, id) as rn,
           row_number() over (partition by address, result order by settled_at, id) as rn_res
    from s
  ),
  streaks as (
    select address, count(*) as len
    from ordered
    where result = 'wrong'
    group by address, (rn - rn_res)
  ),
  agg as (
    select address,
           count(*) filter (where result = 'wrong')::integer as wrong,
           count(*) filter (where result = 'right')::integer as "right"
    from s group by address
  )
  select a.address, a.wrong, a."right", (a.wrong + a."right")::integer as settled,
         round(a.wrong::numeric / (a.wrong + a."right"), 5) as wrong_rate,
         (select min(created_at) from public.calls c where c.address = a.address) as first_call_at,
         coalesce((select max(len) from streaks st where st.address = a.address), 0)::integer as longest_wrong_streak
  from agg a;
$$;
revoke all on function public.wallet_aggregates(timestamptz, timestamptz) from public;

-- Hall of Wrong ranking for a period. p_period: today | week | all. p_min_settled from rules.ts.
-- Order: wrong_rate desc, settled desc, first_call_at asc (same as src/lib/ranking.ts).
create or replace function public.leaderboard(p_period text, p_min_settled integer)
returns table (
  rank integer, address text, wrong integer, "right" integer, settled integer, wrong_rate numeric,
  first_call_at timestamptz, longest_wrong_streak integer, excluded_from_pool boolean
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_from timestamptz;
begin
  v_from := case p_period
    when 'today' then date_trunc('day', now() at time zone 'UTC') at time zone 'UTC'
    when 'week'  then date_trunc('week', now() at time zone 'UTC') at time zone 'UTC'
    when 'all'   then null
    else null end;
  if p_period not in ('today', 'week', 'all') then
    raise exception 'bad_period' using errcode = 'P0001';
  end if;
  return query
  select (row_number() over (order by a.wrong_rate desc, a.settled desc, a.first_call_at asc))::integer as rank,
         a.address, a.wrong, a."right", a.settled, a.wrong_rate, a.first_call_at, a.longest_wrong_streak,
         coalesce(w.excluded_from_pool, false)
  from public.wallet_aggregates(v_from, null) a
  left join public.wallets w on w.address = a.address
  where a.settled >= p_min_settled
  order by a.wrong_rate desc, a.settled desc, a.first_call_at asc;
end;
$$;
revoke all on function public.leaderboard(text, integer) from public;

-- Snapshot the top 10 of a UTC day into daily_results. Idempotent: existing (day, address) rows are
-- left untouched. Wallets with excluded_from_pool are filtered BEFORE the top 10 is taken
-- (owner decision 2026-11-04). Shares and pool come from rules.ts. Returns rows inserted.
create or replace function public.snapshot_day(
  p_day date, p_min_settled integer, p_pool numeric, p_shares numeric[], p_payout_mode text
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_from timestamptz := (p_day::timestamp) at time zone 'UTC';
  v_to   timestamptz := ((p_day + 1)::timestamp) at time zone 'UTC';
  v_status text := case when p_payout_mode = 'dry_run' then 'dry_run' else 'pending' end;
  v_inserted integer;
begin
  if array_length(p_shares, 1) <> 10 then
    raise exception 'shares_length' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.daily_results where day = p_day) then
    return 0;
  end if;
  with ranked as (
    select a.*, row_number() over (order by a.wrong_rate desc, a.settled desc, a.first_call_at asc) as rk
    from public.wallet_aggregates(v_from, v_to) a
    join public.wallets w on w.address = a.address
    where a.settled >= p_min_settled and w.excluded_from_pool = false
  ),
  ins as (
    insert into public.daily_results (day, address, settled, wrong, "right", wrong_rate, rank, share_pct, amount, payout_status)
    select p_day, r.address, r.settled, r.wrong, r."right", r.wrong_rate, r.rk,
           p_shares[r.rk], round(p_pool * p_shares[r.rk] / 100, 6), v_status
    from ranked r
    where r.rk <= 10
    on conflict (day, address) do nothing
    returning 1
  )
  select count(*) into v_inserted from ins;
  return v_inserted;
end;
$$;
revoke all on function public.snapshot_day(date, integer, numeric, numeric[], text) from public;

-- Crowd accuracy over the trailing window (seconds). NULL when nothing settled.
create or replace function public.crowd_accuracy(p_window_seconds integer)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select case when count(*) = 0 then null
         else round(count(*) filter (where result = 'right')::numeric / count(*), 5) end
  from public.settled_calls
  where settled_at > now() - make_interval(secs => p_window_seconds);
$$;
revoke all on function public.crowd_accuracy(integer) from public;

-- Fixed-window rate limit: returns true when the call is allowed. Atomic upsert.
create or replace function public.bump_rate_limit(p_key text, p_limit integer, p_window_ms integer)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  insert into public.rate_limits as r (key, window_start, count)
  values (p_key, now(), 1)
  on conflict (key) do update
    set count = case when r.window_start < now() - make_interval(secs => p_window_ms / 1000.0) then 1 else r.count + 1 end,
        window_start = case when r.window_start < now() - make_interval(secs => p_window_ms / 1000.0) then now() else r.window_start end
  returning count into v_count;
  return v_count <= p_limit;
end;
$$;
revoke all on function public.bump_rate_limit(text, integer, integer) from public;

-- ---------------------------------------------------------------------------
-- Dev seed (commented out on purpose; token list is TODO(decision): T5)
-- ---------------------------------------------------------------------------
-- insert into public.token_rules (mint, symbol, allowed) values
--   ('So11111111111111111111111111111111111111112', 'SOL', true);
