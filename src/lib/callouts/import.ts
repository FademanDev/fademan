/**
 * Outside call import job (cron /api/cron/import-callouts, every IMPORT_INTERVAL_MIN): buys from linked wallets (chain RPC).
 * Flow per source: linked wallets → source.fetch → normalise → drop already-imported refs → precheck (pure)
 * → hold + market → finalizeImport (pure) → insert_call (atomic daily limit, 24h token cooldown, liquidity → excluded).
 * Never throws for a single bad callout; a source-level failure is reported in the summary and fails the job.
 */
import "server-only";
import { deskClosed, getEnv } from "@/lib/env";
import { getServiceClient } from "@/lib/supabase/server";
import { getMarketCached } from "@/lib/price";
import { holdsMinimum } from "@/lib/chain";
import { logger } from "@/lib/log";
import { errorText } from "@/lib/payout";
import { IMPORT_MAX_LAG_MIN, MAX_CALLS_PER_DAY, effectiveRules } from "@/lib/rules";
import { finalizeImport, normalizeCallouts, precheckCallout, type SkipReason } from "@/lib/callouts/decide";
import { CALL_SOURCE_FOR, getCalloutSource } from "@/lib/callouts";
import type { CalloutSourceName } from "@/lib/env-types";
import type { Market } from "@/lib/price/types";

export type ImportSkip = SkipReason | "duplicate" | "daily_limit" | "token_cooldown";

export interface SourceSummary {
  ok: boolean;
  fetched: number;
  imported: number;
  excluded: number;
  skipped: Partial<Record<ImportSkip, number>>;
  failed: number;
  error?: string;
}

export interface ImportSummary {
  ran: boolean;
  /** Why nothing ran (no source enabled, pre-launch, nobody linked). */
  idle?: "no_source" | "desk_closed" | "no_linked_wallets";
  sources: Partial<Record<CalloutSourceName, SourceSummary>>;
}

const bump = (s: SourceSummary, reason: ImportSkip) => {
  s.skipped[reason] = (s.skipped[reason] ?? 0) + 1;
};

async function linkedWallets(): Promise<Map<string, Date>> {
  const { data, error } = await getServiceClient().from("wallets").select("address, onchain_linked_at").not("onchain_linked_at", "is", null);
  if (error) throw new Error(`wallets select: ${error.message}`);
  const out = new Map<string, Date>();
  for (const r of (data ?? []) as { address: string; onchain_linked_at: string }[]) out.set(r.address.toLowerCase(), new Date(r.onchain_linked_at));
  return out;
}

async function existingRefs(source: string, refs: string[]): Promise<Set<string>> {
  if (refs.length === 0) return new Set();
  const { data, error } = await getServiceClient().from("calls").select("source_ref").eq("source", source).in("source_ref", refs);
  if (error) throw new Error(`calls refs: ${error.message}`);
  return new Set(((data ?? []) as { source_ref: string }[]).map((r) => r.source_ref));
}

async function blockedTokens(mints: string[]): Promise<Set<string>> {
  if (mints.length === 0) return new Set();
  const { data, error } = await getServiceClient().from("token_rules").select("mint, blocked").in("mint", mints);
  if (error) throw new Error(`token_rules select: ${error.message}`);
  return new Set(((data ?? []) as { mint: string; blocked: boolean }[]).filter((r) => r.blocked).map((r) => r.mint));
}

