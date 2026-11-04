/** job_runs bookkeeping for cron handlers (observability, PRD NF6). */
import "server-only";
import { getServiceClient } from "@/lib/supabase/server";
import { logger } from "@/lib/log";

export async function startJob(job: string, meta?: Record<string, unknown>): Promise<number> {
  const { data, error } = await getServiceClient().from("job_runs").insert({ job, meta: meta ?? null }).select("id").single();
  if (error) throw new Error(`job_runs insert: ${error.message}`);
  return data.id as number;
}

export async function finishJob(
  id: number,
  result: { ok: boolean; processed: number; failed: number; error?: string | null; meta?: Record<string, unknown> },
  startedAt: number,
): Promise<void> {
  const { error } = await getServiceClient()
    .from("job_runs")
    .update({ finished_at: new Date().toISOString(), ok: result.ok, processed: result.processed, failed: result.failed, error: result.error ?? null, ...(result.meta ? { meta: result.meta } : {}) })
    .eq("id", id);
  if (error) logger.error("job_runs.update_failed", { id, err: error.message });
  logger.info("job.finished", { id, ok: result.ok, processed: result.processed, failed: result.failed, duration_ms: Date.now() - startedAt });
}

/** True when the last `n` runs of `job` all failed (used for the pump.fun degraded flag). */
export async function lastRunsAllFailed(job: string, n: number): Promise<boolean> {
  const { data, error } = await getServiceClient().from("job_runs").select("ok").eq("job", job).not("finished_at", "is", null).order("started_at", { ascending: false }).limit(n);
  if (error) throw new Error(`job_runs select: ${error.message}`);
  if (!data || data.length < n) return false;
  return data.every((r) => r.ok === false);
}
