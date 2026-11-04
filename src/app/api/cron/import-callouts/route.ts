import { requireCron } from "@/lib/cron-auth";
import { handle, json } from "@/lib/http";
import { getServiceClient } from "@/lib/supabase/server";
import { finishJob, startJob } from "@/lib/jobs";
import { fetchCallouts } from "@/lib/pumpfun";
import { importCallout } from "@/lib/callouts";
import { logger } from "@/lib/log";
import type { WalletRow } from "@/types/db";

/** Every 15 minutes. Imports new callouts of linked wallets. Unknown shapes fail the wallet, never a partial import. */
async function run(req: Request): Promise<Response> {
  const denied = requireCron(req);
  if (denied) return denied;

  const startedAt = Date.now();
  const jobId = await startJob("import-callouts");
  let processed = 0;
  let failed = 0;
  const skipped: Record<string, number> = {};
  try {
    const { data, error } = await getServiceClient().from("wallets").select("address, pumpfun_linked_at").not("pumpfun_linked_at", "is", null);
    if (error) throw new Error(`wallets select: ${error.message}`);
    const wallets = (data ?? []) as Pick<WalletRow, "address" | "pumpfun_linked_at">[];
    for (const w of wallets) {
      try {
        const callouts = await fetchCallouts(w.address, new Date(w.pumpfun_linked_at as string));
        for (const c of callouts) {
          const out = await importCallout(w, c);
          if (out.status === "imported") processed += 1;
          else skipped[out.reason] = (skipped[out.reason] ?? 0) + 1;
        }
      } catch (err) {
        failed += 1;
        logger.error("import_callouts.wallet_failed", { address: w.address, err });
      }
    }
    const ok = failed === 0;
    await finishJob(jobId, { ok, processed, failed, meta: { wallets: wallets.length, skipped } }, startedAt);
    return json({ ok, wallets: wallets.length, imported: processed, failedWallets: failed, skipped });
  } catch (err) {
    await finishJob(jobId, { ok: false, processed, failed: failed + 1, error: err instanceof Error ? err.message : "error" }, startedAt);
    throw err;
  }
}

export const GET = handle(run);
export const POST = handle(run);
