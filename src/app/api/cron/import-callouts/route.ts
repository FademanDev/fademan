import { requireCron } from "@/lib/cron-auth";
import { handle, json } from "@/lib/http";
import { finishJob, startJob } from "@/lib/jobs";
import { clearPriceCache } from "@/lib/price";
import { runImport } from "@/lib/callouts/import";

/**
 * The RPC log scan plus one receipt per candidate transaction can outlast the platform default; 60 s is within every
 * Vercel plan. [ASUMSI] The pg_net timeout (120 s) only bounds the logged response, not this function.
 */
export const maxDuration = 60;

/** Every IMPORT_INTERVAL_MIN (pg_cron). First line: secret. Imports buys from linked wallets as UP calls. */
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