async function importFrom(name: CalloutSourceName, linked: Map<string, Date>, now: Date): Promise<SourceSummary> {
  const env = getEnv();
  const db = getServiceClient();
  const summary: SourceSummary = { ok: true, fetched: 0, imported: 0, excluded: 0, skipped: {}, failed: 0 };
  const callSource = CALL_SOURCE_FOR[name];
  const rules = effectiveRules(env.testRules);

  const earliestLink = Math.min(...[...linked.values()].map((d) => d.getTime()));
  const since = new Date(Math.max(earliestLink, now.getTime() - IMPORT_MAX_LAG_MIN * 60_000));
  const raw = await getCalloutSource(name).fetch({ wallets: [...linked.keys()], since, now });
  const list = normalizeCallouts(raw);
  summary.fetched = list.length;

  const done = await existingRefs(callSource, list.map((c) => c.ref));
  const blocked = await blockedTokens([...new Set(list.map((c) => c.token))]);
  const markets = new Map<string, Market | null>();
  const holds = new Map<string, boolean>();

  for (const c of list) {
    if (done.has(c.ref)) {
      bump(summary, "duplicate");
      continue;
    }
    const pre = precheckCallout(c, { linkedAt: linked.get(c.wallet) ?? null, now, fadeToken: env.fadeToken, rule: { blocked: blocked.has(c.token) } });
    if (pre) {
      bump(summary, pre);
      continue;
    }
    try {
      if (!holds.has(c.wallet)) holds.set(c.wallet, await holdsMinimum(c.wallet));
      if (!markets.has(c.token)) {
        try {
          markets.set(c.token, await getMarketCached(c.token));
        } catch (err) {
          logger.warn("import.price_failed", { token: c.token, err: errorText(err) });
          markets.set(c.token, null);
        }
      }
      const decision = finalizeImport(c, { holds: holds.get(c.wallet) as boolean, market: markets.get(c.token) ?? null, now });
      if (decision.kind === "skip") {
        bump(summary, decision.reason);
        continue;
      }
      const row = decision.row;
      const { data, error } = await db.rpc("insert_call", {
        p_address: row.address,
        p_mint: row.mint,
        p_symbol: row.symbol,
        p_direction: "up",
        p_confidence: null,
        p_thesis: null,
        p_source: callSource,
        p_source_ref: row.sourceRef,
        p_created_at: row.createdAt.toISOString(),
        p_mc_start: row.mcStart,
        p_liq_start: row.liqStart,
        p_price_source: row.priceSource,
        p_min_liquidity: rules.minLiquidityUsd,
        p_max_per_day: MAX_CALLS_PER_DAY,
        p_cooldown_hours: rules.tokenCooldownHours,
        p_window_hours: rules.callWindowHours,
        p_source_created_at: row.sourceCreatedAt.toISOString(),
      });
      if (error) {
        if (error.message.includes("daily_limit")) bump(summary, "daily_limit");
        else if (error.message.includes("token_cooldown")) bump(summary, "token_cooldown");
        else if (error.code === "23505") bump(summary, "duplicate");
        else {
          summary.failed += 1;
          logger.error("import.insert_failed", { source: name, ref: c.ref, err: errorText(error.message) });
        }
        continue;
      }
      summary.imported += 1;
      if ((data as { result?: string } | null)?.result === "excluded") summary.excluded += 1;
    } catch (err) {
      summary.failed += 1;
      logger.error("import.callout_failed", { source: name, ref: c.ref, err: errorText(err) });
    }
  }
  summary.ok = summary.failed === 0;
  return summary;
}

export async function runImport(now: Date = new Date()): Promise<ImportSummary> {
  const env = getEnv();
  if (env.calloutSources.length === 0) return { ran: false, idle: "no_source", sources: {} };
  if (deskClosed(env)) return { ran: false, idle: "desk_closed", sources: {} };
  const linked = await linkedWallets();
  if (linked.size === 0) return { ran: false, idle: "no_linked_wallets", sources: {} };

  const out: ImportSummary = { ran: true, sources: {} };
  for (const name of env.calloutSources) {
    try {
      out.sources[name] = await importFrom(name, linked, now);
    } catch (err) {
      const msg = errorText(err);
      logger.error("import.source_failed", { source: name, err: msg });
      out.sources[name] = { ok: false, fetched: 0, imported: 0, excluded: 0, skipped: {}, failed: 1, error: msg };
    }
  }
  return out;
}
