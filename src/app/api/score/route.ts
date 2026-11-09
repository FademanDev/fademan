import { ApiError, handle, json } from "@/lib/http";
import { getServiceClient } from "@/lib/supabase/server";
import { tryNormalizeAddress } from "@/lib/auth/address";
import { longestWrongStreak, mostWrongAbout, verdictFor, wrongRate, wrongScore } from "@/lib/score";
import { periodStart, rankOf } from "@/lib/ranking";
import { amountFor } from "@/lib/distribution";
import { TOP_N, effectiveRules } from "@/lib/rules";
import { getEnv } from "@/lib/env";
import type { LeaderboardRpcRow } from "@/types/db";
import type { Period, SettledCall } from "@/types/domain";

/** GET /api/score?address=&period=today|week|all (default all [ASUMSI]) */
export const GET = handle(async (req) => {
  const url = new URL(req.url);
  const address = tryNormalizeAddress(url.searchParams.get("address")) ?? "";
  const periodParam = url.searchParams.get("period") ?? "all";
  const period: Period | null = periodParam === "today" || periodParam === "week" || periodParam === "all" ? periodParam : null;
  if (!address || period === null) throw new ApiError(400, "bad_request", "Invalid address or period.");

  const db = getServiceClient();
  const from = periodStart(period, new Date());
  let q = db.from("settled_calls").select("address, mint, symbol, direction, result, settled_at, created_at").eq("address", address);
  if (from) q = q.gte("settled_at", from.toISOString());
  const { data, error } = await q;
  if (error) throw new Error(`settled_calls select: ${error.message}`);
  const calls: SettledCall[] = (data ?? []).map((r) => ({
    address: r.address, mint: r.mint, symbol: r.symbol, direction: r.direction, result: r.result, settledAt: r.settled_at, createdAt: r.created_at,
  }));
  const wrong = calls.filter((c) => c.result === "wrong").length;
  const right = calls.length - wrong;
  const rate = wrongRate(wrong, right);
  const score = wrongScore(wrong, right);
  if (rate === null || score === null) return json({ empty: true, address, period });

  const { data: lb, error: lbErr } = await db.rpc("leaderboard", { p_period: "today", p_min_settled: effectiveRules(getEnv().testRules).minSettled.today });
  if (lbErr) throw new Error(`leaderboard rpc: ${lbErr.message}`);
  const rows = (lb ?? []) as LeaderboardRpcRow[];
  const rankToday = rankOf(rows.map((r) => ({ ...r, firstCallAt: r.first_call_at, wrongRate: Number(r.wrong_rate), longestWrongStreak: r.longest_wrong_streak })), address);
  const me = rows.find((r) => r.address === address);
  const todaySettled = me?.settled ?? 0;
  const estAirdrop = rankToday !== null && rankToday <= TOP_N && !me?.excluded_from_pool ? amountFor(rankToday) : 0;

  const verdict = verdictFor(rate);
  return json({
    address,
    period,
    score,
    wrongRate: rate,
    verdict: verdict.title,
    verdictKey: verdict.key,
    line: verdict.line,
    mascot: verdict.pose,
    mascotState: verdict.state,
    stats: {
      settled: wrong + right,
      wrong,
      right,
      longestWrongStreak: longestWrongStreak(calls),
      mostWrongAbout: mostWrongAbout(calls),
      rankToday,
      todaySettled,
      minToday: effectiveRules(getEnv().testRules).minSettled.today,
      estAirdrop,
    },
  });
});
