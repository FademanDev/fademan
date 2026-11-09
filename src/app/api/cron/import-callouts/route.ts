import { requireCron } from "@/lib/cron-auth";
import { handle, json } from "@/lib/http";
import { finishJob, startJob } from "@/lib/jobs";
import { clearPriceCache } from "@/lib/price";
import { runImport } from "@/lib/callouts/import";

/** Every IMPORT_INTERVAL_MIN (GitHub Actions). First line: secret. Imports outside callouts as UP calls (Plan A). */
async function run(req: Request): Promise<Response> {
  const denied = requireCron(req);
  if (denied) return denied;

  const startedAt = Date.now();
  const jobId = await startJob("import-callouts");
  try {
    clearPriceCache();
    const summary = await runImport(new Date());
    const parts = Object.values(summary.sources);
    const processed = parts.reduce((n, s) => n + (s?.imported ?? 0), 0);
    const failed = parts.reduce((n, s) => n + (s?.failed ?? 0), 0);
    const ok = parts.every((s) => s?.ok !== false);
    const error = parts.map((s) => s?.error).filter(Boolean).join("; ") || null;
    await finishJob(jobId, { ok, processed, failed, error, meta: summary as unknown as Record<string, unknown> }, startedAt);
    return json({ ok, ...summary }, { status: ok ? 200 : 502 });
  } catch (err) {
    await finishJob(jobId, { ok: false, processed: 0, failed: 1, error: err instanceof Error ? err.message : "error" }, startedAt);
    throw err;
  }
}

export const GET = handle(run);
export const POST = handle(run);
