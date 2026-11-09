/**
 * Candidate source `activity` for the automatic Call Desk token list (docs/PLAN-AUTO-TOKEN-LIST.md v0.4 §3):
 * mints players called or bought (desk, imported buys, callouts) in the last AUTO_TOKEN_ACTIVITY_DAYS.
 * No pump.fun-origin requirement; the liquidity/age/blocklist filters still apply. Empty before anyone plays.
 */
import "server-only";
import { getServiceClient } from "@/lib/supabase/server";
import type { TokenCandidate } from "@/lib/tokens/dexscreener-metas";

/** Upper bound on rows read per run; distinct mints are what matters. [ASUMSI] */
const ACTIVITY_ROW_LIMIT = 5_000;

export async function fetchActivityCandidates(now: Date, days: number): Promise<TokenCandidate[]> {
  const since = new Date(now.getTime() - days * 86_400_000).toISOString();
  const { data, error } = await getServiceClient()
    .from("calls")
    .select("mint, symbol")
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(ACTIVITY_ROW_LIMIT);
  if (error) throw new Error(`calls activity select: ${error.message}`);
  const out = new Map<string, TokenCandidate>();
  for (const r of (data ?? []) as { mint: string; symbol: string | null }[]) {
    if (!out.has(r.mint)) out.set(r.mint, { mint: r.mint, symbol: r.symbol });
  }
  return [...out.values()];
}
