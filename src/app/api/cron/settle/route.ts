import { requireCron } from "@/lib/cron-auth";
import { handle, json } from "@/lib/http";
import { getServiceClient } from "@/lib/supabase/server";
import { finishJob, startJob } from "@/lib/jobs";
import { clearPriceCache, getMarketCached } from "@/lib/price";
import { holdsMinimum } from "@/lib/solana";
import { decideResult, type MarketAtSettle } from "@/lib/settle";
import { SETTLE_BATCH_SIZE, SETTLE_MAX_ATTEMPTS } from "@/lib/rules";
import { logger } from "@/lib/log";
import type { CallRow } from "@/types/db";
import type { Market } from "@/lib/price/types";

const LEASE_SECONDS = 240;

function toMarketAtSettle(m: Market): MarketAtSettle {
  if (m.mc !== null && m.mc > 0) return { kind: "live", mc: m.mc, liq: m.liq };
  return { kind: "dead", lastKnownMc: m.lastKnownMc };
}

/** Every 5 minutes. First line: secret. Then claim → quote per mint → balance per wallet → decide → write. */
async function run(req: Request): Promise<Response> {
  const denied = requireCron(req);
  if (denied) return denied;

  const startedAt = Date.now();
  const db = getServiceClient();
  const jobId = await startJob("settle");
  const claim = `settle-${jobId}-${startedAt}`;
  let processed = 0;
  let failed = 0;
  let manualReview = 0;
  try {
    clearPriceCache();
    const { data, error } = await db.rpc("claim_settle_batch", { p_limit: SETTLE_BATCH_SIZE, p_claim: claim, p_lease_seconds: LEASE_SECONDS });
    if (error) throw new Error(`claim_settle_batch: ${error.message}`);
    const batch = (data ?? []) as CallRow[];

    const markets = new Map<string, Market | Error>();
    for (const mint of new Set(batch.map((c) => c.mint))) {
      try {
        markets.set(mint, await getMarketCached(mint));
      } catch (err) {
        markets.set(mint, err instanceof Error ? err : new Error(String(err)));
      }
    }
    const balances = new Map<string, boolean | Error>();
    for (const address of new Set(batch.map((c) => c.address))) {
      try {
        balances.set(address, await holdsMinimum(address));
      } catch (err) {
        balances.set(address, err instanceof Error ? err : new Error(String(err)));
      }
    }

    for (const call of batch) {
      const market = markets.get(call.mint);
      const holds = balances.get(call.address);
      const transportError = market instanceof Error ? market : holds instanceof Error ? holds : null;
      const decision = transportError || market === undefined || holds === undefined
        ? ({ result: "open", reason: "no_price" } as const)
        : decideResult({ direction: call.direction, mcStart: Number(call.mc_start), market: toMarketAtSettle(market as Market), holdsMinimum: holds as boolean });

      if (decision.result === "open") {
        const attempts = call.settle_attempts + 1;
        failed += 1;
        if (attempts >= SETTLE_MAX_ATTEMPTS) manualReview += 1;
        const { error: e } = await db
          .from("calls")
          .update({ settle_attempts: attempts, settle_error: (transportError?.message ?? decision.reason).slice(0, 300), settle_claim: null, settle_claimed_at: null })
          .eq("id", call.id).eq("result", "open").eq("settle_claim", claim);
        if (e) logger.error("settle.update_failed", { id: call.id, err: e.message });
        continue;
      }

      const { error: e } = await db
        .from("calls")
        .update({
          result: decision.result,
          mc_end: decision.mcEnd,
          change_pct: decision.changePct,
          settled_at: new Date().toISOString(),
          price_source: (market as Market).source,
          settle_error: null,
          settle_claim: null,
          settle_claimed_at: null,
        })
        .eq("id", call.id).eq("result", "open").eq("settle_claim", claim);
      if (e) {
        failed += 1;
        logger.error("settle.write_failed", { id: call.id, err: e.message });
      } else {
        processed += 1;
      }
    }

    // housekeeping: drop nonces that expired more than a day ago
    await db.from("auth_nonces").delete().lt("expires_at", new Date(Date.now() - 86_400_000).toISOString());

    const ok = failed === 0;
    await finishJob(jobId, { ok, processed, failed, meta: { batch: batch.length, manualReview } }, startedAt);
    return json({ ok, batch: batch.length, settled: processed, deferred: failed, manualReview });
  } catch (err) {
    await finishJob(jobId, { ok: false, processed, failed: failed + 1, error: err instanceof Error ? err.message : "error" }, startedAt);
    throw err;
  }
}

export const GET = handle(run);
export const POST = handle(run);
