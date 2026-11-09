import { handle, json } from "@/lib/http";
import { getEnv } from "@/lib/env";
import { getServiceClient } from "@/lib/supabase/server";
import { mostFadedToken } from "@/lib/score";
import { nextDistributionAt, startOfUtcDay } from "@/lib/ranking";
import { DAILY_POOL, IMPORT_DEGRADED_AFTER_MIN, MOST_FADED_MIN_CALLS, effectiveRules } from "@/lib/rules";
import { deskClosed } from "@/lib/env";

/** GET /api/stats — Next distribution block, crowd accuracy, most faded token, flags. */
export const GET = handle(async () => {
  const db = getServiceClient();
  const env = getEnv();
  const now = new Date();
  const todayStart = startOfUtcDay(now).toISOString();

  const [settledToday, accuracy, todayCalls, lastConfirmed, lastDry] = await Promise.all([
    db.from("settled_calls").select("id", { count: "exact", head: true }).gte("settled_at", todayStart),
    db.rpc("crowd_accuracy", { p_window_seconds: 86_400 }),
    db.from("settled_calls").select("symbol, result").gte("settled_at", todayStart),
    db.from("daily_results").select("day, paid_at").eq("payout_status", "confirmed").order("paid_at", { ascending: false }).limit(1).maybeSingle(),
    db.from("daily_results").select("day").eq("payout_status", "dry_run").order("day", { ascending: false }).limit(1).maybeSingle(),
  ]);

  for (const [name, res] of [["settled_calls.count", settledToday], ["crowd_accuracy", accuracy], ["settled_calls.today", todayCalls], ["daily_results.confirmed", lastConfirmed], ["daily_results.dry_run", lastDry]] as const) {
    if (res.error) throw new Error(`${name}: ${res.error.message}`);
  }

  let lastPayout: { day: string; paidAt: string | null; wallets: number; dryRun: boolean } | null = null;
  if (lastConfirmed.data) {
    const { count, error } = await db.from("daily_results").select("address", { count: "exact", head: true }).eq("day", lastConfirmed.data.day).eq("payout_status", "confirmed");
    if (error) throw new Error(`daily_results.count: ${error.message}`);
    lastPayout = { day: lastConfirmed.data.day, paidAt: lastConfirmed.data.paid_at, wallets: count ?? 0, dryRun: false };
  } else if (lastDry.data) {
    const { count, error } = await db.from("daily_results").select("address", { count: "exact", head: true }).eq("day", lastDry.data.day);
    if (error) throw new Error(`daily_results.count: ${error.message}`);
    lastPayout = { day: lastDry.data.day, paidAt: null, wallets: count ?? 0, dryRun: true };
  }

  // Outside callout import health (Plan A): degraded when the import is on and the latest finished run failed,
  // or no run succeeded within IMPORT_DEGRADED_AFTER_MIN. Off / pre-launch → false.
  let calloutsDegraded = false;
  if (env.calloutSources.length > 0 && !deskClosed(env)) {
    const { data: runs, error } = await db
      .from("job_runs").select("ok, finished_at").eq("job", "import-callouts").not("finished_at", "is", null)
      .order("finished_at", { ascending: false }).limit(1);
    if (error) throw new Error(`job_runs.import: ${error.message}`);
    const last = (runs ?? [])[0] as { ok: boolean | null; finished_at: string } | undefined;
    if (last) {
      const age = now.getTime() - new Date(last.finished_at).getTime();
      calloutsDegraded = last.ok !== true || age > IMPORT_DEGRADED_AFTER_MIN * 60_000;
    }
  }

  const faded = mostFadedToken(((todayCalls.data ?? []) as { symbol: string; result: "right" | "wrong" }[]), MOST_FADED_MIN_CALLS);
  return json({
    pool: DAILY_POOL,
    settledToday: settledToday.count ?? 0,
    lastPayout,
    crowdAccuracy24h: accuracy.data === null || accuracy.data === undefined ? null : Number(accuracy.data),
    mostFadedToday: faded,
    nextDistributionAt: nextDistributionAt(now).toISOString(),
    serverTime: now.toISOString(),
    payoutMode: env.payoutMode,
    calloutsDegraded,
    /** Fast test rules active (TEST_RULES=1, dry_run only): the UI shows a "Test rules" label. */
    testRules: env.testRules,
    rules: (() => {
      const r = effectiveRules(env.testRules);
      return { callWindowHours: r.callWindowHours, minSettledToday: r.minSettled.today, minLiquidityUsd: r.minLiquidityUsd };
    })(),
  });
});
