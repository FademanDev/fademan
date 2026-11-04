/** Import pipeline for pump.fun callouts (PRD F6, ARCHITECTURE §6.5). Shared by the cron and the manual route. */
import "server-only";
import { ApiError } from "@/lib/http";
import { createCall } from "@/lib/calls";
import type { Callout } from "@/lib/pumpfun";
import type { CallRow, WalletRow } from "@/types/db";

export type SkipReason = "before_link" | "token_not_open" | "token_blocked" | "token_cooldown" | "daily_limit" | "duplicate" | "below_min_hold" | "price_unavailable" | "other";

export type ImportOutcome =
  | { status: "imported"; call: CallRow; excluded: boolean }
  | { status: "skipped"; reason: SkipReason; code: string };

/** Applies the link-onward rule and every game rule; never throws for rule violations. */
export async function importCallout(wallet: Pick<WalletRow, "address" | "pumpfun_linked_at">, callout: Callout): Promise<ImportOutcome> {
  if (!wallet.pumpfun_linked_at) return { status: "skipped", reason: "before_link", code: "not_linked" };
  if (new Date(callout.createdAt).getTime() < new Date(wallet.pumpfun_linked_at).getTime()) {
    return { status: "skipped", reason: "before_link", code: "before_link" };
  }
  try {
    const created = await createCall({
      address: wallet.address,
      mint: callout.mint,
      direction: "up",
      confidence: null,
      thesis: null,
      source: "pumpfun",
      sourceRef: callout.id,
      createdAt: new Date(callout.createdAt),
    });
    return { status: "imported", call: created.call, excluded: created.excluded };
  } catch (err) {
    if (err instanceof ApiError) {
      const reason: SkipReason =
        err.code === "token_not_open" || err.code === "token_is_fade" ? "token_not_open"
        : err.code === "token_blocked" ? "token_blocked"
        : err.code === "token_cooldown" ? "token_cooldown"
        : err.code === "daily_limit" ? "daily_limit"
        : err.code === "duplicate" ? "duplicate"
        : err.code === "below_min_hold" ? "below_min_hold"
        : err.code === "price_unavailable" ? "price_unavailable"
        : "other";
      return { status: "skipped", reason, code: err.code };
    }
    throw err;
  }
}
