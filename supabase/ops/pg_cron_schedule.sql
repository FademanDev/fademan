-- FADEMAN · ops · cron scheduler on Supabase pg_cron + pg_net (owner decision 2026-11-10)
--
-- Why: GitHub Actions `schedule` fired 8 times in a day instead of ~16 per hour (gaps up to 4 hours), so linked-wallet
-- buys were dropped as `stale`, settle drifted past T+24h, and "Callout import is delayed" showed. pg_cron fires on the
-- minute from inside the database and pg_net calls the same /api/cron/* routes with the `x-cron-secret` header that
-- src/lib/cron-auth.ts already accepts. The routes, CRON_SECRET check, and job_runs bookkeeping are unchanged.
--
-- NOT a migration on purpose: a schedule is per-deployment config, and `supabase db reset` on a local instance must not
-- start calling a deployment. The owner runs this file in Dashboard → SQL Editor. It holds no URL and no secret.
-- Safe to run again: every statement is idempotent (cron.schedule upserts by job name).
--
-- ─── STEP 0 (manual, once, in Dashboard → Project Settings → Vault, or Integrations → Vault) ────────────────────
--   Add two secrets with exactly these names; type the values in the UI, never in a saved file:
--     fademan_app_url      the deployment origin, e.g. the production domain, with https:// and no trailing slash
--     fademan_cron_secret  the same value as CRON_SECRET in the Vercel env
--   To change a value later: edit it in the Vault UI. No re-run of this file is needed.
-- ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────

-- 1. Extensions (Supabase-recommended schemas; pg_net always exposes its functions as net.*).
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

-- 2. Private schema: not in the PostgREST exposed schemas, so nothing here is reachable through the API.
create schema if not exists fademan_ops;
revoke all on schema fademan_ops from public, anon, authenticated;

-- 3. One caller for every job. Whitelisted job names, secrets read from Vault at call time, no fallback values.
--    Returns the pg_net request id (look it up in net._http_response). The HTTP call is asynchronous.
create or replace function fademan_ops.call_cron(p_job text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url    text;
  v_secret text;
begin
  if p_job is null or p_job not in ('settle', 'distribute', 'newsletter', 'import-callouts', 'refresh-tokens') then
    raise exception 'fademan_ops.call_cron: unknown job %', coalesce(p_job, '<null>');
  end if;

  select ds.decrypted_secret into v_url from vault.decrypted_secrets ds where ds.name = 'fademan_app_url' limit 1;
  select ds.decrypted_secret into v_secret from vault.decrypted_secrets ds where ds.name = 'fademan_cron_secret' limit 1;
  if v_url is null or length(trim(v_url)) = 0 then
    raise exception 'fademan_ops.call_cron: Vault secret fademan_app_url is missing';
  end if;
  if v_secret is null or length(trim(v_secret)) = 0 then
    raise exception 'fademan_ops.call_cron: Vault secret fademan_cron_secret is missing';
  end if;

  return net.http_post(
    url := rtrim(trim(v_url), '/') || '/api/cron/' || p_job,
    body := '{}'::jsonb,
    headers := jsonb_build_object(
      'content-type', 'application/json',
      'accept', 'application/json',
      'x-cron-secret', trim(v_secret)
    ),
    -- Same ceiling as the old GitHub workflow (curl --max-time 120). Routes are idempotent; a timeout is retried by the next tick.
    timeout_milliseconds := 120000
  );
end;
$$;

revoke all on function fademan_ops.call_cron(text) from public, anon, authenticated;

-- 4. Schedules (pg_cron on Supabase runs in UTC). Same cadence as .github/workflows/cron.yml.
--    settle every 5 min: SETTLE_MAX_ATTEMPTS and the T+24h settle assume it. import every 15 min: IMPORT_INTERVAL_MIN.
select cron.schedule('fademan-settle',           '*/5 * * * *',  $$select fademan_ops.call_cron('settle')$$);
select cron.schedule('fademan-import-callouts',  '*/15 * * * *', $$select fademan_ops.call_cron('import-callouts')$$);
select cron.schedule('fademan-distribute',       '5 0 * * *',    $$select fademan_ops.call_cron('distribute')$$);
select cron.schedule('fademan-refresh-tokens',   '10 0 * * *',   $$select fademan_ops.call_cron('refresh-tokens')$$);
select cron.schedule('fademan-newsletter',       '30 0 * * *',   $$select fademan_ops.call_cron('newsletter')$$);
select cron.schedule('fademan-distribute-retry', '35 0 * * *',   $$select fademan_ops.call_cron('distribute')$$);

-- ─── VERIFY (read-only; run after the file) ──────────────────────────────────────────────────────────────────────
-- One manual call, then read the HTTP result a few seconds later (expect 200 + the settle JSON; 401 = Vault secret
-- differs from CRON_SECRET; 404/timeout = wrong fademan_app_url):
--   select fademan_ops.call_cron('settle');
--   select id, status_code, timed_out, error_msg, left(content, 300) as content, created
--     from net._http_response order by id desc limit 5;
-- Active schedules (expect 6 rows, active = true):
--   select jobid, jobname, schedule, active from cron.job where jobname like 'fademan-%' order by jobname;
-- Did pg_cron run the caller (status 'succeeded' means the request was queued, not that the route returned 200):
--   select j.jobname, d.status, d.return_message, d.start_time
--     from cron.job_run_details d join cron.job j using (jobid)
--     where j.jobname like 'fademan-%' order by d.start_time desc limit 20;
-- What the routes actually did (source of truth, same as before):
--   select job, ok, started_at, finished_at, processed, failed, error, meta
--     from public.job_runs order by started_at desc limit 20;
-- net._http_response keeps rows for about 6 hours; job_runs keeps everything.
--
-- ─── ROLLBACK (stops all FADEMAN schedules; run the GitHub workflow manually meanwhile) ───────────────────────────
--   select cron.unschedule(jobname) from cron.job where jobname like 'fademan-%';
--   drop function if exists fademan_ops.call_cron(text);
--   drop schema if exists fademan_ops;
-- The Vault secrets can stay or be deleted in the Vault UI. pg_cron/pg_net may stay enabled.
