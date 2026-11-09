import { requireCron } from "@/lib/cron-auth";
import { handle, json } from "@/lib/http";
import { finishJob, startJob } from "@/lib/jobs";
import { runTokenRefresh } from "@/lib/tokens/refresh";

/**
 * Daily 00:10 UTC (GitHub Actions). First line: secret. Refreshes the automatic Call Desk token list
 * (docs/PLAN-AUTO-TOKEN-LIST.md v0.4). A failed source fails the run before any write; yesterday's list stays.
 */
async function run(req: Request): Promise<Response> {
  const denied = requireCron(req);
  if (denied) return denied;

  const startedAt = Date.now();
  const jobId = await startJob("refresh-tokens");
  try {
    const summary = await runTokenRefresh(new Date());
    await finishJob(jobId, { ok: true, processed: summary.allowed, failed: 0, meta: summary as unknown as Record<string, unknown> }, startedAt);
    return json({ ok: true, ...summary });
  } catch (err) {
    await finishJob(jobId, { ok: false, processed: 0, failed: 1, error: err instanceof Error ? err.message : "error" }, startedAt);
    throw err;
  }
}

export const GET = handle(run);
export const POST = handle(run);
