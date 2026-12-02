import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FUTURE_SKEW_MS, buyValueUsd, finalizeImport, normalizeCallouts, precheckCallout } from "@/lib/callouts/decide";
import { TRANSFER_TOPIC, buyToCallout, detectBuys, needsTxValue, netTokenDeltas, pickCandidates, receiptSucceeded, type CandidateTx, type ReceiptLike } from "@/lib/callouts/buys";
import { MOCK_CALLOUT_TOKENS, mockCalloutsFor } from "@/lib/callouts/mock";
import { QUOTE_TOKENS, hasQuoteTokens, quoteTokensFor } from "@/lib/chain/quote-tokens";
import { safeRpcError, rpcUrlSecrets } from "@/lib/chain/rpc-error";
import { IMPORT_INTERVAL_MIN, IMPORT_MAX_LAG_MIN, MIN_BUY_USD, MIN_SETTLED, TEST_RULE_VALUES, effectiveRules, CALL_WINDOW_HOURS } from "@/lib/rules";
import { isEvmAddress, toChecksum } from "@/lib/auth/address";
import type { ExternalCallout } from "@/lib/callouts/types";
import { addr, topic } from "./helpers/evm";

const W = addr(0x41);
const T = addr(0x42);
const FADE = addr(0x43);
const now = new Date("2026-11-14T12:00:00Z");
const linkedAt = new Date("2026-11-14T11:30:00Z");
const c = (over: Partial<ExternalCallout> = {}): ExternalCallout => ({ ref: "r1", wallet: W, token: T, postedAt: new Date("2026-11-14T11:50:00Z"), ...over });
const ctx = { linkedAt, now, fadeToken: FADE, rule: null };
const market = { mc: 230_000, liq: 44_000, lastKnownMc: 230_000, source: "dexscreener", symbol: "FROG", priceUsd: 0.00023 };

