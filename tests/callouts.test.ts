import { describe, expect, it } from "vitest";
import { FUTURE_SKEW_MS, buyValueUsd, finalizeImport, normalizeCallouts, precheckCallout } from "@/lib/callouts/decide";
import { QUOTE_MINTS, detectBuys, type ParsedTxLike } from "@/lib/callouts/buys";
import { parsePumpfunCallout, parsePumpfunList, PumpfunShapeError } from "@/lib/callouts/pumpfun";
import { MOCK_CALLOUT_TOKENS, mockCalloutsFor } from "@/lib/callouts/mock";
import { IMPORT_INTERVAL_MIN, IMPORT_MAX_LAG_MIN, MIN_BUY_USD, MIN_SETTLED, TEST_RULE_VALUES, effectiveRules, CALL_WINDOW_HOURS } from "@/lib/rules";
import { isSolanaAddress } from "@/lib/auth/address";
import type { ExternalCallout } from "@/lib/callouts/types";
import { addr } from "./helpers/solana";

const W = addr(41);
const T = addr(42);
const FADE = addr(43);
const now = new Date("2026-11-09T12:00:00Z");
const linkedAt = new Date("2026-11-09T11:30:00Z");
const c = (over: Partial<ExternalCallout> = {}): ExternalCallout => ({ ref: "r1", wallet: W, token: T, postedAt: new Date("2026-11-09T11:50:00Z"), ...over });
const ctx = { linkedAt, now, fadeMint: FADE, rule: null };
const market = { mc: 230_000, liq: 44_000, lastKnownMc: 230_000, source: "dexscreener", symbol: "FROG", priceUsd: 0.00023 };

describe("precheckCallout (allowlist not checked at import, brief 'Dicek di')", () => {
  it("passes a fresh candidate after the link, even for a token missing from token_rules", () => {
    expect(precheckCallout(c(), ctx)).toBeNull();
  });
  it("refuses unlinked wallets and anything before the link (from the link onward)", () => {
    expect(precheckCallout(c(), { ...ctx, linkedAt: null })).toBe("unlinked");
    expect(precheckCallout(c({ postedAt: new Date("2026-11-09T11:29:59Z") }), ctx)).toBe("before_link");
  });
  it("skips stale and future candidates", () => {
    const early = { ...ctx, linkedAt: new Date(0) };
    expect(precheckCallout(c({ postedAt: new Date(now.getTime() - IMPORT_MAX_LAG_MIN * 60_000 - 1) }), early)).toBe("stale");
    expect(precheckCallout(c({ postedAt: new Date(now.getTime() + FUTURE_SKEW_MS + 1) }), ctx)).toBe("future");
  });
  it("refuses $FADE itself (exact match) and blocked tokens", () => {
    expect(precheckCallout(c({ token: FADE }), ctx)).toBe("fade_token");
    expect(precheckCallout(c(), { ...ctx, rule: { blocked: true } })).toBe("blocked");
    expect(precheckCallout(c({ token: FADE }), { ...ctx, fadeMint: null })).toBeNull();
  });
});

describe("finalizeImport", () => {
  it("below the hold, no price → skipped", () => {
    expect(finalizeImport(c(), { holds: false, market, now })).toEqual({ kind: "skip", reason: "below_hold" });
    expect(finalizeImport(c(), { holds: true, market: { ...market, mc: null }, now })).toEqual({ kind: "skip", reason: "no_price" });
  });
  it("buys under MIN_BUY_USD are skipped (anti-farming); buys without a USD price cannot be valued", () => {
    const under = (MIN_BUY_USD - 1) / market.priceUsd;
    const over = (MIN_BUY_USD + 1) / market.priceUsd;
    expect(finalizeImport(c({ amount: under }), { holds: true, market, now })).toEqual({ kind: "skip", reason: "below_min_buy" });
    expect(finalizeImport(c({ amount: over }), { holds: true, market, now }).kind).toBe("insert");
    expect(finalizeImport(c({ amount: over }), { holds: true, market: { ...market, priceUsd: null }, now })).toEqual({ kind: "skip", reason: "no_price" });
    expect(buyValueUsd(1000, market)).toBeCloseTo(0.23);
    expect(buyValueUsd(0, market)).toBeNull();
  });
  it("pump.fun callouts (no amount) skip the buy check; the row keeps the exact base58 addresses", () => {
    const d = finalizeImport(c({ symbolHint: "HINT" }), { holds: true, market, now });
    expect(d).toEqual({
      kind: "insert",
      row: { address: W, mint: T, symbol: "FROG", mcStart: 230_000, liqStart: 44_000, priceSource: "dexscreener", createdAt: now, sourceCreatedAt: new Date("2026-11-09T11:50:00Z"), sourceRef: "r1" },
    });
  });
});

describe("normalizeCallouts", () => {
  it("keeps case, drops non-base58 addresses, bad dates and duplicate refs", () => {
    const out = normalizeCallouts([c(), c(), c({ ref: "r2", token: "0x123" }), c({ ref: "r3", postedAt: new Date("nope") }), c({ ref: "r4", wallet: W.toLowerCase() }), c({ ref: "r5" })]);
    expect(out.map((x) => x.ref)).toEqual(["r1", "r5"]);
    expect(out[0].wallet).toBe(W);
  });
});

