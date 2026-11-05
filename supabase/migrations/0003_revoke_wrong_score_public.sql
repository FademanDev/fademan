-- FADEMAN · migration 0003 · close the last EXECUTE gap on wrong_score
--
-- Verification after 0002 (2026-11-05): anon could still call `wrong_score`. Migration 0001 revoked
-- every function from PUBLIC except this one (it is a pure, immutable helper), and 0002 only revoked
-- from anon/authenticated, which leaves the Postgres default grant to PUBLIC in place. Harmless
-- (no data access) but inconsistent with the rule "no RPC from the browser".

revoke execute on function public.wrong_score(integer, integer) from public;
