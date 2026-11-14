import { describe, expect, it } from "vitest";
import { cleanSymbol, planTokenWrites, selectAutoTokens, type AutoCandidate, type TokenRuleState } from "@/lib/tokens/select";
import type { TokenMarketSummary } from "@/lib/price/dexscreener";
import { AUTO_TOKEN_MAX, AUTO_TOKEN_MIN_AGE_HOURS, AUTO_TOKEN_MIN_LIQUIDITY_USD } from "@/lib/rules";
import { addr } from "./helpers/evm";
import { toChecksum } from "@/lib/auth/address";

const NOW = new Date("2026-11-10T00:10:00Z");
const DAY = 86_400_000;
const OLD = NOW.getTime() - 3 * DAY;
const rules = { minLiquidityUsd: AUTO_TOKEN_MIN_LIQUIDITY_USD, minAgeHours: AUTO_TOKEN_MIN_AGE_HOURS, max: AUTO_TOKEN_MAX };
const cand = (mint: string, origin: AutoCandidate["origin"] = "dexscreener", symbol: string | null = "SYM"): AutoCandidate => ({ mint, origin, symbol });
const mkt = (liqUsd: number, pairCreatedAt: number | null = OLD, symbol: string | null = "MKT"): TokenMarketSummary => ({ liqUsd, pairCreatedAt, symbol });
const row = (mint: string, managed: TokenRuleState["managed"], allowed: boolean, blocked = false): TokenRuleState => ({ mint, managed, allowed, blocked });

const run = (candidates: AutoCandidate[], markets: [string, TokenMarketSummary][], existing: TokenRuleState[] = [], excluded: string[] = [], r = rules) =>
  selectAutoTokens({ candidates, markets: new Map(markets), existing, excludedMints: new Set(excluded), now: NOW, rules: r });

describe("rule numbers (TODO(decision): T5)", () => {
  it("match the plan's proposals", () => {
    expect(rules).toEqual({ minLiquidityUsd: 15_000, minAgeHours: 24, max: 30 });
  });
});

describe("selectAutoTokens", () => {
  const A = addr(1), B = addr(2), C = addr(3), D = addr(4);

  it("liquidity threshold is inclusive; age needs a known pair at least 24h old", () => {
    const s = run(
      [cand(A), cand(B), cand(C), cand(D)],
      [[A, mkt(15_000)], [B, mkt(14_999.99)], [C, mkt(50_000, NOW.getTime() - 23 * 3_600_000)], [D, mkt(50_000, null)]],
    );
    expect(s.selected.map((t) => t.mint)).toEqual([A]);
    expect(s.skipped).toEqual({ low_liquidity: 1, too_new: 1, unknown_age: 1 });
    expect(run([cand(C)], [[C, mkt(50_000, NOW.getTime() - 24 * 3_600_000)]]).selected).toHaveLength(1);
  });

  it("the blocklist always wins, manual rows are left alone, $FADE and quote mints are excluded", () => {
    const s = run([cand(A), cand(B), cand(C), cand(D)], [[A, mkt(1e6)], [B, mkt(1e6)], [C, mkt(1e6)], [D, mkt(1e6)]], [row(A, "auto", true, true), row(B, "manual", true), row(D, "auto", false)], [C]);
    expect(s.selected.map((t) => t.mint)).toEqual([D]);
    expect(s.skipped).toEqual({ blocked: 1, kept_manual: 1, excluded_mint: 1 });
  });

  it("no market data or symbol → skipped; market symbol first, candidate symbol as fallback, cut to 16 chars", () => {
    const s = run([cand(A), cand(B, "activity", "FALLBACK"), cand(C, "dexscreener", null)], [[B, mkt(20_000, OLD, null)], [C, mkt(20_000, OLD, "   ")]]);
    expect(s.selected).toEqual([{ mint: B, symbol: "FALLBACK", liqUsd: 20_000, pairCreatedAt: OLD }]);
    expect(s.skipped).toEqual({ no_market: 1, no_symbol: 1 });
    expect(run([cand(A)], [[A, mkt(20_000, OLD, " ABCDEFGHIJKLMNOPQRST ")]]).selected[0].symbol).toBe("ABCDEFGHIJKLMNOP");
    expect(cleanSymbol("🐸🐸")).toBe("🐸🐸");
  });

  it("deduplicates across sources by lowercase address (EIP-55 and lowercase are one token)", () => {
    const X = addr(0xab); // has letters, so its EIP-55 form differs from the lowercase one
    const mixed = toChecksum(X);
    expect(mixed).not.toBe(X);
    const s = run([cand(X), cand(mixed, "activity"), cand(` ${X} `)], [[X, mkt(20_000)]]);
    expect(s.selected.map((t) => t.mint)).toEqual([X]);
    expect(run([cand(mixed)], [[X, mkt(20_000)]]).selected.map((t) => t.mint)).toEqual([X]);
    expect(run([cand(mixed)], [[X, mkt(20_000)]], [], [X]).skipped).toEqual({ excluded_mint: 1 });
  });

  it("keeps the top `max` by liquidity, ties by mint", () => {
    const mints = Array.from({ length: 35 }, (_, i) => addr(20 + i));
    const s = run(mints.map((m) => cand(m)), mints.map((m, i) => [m, mkt(20_000 + i * 1_000)] as [string, TokenMarketSummary]));
    expect(s.selected).toHaveLength(30);
    expect(s.selected[0].mint).toBe(mints[34]);
    expect(s.skipped).toEqual({ over_limit: 5 });
    const tie = run([cand(B), cand(A)], [[A, mkt(20_000)], [B, mkt(20_000)]], [], [], { ...rules, max: 1 });
    expect(tie.selected[0].mint).toBe([A, B].sort()[0]);
  });
});

describe("planTokenWrites", () => {
  const A = addr(1), B = addr(2), C = addr(3), D = addr(4), E = addr(5), F = addr(6);
  const t = (mint: string) => ({ mint, symbol: "S", liqUsd: 20_000, pairCreatedAt: OLD });

  it("new → insert; auto → update; auto no longer selected → deactivate; manual/blocked never written", () => {
    const existing = [row(B, "auto", false), row(C, "auto", true), row(D, "manual", true), row(E, "auto", true, true), row(F, "manual", false)];
    const plan = planTokenWrites([t(A), t(B), t(D), t(E)], existing);
    expect(plan.insert.map((x) => x.mint)).toEqual([A]);
    expect(plan.update.map((x) => x.mint)).toEqual([B]);
    expect(plan.deactivate.sort()).toEqual([C, E].sort());
    for (const m of [D, F]) {
      expect([...plan.insert, ...plan.update].map((x) => x.mint)).not.toContain(m);
      expect(plan.deactivate).not.toContain(m);
    }
  });

  it("an empty selection only switches off allowed auto rows", () => {
    const plan = planTokenWrites([], [row(A, "auto", true), row(B, "auto", false), row(C, "manual", true)]);
    expect(plan).toEqual({ insert: [], update: [], deactivate: [A] });
  });
});
