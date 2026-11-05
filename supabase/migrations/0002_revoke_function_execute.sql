-- FADEMAN · migration 0002 · revoke function EXECUTE from the public API roles
--
-- Finding (cloud test 2026-11-05): Supabase grants EXECUTE on every function in `public` to
-- anon/authenticated through default privileges. Migration 0001 only ran `revoke ... from public`,
-- which does not touch those explicit role grants, so the anon key could call `insert_call`,
-- `snapshot_day`, `claim_settle_batch`, `bump_rate_limit`, ... directly through PostgREST.
-- Only `is_mint_blocked` must stay executable by anon/authenticated: the RLS policy
-- `calls_public_read` (feed + Realtime) evaluates it.

revoke execute on function public.insert_call(text, text, text, text, smallint, text, text, text, timestamptz, numeric, numeric, text, numeric, integer, integer, integer) from anon, authenticated;
revoke execute on function public.claim_settle_batch(integer, text, integer) from anon, authenticated;
revoke execute on function public.wrong_score(integer, integer) from anon, authenticated;
revoke execute on function public.wallet_aggregates(timestamptz, timestamptz) from anon, authenticated;
revoke execute on function public.leaderboard(text, integer) from anon, authenticated;
revoke execute on function public.snapshot_day(date, integer, numeric, numeric[], text) from anon, authenticated;
revoke execute on function public.crowd_accuracy(integer) from anon, authenticated;
revoke execute on function public.bump_rate_limit(text, integer, integer) from anon, authenticated;

-- The view was created after the table-level revoke in 0001 and inherited the default SELECT grant.
-- Nothing in the browser reads it (the feed reads `calls` through its RLS policy).
revoke select on public.settled_calls from anon, authenticated;

-- Future functions/views created by the migration role must not be exposed by default either.
alter default privileges in schema public revoke execute on functions from anon, authenticated;
alter default privileges in schema public revoke select on tables from anon, authenticated;
