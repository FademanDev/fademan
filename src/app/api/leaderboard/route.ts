import { ApiError, handle, json } from "@/lib/http";
import { getEnv } from "@/lib/env";
import { getServiceClient } from "@/lib/supabase/server";
import { amountFor, sharePct } from "@/lib/distribution";
import { periodStart } from "@/lib/ranking";
import { effectiveRules } from "@/lib/rules";
import type { DailyResultRow, LeaderboardRpcRow } from "@/types/db";
import type { Period } from "@/types/domain";

/** GET /api/leaderboard?period=today|week|all (PRD F5) */
export const GET = handle(async (req) => {
  const p = new URL(req.url).searchParams.get("period") ?? "today";
  const period: Period | null = p === "today" || p === "week" || p === "all" ? p : null;
  if (period === null) throw new ApiError(400, "bad_period", "period must be today, week or all.");

  const db = getServiceClient();
  const env = getEnv();
  const minCalls = effectiveRules(env.testRules).minSettled[period];
  const { data, error } = await db.rpc("leaderboard", { p_period: period, p_min_settled: minCalls });
  if (error) throw new Error(`leaderboard rpc: ${error.message}`);
  const rows = (data ?? []) as LeaderboardRpcRow[];

  if (period === "today") {
    return json({
      period,
      minCalls,
      payoutMode: env.payoutMode,
      testRules: env.testRules,
      rows: rows.map((r) => ({
        rank: r.rank, address: r.address, calls: r.settled, wrongRate: Number(r.wrong_rate), wrongStreak: r.longest_wrong_streak,
        poolShare: r.excluded_from_pool ? 0 : sharePct(r.rank), estFade: r.excluded_from_pool ? 0 : amountFor(r.rank), excludedFromPool: r.excluded_from_pool,
      })),
    });
  }

  const from = periodStart(period, new Date());
  let dq = db.from("daily_results").select("address, day, amount, payout_status").in("address", rows.map((r) => r.address));
  if (from) dq = dq.gte("day", from.toISOString().slice(0, 10));
  const { data: dr, error: drErr } = await dq;
  if (drErr) throw new Error(`daily_results select: ${drErr.message}`);
  const days = new Map<string, number>();
  const earned = new Map<string, number>();
  for (const d of (dr ?? []) as Pick<DailyResultRow, "address" | "day" | "amount" | "payout_status">[]) {
    days.set(d.address, (days.get(d.address) ?? 0) + 1);
    if (d.payout_status === "confirmed") earned.set(d.address, (earned.get(d.address) ?? 0) + Number(d.amount));
  }
  return json({
    period,
    minCalls,
    payoutMode: getEnv().payoutMode,
    rows: rows.map((r) => ({
      rank: r.rank, address: r.address, calls: r.settled, wrongRate: Number(r.wrong_rate), wrongStreak: r.longest_wrong_streak,
      daysInTop10: days.get(r.address) ?? 0, fadeEarned: earned.get(r.address) ?? 0, excludedFromPool: r.excluded_from_pool,
    })),
  });
});