// ---- buy detection -------------------------------------------------------
const SOL = "So11111111111111111111111111111111111111112";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const POOL = addr(44);
const tb = (accountIndex: number, mint: string, owner: string, amount: string, decimals = 6) => ({ accountIndex, mint, owner, uiTokenAmount: { amount, decimals } });
const tx = (over: { signer?: boolean; err?: unknown; pre?: ReturnType<typeof tb>[]; post?: ReturnType<typeof tb>[]; lamports?: [number, number]; fee?: number } = {}): ParsedTxLike => ({
  blockTime: 1_794_200_000,
  transaction: { signatures: ["sig1"], message: { accountKeys: [{ pubkey: W, signer: over.signer ?? true }, { pubkey: POOL, signer: false }] } },
  meta: {
    err: over.err ?? null,
    fee: over.fee ?? 5_000,
    preBalances: [over.lamports?.[0] ?? 2_000_000_000, 0],
    postBalances: [over.lamports?.[1] ?? 1_000_000_000, 0],
    preTokenBalances: over.pre ?? [],
    postTokenBalances: over.post ?? [tb(2, T, W, "5000000000")],
  },
});

describe("detectBuys", () => {
  it("SOL spent + token received by the signer = one buy (ref signature:mint, amount in units)", () => {
    expect(detectBuys(tx(), W)).toEqual([{ ref: `sig1:${T}`, wallet: W, token: T, postedAt: new Date(1_794_200_000 * 1000), amount: 5_000 }]);
  });
  it("paying with a stablecoin counts too", () => {
    const t = tx({ lamports: [1_000_000_000, 1_000_000_000 - 5_000], pre: [tb(3, USDC, W, "50000000")], post: [tb(3, USDC, W, "0"), tb(2, T, W, "1000000")] });
    expect(detectBuys(t, W).map((b) => b.token)).toEqual([T]);
  });
  it("not a buy: airdrop to an unsigned wallet, failed tx, fee-only SOL change, a sale, quote mints", () => {
    expect(detectBuys(tx({ signer: false }), W)).toEqual([]);
    expect(detectBuys(tx({ err: { InstructionError: [0, "Custom"] } }), W)).toEqual([]);
    expect(detectBuys(tx({ lamports: [1_000_000_000, 1_000_000_000 - 5_000] }), W)).toEqual([]); // only the fee left
    expect(detectBuys(tx({ pre: [tb(2, T, W, "9")], post: [tb(2, T, W, "1")] }), W)).toEqual([]); // balance went down
    expect(detectBuys(tx({ post: [tb(2, SOL, W, "5")] }), W)).toEqual([]);
    expect(QUOTE_MINTS.has(USDC)).toBe(true);
  });
  it("tokens owned by someone else in the same transaction are ignored", () => {
    expect(detectBuys(tx({ post: [tb(2, T, POOL, "5000000")] }), W)).toEqual([]);
  });
});

describe("pump.fun parsing (dormant source)", () => {
  const raw = { id: "co_1", creator: W, mint: T, symbol: "FROG", createdAt: "2026-11-09T11:00:00Z" };
  it("maps a callout and accepts the usual envelopes", () => {
    expect(parsePumpfunCallout(raw)).toEqual({ ref: "co_1", wallet: W, token: T, postedAt: new Date("2026-11-09T11:00:00Z"), symbolHint: "FROG" });
    expect(parsePumpfunList({ callouts: [raw] })).toHaveLength(1);
    expect(parsePumpfunList([raw])).toHaveLength(1);
    expect(parsePumpfunCallout({ ...raw, createdAt: 1_794_200_000 })?.postedAt.getTime()).toBe(1_794_200_000_000);
  });
  it("an unknown shape fails the whole page instead of importing part of it", () => {
    expect(() => parsePumpfunList({ nope: [] })).toThrow(PumpfunShapeError);
    expect(() => parsePumpfunList([raw, { id: "x" }])).toThrow(PumpfunShapeError);
    expect(parsePumpfunCallout({ ...raw, creator: "0xabc" })).toBeNull();
  });
});

describe("mock source", () => {
  it("one valid-mint buy per linked wallet per slot, deterministic, never before `since`", () => {
    for (const t of MOCK_CALLOUT_TOKENS) expect(isSolanaAddress(t.token)).toBe(true);
    const a = mockCalloutsFor({ wallets: [W], since: new Date(0), now });
    expect(a).toEqual(mockCalloutsFor({ wallets: [W], since: new Date(0), now }));
    expect(a).toHaveLength(1);
    expect(a[0].postedAt.getTime() % (IMPORT_INTERVAL_MIN * 60_000)).toBe(0);
    expect(mockCalloutsFor({ wallets: [W], since: new Date(now.getTime() + 1), now })).toEqual([]);
  });
});

describe("effectiveRules (TEST_RULES)", () => {
  it("off = the brief's numbers; on = the fast test numbers", () => {
    expect(effectiveRules(false)).toEqual({ callWindowHours: CALL_WINDOW_HOURS, tokenCooldownHours: 24, minLiquidityUsd: 15_000, minSettled: { ...MIN_SETTLED }, testRules: false });
    const t = effectiveRules(true);
    expect(t).toMatchObject({ callWindowHours: TEST_RULE_VALUES.callWindowHours, tokenCooldownHours: 1, minLiquidityUsd: 1_000, testRules: true });
    expect(t.minSettled).toEqual({ ...MIN_SETTLED, today: 2 });
  });
});
