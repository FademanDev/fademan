import type { Address, Hex } from "viem";
import { requireCron } from "@/lib/cron-auth";
import { handle, json } from "@/lib/http";
import { getEnv } from "@/lib/env";
import { getServiceClient } from "@/lib/supabase/server";
import { finishJob, startJob } from "@/lib/jobs";
import { snapshotDayFor } from "@/lib/ranking";
import { DAILY_POOL, PAYOUT_MAX_ATTEMPTS, SHARES_PCT, effectiveRules } from "@/lib/rules";
import { PayoutRaceError, processPending, processSent, retryUpdate, type PayoutChain, type PayoutRow, type PayoutUpdate } from "@/lib/payout";
import { logger } from "@/lib/log";
import type { DailyResultRow } from "@/types/db";
import type { PayoutStatus } from "@/types/domain";

function toPayoutRow(r: DailyResultRow): PayoutRow {
  return {
    day: r.day, address: r.address, amount: Number(r.amount), payout_status: r.payout_status,
    tx_hash: (r.tx_hash as Hex | null) ?? null, tx_nonce: r.tx_nonce === null ? null : Number(r.tx_nonce),
    tx_from: (r.tx_from as Address | null) ?? null, tx_raw: (r.tx_raw as Hex | null) ?? null,
    sent_at: r.sent_at, attempts: r.attempts, fail_kind: r.fail_kind,
  };
}

/**
 * 00:05 UTC (retry 00:35). Snapshot yesterday's top 10 (idempotent in SQL), then — only when PAYOUT_MODE is
 * testnet/mainnet — process pending/sent/failed rows through the nonce-bound state machine
 * (src/lib/payout.ts). In dry_run nothing touches a network and rows are written with payout_status = 'dry_run'.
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
      p_min_settled: effectiveRules(env.testRules).minSettled.today,
      p_pool: DAILY_POOL,
      p_shares: [...SHARES_PCT],
      p_payout_mode: env.payoutMode,
    });
    if (error) throw new Error(`snapshot_day: ${error.message}`);
    const snapshotRows = Number(inserted ?? 0);

    const summary: Record<string, number> = { snapshot: snapshotRows };
    const bump = (k: string) => { summary[k] = (summary[k] ?? 0) + 1; };

    if (env.payoutMode !== "dry_run") {
      // Unreachable while PAYOUT_MODE=dry_run (env.ts also requires CHAIN_PROVIDER=rpc here).
      const { createEvmPayoutChain, parseDispenserKey } = await import("@/lib/chain/payout-rpc");
      const chain: PayoutChain = createEvmPayoutChain({ rpcUrl: env.chainRpcUrl as string, chainId: env.chainId, privateKey: parseDispenserKey(env.dispenserPrivateKey as string) });
      const token = env.fadeToken as Address;
      logger.info("distribute.dispenser", { day, dispenser: chain.dispenser, chainId: env.chainId });

      const { data: rows, error: rowsErr } = await db.from("daily_results").select("*").eq("day", day).in("payout_status", ["pending", "sent", "failed"]).order("rank");
      if (rowsErr) throw new Error(`daily_results select: ${rowsErr.message}`);

      for (const r of (rows ?? []) as DailyResultRow[]) {
        let row = toPayoutRow(r);
        const persist = async (update: PayoutUpdate, from: PayoutStatus): Promise<boolean> => {
          let q = db.from("daily_results").update(update).eq("day", row.day).eq("address", row.address).eq("payout_status", from);
          const isReservation = from === "pending" && update.payout_status === "pending" && "tx_nonce" in update && update.tx_nonce !== null;
          if (isReservation) q = q.is("tx_nonce", null);
          const { data, error: upErr } = await q.select("address");
          if (upErr) throw new Error(`daily_results update: ${upErr.message}`);
          return (data ?? []).length === 1;
        };
        try {
          if (row.payout_status === "failed") {
            const retry = retryUpdate(row, PAYOUT_MAX_ATTEMPTS);
            if (!retry) { bump("terminal"); continue; }
            if (!(await persist(retry, "failed"))) throw new PayoutRaceError();
            row = { ...row, ...retry } as PayoutRow;
          }
          const ctx = { token, now: new Date(), persist };
          let update: PayoutUpdate | null = null;
          if (row.payout_status === "pending") update = await processPending(row, chain, ctx);
          else if (row.payout_status === "sent") update = await processSent(row, chain, ctx);
          if (update) {
            processed += 1;
            bump(update.payout_status);
            if (update.payout_status === "failed") bump(`failed_${update.fail_kind}`);
          } else {
            bump("in_flight");
          }
        } catch (err) {
          if (err instanceof PayoutRaceError) { logger.warn("distribute.race", { day, address: row.address }); bump("race"); continue; }
          failed += 1;
          logger.error("distribute.row_failed", { day, address: row.address, err: err instanceof Error ? err.message : String(err) });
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
