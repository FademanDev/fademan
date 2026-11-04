import { requireCron } from "@/lib/cron-auth";
import { handle, json } from "@/lib/http";
import { getServiceClient } from "@/lib/supabase/server";
import { finishJob, startJob } from "@/lib/jobs";
import { getNewsletterProvider } from "@/lib/newsletter";
import { buildDailyFade } from "@/lib/daily-fade";
import { crowdAccuracy, mostFadedToken } from "@/lib/score";
import { snapshotDayFor } from "@/lib/ranking";
import { MOST_FADED_MIN_CALLS } from "@/lib/rules";
import type { DailyResultRow } from "@/types/db";

/** 00:30 UTC. Sends yesterday's Daily Fade once (job_runs meta.day guards repeats). */
async function run(req: Request): Promise<Response> {
  const denied = requireCron(req);
  if (denied) return denied;

  const startedAt = Date.now();
  const db = getServiceClient();
  const day = snapshotDayFor(new Date());
  const { data: prior } = await db.from("job_runs").select("id").eq("job", "newsletter").eq("ok", true).contains("meta", { day, sent: true }).limit(1);
  if (prior && prior.length > 0) return json({ ok: true, day, skipped: "already_sent" });

  const jobId = await startJob("newsletter", { day });
  try {
    const dayStart = `${day}T00:00:00.000Z`;
    const dayEnd = new Date(new Date(dayStart).getTime() + 86_400_000).toISOString();
    const [results, calls] = await Promise.all([
      db.from("daily_results").select("*").eq("day", day).order("rank"),
      db.from("settled_calls").select("symbol, result").gte("settled_at", dayStart).lt("settled_at", dayEnd),
    ]);
    if (results.error) throw new Error(`daily_results: ${results.error.message}`);
    if (calls.error) throw new Error(`settled_calls: ${calls.error.message}`);
    const settled = (calls.data ?? []) as { symbol: string; result: "right" | "wrong" }[];
    const right = settled.filter((c) => c.result === "right").length;
    const issue = buildDailyFade({
      day,
      top10: ((results.data ?? []) as DailyResultRow[]).map((r) => ({
        rank: r.rank, address: r.address, wrongRate: Number(r.wrong_rate), calls: r.settled, amount: Number(r.amount), dryRun: r.payout_status === "dry_run",
      })),
      mostFaded: mostFadedToken(settled, MOST_FADED_MIN_CALLS),
      crowdAccuracy: crowdAccuracy(right, settled.length - right),
    });
    const provider = getNewsletterProvider();
    const sent = provider.sendDaily ? await provider.sendDaily(issue.subject, issue.html, issue.text) : false;
    await finishJob(jobId, { ok: true, processed: sent ? 1 : 0, failed: 0, meta: { day, sent, provider: provider.name } }, startedAt);
    return json({ ok: true, day, sent, provider: provider.name, subject: issue.subject });
  } catch (err) {
    await finishJob(jobId, { ok: false, processed: 0, failed: 1, error: err instanceof Error ? err.message : "error" }, startedAt);
    throw err;
  }
}

export const GET = handle(run);
export const POST = handle(run);