describe("precheckCallout (allowlist not checked at import, brief 'Dicek di')", () => {
  it("passes a fresh candidate after the link, even for a token missing from token_rules", () => {
    expect(precheckCallout(c(), ctx)).toBeNull();
  });
  it("refuses unlinked wallets and anything before the link (from the link onward)", () => {
    expect(precheckCallout(c(), { ...ctx, linkedAt: null })).toBe("unlinked");
    expect(precheckCallout(c({ postedAt: new Date("2026-11-14T11:29:59Z") }), ctx)).toBe("before_link");
  });
  it("skips stale and future candidates", () => {
    const early = { ...ctx, linkedAt: new Date(0) };
    expect(precheckCallout(c({ postedAt: new Date(now.getTime() - IMPORT_MAX_LAG_MIN * 60_000 - 1) }), early)).toBe("stale");
    expect(precheckCallout(c({ postedAt: new Date(now.getTime() + FUTURE_SKEW_MS + 1) }), ctx)).toBe("future");
  });
  it("refuses $FADE itself (whatever the address case) and blocked tokens", () => {
    expect(precheckCallout(c({ token: FADE }), ctx)).toBe("fade_token");
    expect(precheckCallout(c({ token: toChecksum(FADE) }), ctx)).toBe("fade_token");
    expect(precheckCallout(c(), { ...ctx, rule: { blocked: true } })).toBe("blocked");
    expect(precheckCallout(c({ token: FADE }), { ...ctx, fadeToken: null })).toBeNull();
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
  it("the row carries the lowercase addresses, the market symbol and both times", () => {
    const d = finalizeImport(c({ symbolHint: "HINT" }), { holds: true, market, now });
    expect(d).toEqual({
      kind: "insert",
      row: { address: W, mint: T, symbol: "FROG", mcStart: 230_000, liqStart: 44_000, priceSource: "dexscreener", createdAt: now, sourceCreatedAt: new Date("2026-11-14T11:50:00Z"), sourceRef: "r1" },
    });
  });
});

describe("normalizeCallouts", () => {
  it("lowercases addresses, drops non-EVM addresses, bad dates and duplicate refs", () => {
    const out = normalizeCallouts([
      c({ wallet: toChecksum(W), token: toChecksum(T) }), c(),
      c({ ref: "r2", token: "So11111111111111111111111111111111111111112" }), c({ ref: "r3", postedAt: new Date("nope") }), c({ ref: "r4", wallet: "0x123" }), c({ ref: "r5" }),
    ]);
    expect(out.map((x) => x.ref)).toEqual(["r1", "r5"]);
    expect(out[0]).toMatchObject({ wallet: W, token: T });
  });
});

// ---- buy detection (EVM receipts) ----------------------------------------
const WHYPE = QUOTE_TOKENS[99901][0];
const USDC = QUOTE_TOKENS[99901][1];
const QUOTES = quoteTokensFor(99901);
const POOL = addr(0x44);
const OTHER = addr(0x45);
const amount = (n: bigint): string => `0x${n.toString(16).padStart(64, "0")}`;
const transfer = (token: string, from: string, to: string, n: bigint) => ({ address: token, topics: [TRANSFER_TOPIC, topic(from), topic(to)], data: amount(n) });
const receipt = (logs: ReceiptLike["logs"], over: Partial<ReceiptLike> = {}): ReceiptLike => ({ transactionHash: "0x" + "ab".repeat(32), from: W, status: "success", logs, ...over });

describe("quote tokens (Elysium 99901)", () => {
  it("canonical WHYPE, USDC and KNTQ, lowercase; no table off the mainnet; look-alikes are not quotes", () => {
    expect(QUOTE_TOKENS[99901]).toEqual([
      "0xba876237b0f021a6c6d852d6c26e107997cc5e81", // WHYPE (Kinetiq docs)
      "0xb47c4c8f73f009cc0c0d3f92b388d13e293f0b65", // USDC (Kinetiq docs)
      "0xe45a355d9e9cad2ad85f2d03e3ee3102a036acf0", // KNTQ
    ]);
    for (const q of QUOTES) expect(q).toMatch(/^0x[0-9a-f]{40}$/);
    expect(hasQuoteTokens(99901)).toBe(true);
    expect(hasQuoteTokens(99801)).toBe(false);
    expect(quoteTokensFor(99801).size).toBe(0);
    expect(hasQuoteTokens(4663)).toBe(false); // Robinhood Chain table is gone
    expect(QUOTES.has("0x5ab377328592c03b5e7adb09254adb043f91fa11")).toBe(false); // elyspump "WHYPE"
    expect(QUOTES.has("0x01f5d30d9a680b2f806949b3214e9fc5f29490da")).toBe(false); // look-alike "WHYPE"
  });
});

describe("detectBuys", () => {
  it("quote token out + token in = one buy, whoever sent the transaction", () => {
    const r = receipt([transfer(USDC, W, POOL, 25_000_000n), transfer(T, POOL, W, 5_000n * 10n ** 18n)]);
    expect(detectBuys(r, W, QUOTES)).toEqual([{ token: T, amountRaw: 5_000n * 10n ** 18n }]);
    expect(detectBuys({ ...r, from: OTHER }, W, QUOTES)).toHaveLength(1); // relayer / filler submitted it: the quote payment still proves it
    expect(needsTxValue(r, W, QUOTES)).toBe(false);
  });
  it("native HYPE: needs tx.value > 0 AND the wallet as sender (Uniswap v4 pools emit no WHYPE log)", () => {
    const r = receipt([transfer(T, POOL, W, 1_000n)]);
    expect(needsTxValue(r, W, QUOTES)).toBe(true);
    expect(detectBuys(r, W, QUOTES, 10n ** 16n)).toEqual([{ token: T, amountRaw: 1_000n }]);
    expect(detectBuys(r, W, QUOTES, 0n)).toEqual([]);
    expect(detectBuys(r, W, QUOTES)).toEqual([]); // value unknown = not paid
    expect(detectBuys({ ...r, from: OTHER }, W, QUOTES, 10n ** 16n)).toEqual([]); // someone else's HYPE
    expect(needsTxValue({ ...r, from: OTHER }, W, QUOTES)).toBe(false);
  });
  it("net amounts over the whole receipt: router hops and refunds", () => {
    const r = receipt([
      transfer(WHYPE, W, POOL, 10n ** 18n), transfer(WHYPE, POOL, W, 10n ** 17n), // refund of the unused part
      transfer(T, POOL, OTHER, 900n), transfer(T, OTHER, W, 900n), transfer(T, W, POOL, 100n), // token passes a router, fee leg back out
    ]);
    expect(netTokenDeltas(r, W).get(WHYPE)).toBe(-(9n * 10n ** 17n));
    expect(detectBuys(r, W, QUOTES)).toEqual([{ token: T, amountRaw: 800n }]);
  });
  it("not a buy: airdrop, transfer from a friend, failed tx, a sale, wrapping ETH, a quote token received", () => {
    expect(detectBuys(receipt([transfer(T, POOL, W, 5n)], { from: OTHER }), W, QUOTES, 0n)).toEqual([]);
    expect(detectBuys(receipt([transfer(T, OTHER, W, 5n)]), W, QUOTES)).toEqual([]);
    expect(detectBuys(receipt([transfer(USDC, W, POOL, 9n), transfer(T, POOL, W, 5n)], { status: "reverted" }), W, QUOTES)).toEqual([]);
    expect(detectBuys(receipt([transfer(T, W, POOL, 5n), transfer(USDC, POOL, W, 9n)]), W, QUOTES)).toEqual([]);
    expect(detectBuys(receipt([transfer(WHYPE, POOL, W, 10n ** 18n)]), W, QUOTES, 10n ** 18n)).toEqual([]);
    expect(receiptSucceeded({ status: "0x1" })).toBe(true);
    expect(receiptSucceeded({ status: "0x0" })).toBe(false);
  });
  it("only ERC-20 logs count: NFT transfers (4 topics), other events and malformed data are ignored", () => {
    const nft = { address: T, topics: [TRANSFER_TOPIC, topic(POOL), topic(W), amount(7n)], data: "0x" };
    const approval = { address: T, topics: ["0x8c5be1e5ebec7d5bd14f71427d1e84f3dd0314c0f7b2291e5b200ac8c7c3b925", topic(POOL), topic(W)], data: amount(5n) };
    const short = { address: T, topics: [TRANSFER_TOPIC, topic(POOL), topic(W)], data: "0x05" };
    expect(detectBuys(receipt([transfer(USDC, W, POOL, 9n), nft, approval, short]), W, QUOTES)).toEqual([]);
  });
  it("tokens received by someone else in the same transaction are ignored; addresses compare case-insensitively", () => {
    const r = receipt([transfer(USDC, W, POOL, 9n), transfer(T, POOL, OTHER, 5n)]);
    expect(detectBuys(r, W, QUOTES)).toEqual([]);
    const mixed = receipt([transfer(toChecksum(USDC), W, POOL, 9n), transfer(toChecksum(T), POOL, W, 5n)], { from: toChecksum(W) });
    expect(detectBuys(mixed, toChecksum(W), QUOTES)).toEqual([{ token: T, amountRaw: 5n }]);
  });
  it("a token-to-token swap without a quote leg is missed (documented limit)", () => {
    expect(detectBuys(receipt([transfer(OTHER, W, POOL, 9n), transfer(T, POOL, W, 5n)]), W, QUOTES, 0n)).toEqual([]);
  });
});

describe("buyToCallout", () => {
  it("ref = txHash:token in lowercase; amount in token units", () => {
    const postedAt = new Date("2026-11-14T11:50:00Z");
    const hash = "0x" + "AB".repeat(32);
    expect(buyToCallout({ token: toChecksum(T), amountRaw: 5_000n * 10n ** 18n }, { txHash: hash, owner: toChecksum(W), postedAt, decimals: 18 })).toEqual({
      ref: `${hash.toLowerCase()}:${T}`, wallet: W, token: T, postedAt, amount: 5_000,
    });
    expect(buyToCallout({ token: T, amountRaw: 1_500_000n }, { txHash: hash, owner: W, postedAt, decimals: 6 }).amount).toBe(1.5);
    expect(() => buyToCallout({ token: T, amountRaw: 1n }, { txHash: hash, owner: W, postedAt, decimals: -1 })).toThrow(RangeError);
  });
});

describe("pickCandidates (round-robin per linked wallet; Elysium bots make ≈20,000 transfers per hour)", () => {
  const BOT = addr(0x51);
  const HUMAN = addr(0x52);
  const tx = (n: number, ...owners: string[]): CandidateTx => ({ hash: `0x${n.toString(16).padStart(64, "0")}`, block: BigInt(n), owners: new Set(owners) });
  it("a bot-like wallet cannot starve the others: the human's buy is inspected even when it is older", () => {
    const list = [tx(1, HUMAN), ...Array.from({ length: 500 }, (_, i) => tx(1000 + i, BOT))];
    const picked = pickCandidates(list, 100, 10);
    expect(picked.map((c) => c.block)).toContain(1n);
    expect(picked.filter((c) => c.owners.has(BOT))).toHaveLength(10);
    expect(picked[0].block).toBe(1499n); // newest first within the first round
  });
  it("global cap, per-wallet cap, newest first, a shared transaction once", () => {
    const shared = tx(50, BOT, HUMAN);
    const list = [tx(10, HUMAN), tx(20, HUMAN), shared, tx(40, BOT), tx(60, BOT)];
    expect(pickCandidates(list, 100, 1).map((c) => c.block).sort()).toEqual([50n, 60n]); // round 1: BOT → 60, HUMAN → 50 (shared)
    expect(pickCandidates(list, 100, 10)).toHaveLength(5);
    expect(new Set(pickCandidates(list, 100, 10).map((c) => c.hash)).size).toBe(5);
    expect(pickCandidates(list, 2, 10)).toHaveLength(2);
    expect(pickCandidates([], 100, 10)).toEqual([]);
  });
});

describe("real Elysium mainnet receipts (tests/fixtures/rpc/elysium-*.json, captured 2026-12-03)", () => {
  interface Fixture {
    owner: string;
    token: string;
    tx: { hash: string; from: string; value: string };
    receipt: { transactionHash: string; from: string; status: string; logs: { address: string; topics: string[]; data: string }[] };
  }
  const load = (name: string): Fixture => JSON.parse(readFileSync(new URL(`./fixtures/rpc/${name}`, import.meta.url), "utf8")) as Fixture;
  const legsOf = (f: Fixture) => detectBuys(f.receipt, f.owner, QUOTES, needsTxValue(f.receipt, f.owner, QUOTES) ? BigInt(f.tx.value) : undefined);
  const refsOf = (f: Fixture) => legsOf(f).map((l) => buyToCallout(l, { txHash: f.tx.hash, owner: f.owner, postedAt: now, decimals: 18 }).ref);

  it("a buy paid with native HYPE (Uniswap v4, no WHYPE log) is detected only once tx.value is known", () => {
    const f = load("elysium-native.json");
    expect(BigInt(f.tx.value) > 0n).toBe(true);
    expect(f.tx.from).toBe(f.owner);
    expect(needsTxValue(f.receipt, f.owner, QUOTES)).toBe(true);
    expect(detectBuys(f.receipt, f.owner, QUOTES)).toEqual([]); // value unknown = not paid
    expect(legsOf(f).map((l) => l.token)).toEqual([f.token]);
  });
  it("a buy paid with USDC and one paid with KNTQ are detected from the logs alone (no tx.value)", () => {
    for (const name of ["elysium-usdc.json", "elysium-kntq.json"]) {
      const f = load(name);
      expect(BigInt(f.tx.value)).toBe(0n);
      expect(needsTxValue(f.receipt, f.owner, QUOTES)).toBe(false);
      const legs = detectBuys(f.receipt, f.owner, QUOTES);
      expect(legs.map((l) => l.token)).toEqual([f.token]);
      expect(legs[0].amountRaw > 0n).toBe(true);
      expect(QUOTES.has(f.token)).toBe(false);
    }
  });
  it("one valid buy → exactly one UP candidate, and processing the same receipt again gives the same ref (one call)", () => {
    for (const name of ["elysium-native.json", "elysium-usdc.json", "elysium-kntq.json"]) {
      const f = load(name);
      const first = refsOf(f);
      expect(first).toEqual([`${f.tx.hash.toLowerCase()}:${f.token}`]);
      expect(refsOf(f)).toEqual(first); // second run, same ref: existingRefs + calls_source_ref_unique keep one row
      const twice = normalizeCallouts([...first, ...refsOf(f)].map((ref) => c({ ref, wallet: f.owner, token: f.token })));
      expect(twice).toHaveLength(1);
    }
  });
  it("a sell is not a buy (the seller's memecoin went DOWN)", () => {
    const f = load("elysium-sell.json");
    expect(f.tx.from).toBe(f.owner);
    expect(netTokenDeltas(f.receipt, f.owner).get(f.token)! < 0n).toBe(true);
    expect(detectBuys(f.receipt, f.owner, QUOTES, BigInt(f.tx.value))).toEqual([]);
  });
  it("a plain wallet-to-wallet transfer is not a buy (nothing paid)", () => {
    const f = load("elysium-transfer.json");
    expect(f.receipt.logs).toHaveLength(1);
    expect(f.tx.from).not.toBe(f.owner);
    expect(netTokenDeltas(f.receipt, f.owner).get(f.token)! > 0n).toBe(true);
    expect(detectBuys(f.receipt, f.owner, QUOTES, BigInt(f.tx.value))).toEqual([]);
    expect(detectBuys(f.receipt, f.tx.from, QUOTES, BigInt(f.tx.value))).toEqual([]);
  });
  it("nobody else in those transactions is credited with a buy", () => {
    for (const name of ["elysium-native.json", "elysium-usdc.json", "elysium-kntq.json", "elysium-sell.json", "elysium-transfer.json"]) {
      const f = load(name);
      expect(detectBuys(f.receipt, OTHER, QUOTES, BigInt(f.tx.value))).toEqual([]);
    }
  });
});

describe("safeRpcError (the RPC URL may carry an API key and errors are stored where the public can read them)", () => {
  const URL_WITH_KEY = "https://elysium-mainnet.example/v2/SECRETKEY1234567890abcdef";
  it("redacts the URL from viem-style errors, with and without a trailing slash", () => {
    const viemLike = Object.assign(new Error(`HTTP request failed.\n\nStatus: 429\nURL: ${URL_WITH_KEY}\nRequest body: {"method":"eth_getLogs"}`), { shortMessage: "HTTP request failed." });
    const plain = new Error(`fetch failed for ${URL_WITH_KEY}/ after 3 tries`);
    for (const e of [safeRpcError(viemLike, URL_WITH_KEY, "rpc balanceOf"), safeRpcError(plain, `${URL_WITH_KEY}/`, "import rpc"), safeRpcError(plain, URL_WITH_KEY, "import rpc")]) {
      expect(e.message).not.toContain("SECRETKEY");
      expect(e.message).not.toContain("elysium-mainnet.example/v2");
    }
    expect(safeRpcError(viemLike, URL_WITH_KEY, "rpc balanceOf").message).toBe("rpc balanceOf: HTTP request failed.");
    expect(safeRpcError(plain, URL_WITH_KEY, "import rpc").message).toMatch(/^import rpc: fetch failed for \[redacted\]/);
    expect(rpcUrlSecrets(`${URL_WITH_KEY}/`)).toEqual([`${URL_WITH_KEY}/`, URL_WITH_KEY]);
  });
});

describe("mock source", () => {
  it("one valid-token buy per linked wallet per slot, deterministic, never before `since`", () => {
    for (const t of MOCK_CALLOUT_TOKENS) {
      expect(isEvmAddress(t.token)).toBe(true);
      expect(t.token).toBe(t.token.toLowerCase());
    }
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
