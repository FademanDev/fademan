import { requireCron } from "@/lib/cron-auth";
import { handle, json } from "@/lib/http";
import { getEnv } from "@/lib/env";
import { getServiceClient } from "@/lib/supabase/server";
import { finishJob, startJob } from "@/lib/jobs";
import { snapshotDayFor } from "@/lib/ranking";
import { DAILY_POOL, MIN_SETTLED, PAYOUT_MAX_ATTEMPTS, SHARES_PCT } from "@/lib/rules";
import { processPending, processSent, retryUpdate, type PayoutChain, type PayoutRow } from "@/lib/payout";
import { logger } from "@/lib/log";

/**
 * 00:05 UTC (retry 00:35). Snapshot yesterday's top 10 (idempotent in SQL), then — only when PAYOUT_MODE is
 * devnet/mainnet, which is LOCKED until Phase 4/5 — pay pending rows, confirm sent rows, retry failed rows.
 * In dry_run nothing touches a network and rows are written with payout_status = 'dry_run'.
 */
async function run(req: Request): Promise<Response> {
  const denied = requireCron(req);
  if (denied) return denied;

  const startedAt = Date.now();
  const env = getEnv();
  const db = getServiceClient();
  const day = snapshotDayFor(new Date());
  const jobId = await startJob("distribute", { day });
  let processed = 0;
  let failed = 0;
  try {
    const { data: inserted, error } = await db.rpc("snapshot_day", {
      p_day: day,
      p_min_settled: MIN_SETTLED.today,
      p_pool: DAILY_POOL,
      p_shares: [...SHARES_PCT],
      p_payout_mode: env.payoutMode,
    });
    if (error) throw new Error(`snapshot_day: ${error.message}`);
    const snapshotRows = Number(inserted ?? 0);

    const summary: Record<string, number> = { snapshot: snapshotRows };
    if (env.payoutMode !== "dry_run") {
      // LOCKED until Phase 4/5: this branch is unreachable while PAYOUT_MODE=dry_run.
      const { createSolanaPayoutChain, parseDispenserKey } = await import("@/lib/payout-chain");
      const chain: PayoutChain = createSolanaPayoutChain(env.heliusRpcUrl as string, parseDispenserKey(env.dispenserPrivateKey as string));
      const mint = env.fadeMint as string;

      const { data: rows, error: rowsErr } = await db.from("daily_results").select("*").eq("day", day).in("payout_status", ["pending", "sent", "failed"]).order("rank");
      if (rowsErr) throw new Error(`daily_results select: ${rowsErr.message}`);
      for (const row of (rows ?? []) as PayoutRow[]) {
        let update = null;
        if (row.payout_status === "failed") update = retryUpdate(row, PAYOUT_MAX_ATTEMPTS);
        if (row.payout_status === "sent") update = await processSent(row, chain);
        if (row.payout_status === "pending" || update?.payout_status === "pending") {
          update = await processPending({ ...row, payout_status: "pending" }, chain, mint);
        }
        if (!update) continue;
        const { error: upErr } = await db.from("daily_results").update(update).eq("day", row.day).eq("address", row.address);
        if (upErr) {
          failed += 1;
          logger.error("distribute.update_failed", { day, address: row.address, err: upErr.message });
        } else {
          processed += 1;
          summary[update.payout_status] = (summary[update.payout_status] ?? 0) + 1;
        }
      }
    }
    const ok = failed === 0;
    await finishJob(jobId, { ok, processed, failed, meta: { day, mode: env.payoutMode, ...summary } }, startedAt);
    return json({ ok, day, mode: env.payoutMode, ...summary });
  } catch (err) {
    await finishJob(jobId, { ok: false, processed, failed: failed + 1, error: err instanceof Error ? err.message : "error" }, startedAt);
    throw err;
  }
}

export const GET = handle(run);
export const POST = handle(run);
