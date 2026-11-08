import { describe, expect, it } from "vitest";
import type { Address, Hex } from "viem";
import { errorText, isNonceConsumed, PayoutRaceError, processPending, processSent, retryUpdate, type PayoutChain, type PayoutContext, type PayoutRow, type PayoutUpdate } from "@/lib/payout";
import { rawAmount } from "@/lib/distribution";
import { PAYOUT_CONFIRM_TIMEOUT_MS, PAYOUT_MAX_ATTEMPTS } from "@/lib/rules";
import type { PayoutStatus } from "@/types/domain";

const TOKEN = "0x1111111111111111111111111111111111111111" as Address;
const WINNER = "0x2222222222222222222222222222222222222222" as Address;
const DISPENSER = "0x3333333333333333333333333333333333333333" as Address;
const HASH = ("0x" + "ab".repeat(32)) as Hex;
const RAW = "0x02f8aa" as Hex;
const NOW = new Date("2026-11-05T00:05:00Z");

const row = (over: Partial<PayoutRow> = {}): PayoutRow => ({
  day: "2026-11-04", address: WINNER, amount: 1_250_000, payout_status: "pending", tx_hash: null, tx_nonce: null, tx_from: null, tx_raw: null,
  sent_at: null, attempts: 0, fail_kind: null, ...over,
});
const sentRow = (over: Partial<PayoutRow> = {}): PayoutRow =>
  row({ payout_status: "sent", tx_hash: HASH, tx_raw: RAW, tx_nonce: 7, tx_from: DISPENSER, sent_at: NOW.toISOString(), attempts: 1, ...over });

interface Fake extends PayoutChain { log: string[] }
const fakeChain = (over: Partial<PayoutChain> = {}, opts: { latest?: number; pendingNonce?: number; receipt?: "success" | "reverted" | "pending" } = {}): Fake => {
  const log: string[] = [];
  const chain: Fake = {
    log,
    dispenser: DISPENSER,
    getDecimals: async () => 18,
    getNonce: async (tag) => (tag === "pending" ? (opts.pendingNonce ?? 7) : (opts.latest ?? 7)),
    signTransfer: async ({ nonce, amountRaw }) => { log.push(`sign:${nonce}:${amountRaw}`); return { hash: HASH, raw: RAW }; },
    broadcast: async (raw) => { log.push(`broadcast:${raw}`); return HASH; },
    getReceipt: async () => opts.receipt ?? "success",
    ...over,
  };
  return chain;
};
const ctxOf = (chain: Fake, persistOk: boolean | ((u: PayoutUpdate, from: PayoutStatus) => boolean) = true, now = NOW) => {
  const persisted: Array<{ from: PayoutStatus; update: PayoutUpdate }> = [];
  const ctx: PayoutContext = {
    token: TOKEN, now,
    persist: async (update, from) => {
      chain.log.push(`persist:${from}->${update.payout_status}`);
      persisted.push({ from, update });
      return typeof persistOk === "function" ? persistOk(update, from) : persistOk;
    },
  };
  return { ctx, persisted };
};

describe("processPending: reserve → sign → persist sent → broadcast", () => {
  it("persists the nonce reservation first and `sent` BEFORE broadcasting; amount scaled by contract decimals", async () => {
    const chain = fakeChain();
    const { ctx, persisted } = ctxOf(chain);
    const u = await processPending(row(), chain, ctx);
    expect(chain.log).toEqual([
      "persist:pending->pending",
      `sign:7:${rawAmount(1_250_000, 18)}`,
      "persist:pending->sent",
      `broadcast:${RAW}`,
    ]);
    expect(persisted[0].update).toEqual({ payout_status: "pending", tx_nonce: 7, tx_from: DISPENSER, last_error: null });
    expect(u).toEqual({ payout_status: "sent", tx_hash: HASH, tx_raw: RAW, tx_nonce: 7, tx_from: DISPENSER, sent_at: NOW.toISOString(), attempts: 1, last_error: null, fail_kind: null });
  });
  it("decimals come from the chain (6 vs 18 scale differently)", async () => {
    const chain = fakeChain({ getDecimals: async () => 6 });
    await processPending(row(), chain, ctxOf(chain).ctx);
    expect(chain.log[1]).toBe(`sign:7:${rawAmount(1_250_000, 6)}`);
  });
  it("AC7.2: signing failure → failed/send, nothing broadcast, no `sent` persisted, nonce kept", async () => {
    const chain = fakeChain({ signTransfer: async () => { throw new Error("insufficient funds for gas"); } });
    const { ctx, persisted } = ctxOf(chain);
    const u = await processPending(row(), chain, ctx);
    expect(u).toEqual({ payout_status: "failed", fail_kind: "send", attempts: 1, last_error: "insufficient funds for gas" });
    expect(chain.log.some((l) => l.startsWith("broadcast"))).toBe(false);
    expect(persisted.map((p) => p.update.payout_status)).toEqual(["pending", "failed"]);
  });
  it("broadcast failure keeps the row `sent` (same hash) with a broadcast note; the next run re-broadcasts the SAME raw without re-signing", async () => {
    const chain = fakeChain({ broadcast: async () => { throw new Error("relay down"); } });
    const u = await processPending(row(), chain, ctxOf(chain).ctx);
    expect(u).toMatchObject({ payout_status: "sent", tx_hash: HASH, last_error: "broadcast: relay down" });
    // next run, still pending on-chain and past the timeout
    const chain2 = fakeChain({}, { receipt: "pending", latest: 7 });
    const late = new Date(NOW.getTime() + PAYOUT_CONFIRM_TIMEOUT_MS + 1);
    const u2 = await processSent(sentRow({ last_error: "broadcast: relay down" } as Partial<PayoutRow>), chain2, ctxOf(chain2, true, late).ctx);
    expect(u2).toMatchObject({ payout_status: "sent", tx_hash: HASH, tx_raw: RAW, tx_nonce: 7, attempts: 2, last_error: "re-broadcast after timeout" });
    expect(chain2.log).toEqual([`broadcast:${RAW}`, "persist:sent->sent"]);
    expect(chain2.log.some((l) => l.startsWith("sign"))).toBe(false);
  });
  it("race: nonce reservation rejected → PayoutRaceError, nothing signed", async () => {
    const chain = fakeChain();
    await expect(processPending(row(), chain, ctxOf(chain, false).ctx)).rejects.toBeInstanceOf(PayoutRaceError);
    expect(chain.log).toEqual(["persist:pending->pending"]);
  });
  it("reserved nonce from a dead run: reused when still free, nonce_conflict when already mined", async () => {
    const free = fakeChain({}, { latest: 7 });
    await processPending(row({ tx_nonce: 7, tx_from: DISPENSER }), free, ctxOf(free).ctx);
    expect(free.log[0]).toMatch(/^sign:7:/); // no reservation persist, no getNonce("pending")
    const burnt = fakeChain({}, { latest: 8 });
    const u = await processPending(row({ tx_nonce: 7, tx_from: DISPENSER }), burnt, ctxOf(burnt).ctx);
    expect(u).toMatchObject({ payout_status: "failed", fail_kind: "nonce_conflict" });
    expect(burnt.log).toEqual(["persist:pending->failed"]);
  });
  it("AC7.1: refuses non-pending rows, so a sent/confirmed row is never paid twice", async () => {
    const chain = fakeChain();
    for (const s of ["sent", "confirmed", "dry_run", "failed"] as const) {
      await expect(processPending(row({ payout_status: s }), chain, ctxOf(chain).ctx)).rejects.toThrow();
    }
    expect(chain.log).toEqual([]);
  });
});

describe("processSent: receipt, burnt nonce, timeout", () => {
  it("success → confirmed with paid_at; reverted → failed/reverted (retryable with a new nonce)", async () => {
    const ok = fakeChain({}, { receipt: "success" });
    expect(await processSent(sentRow(), ok, ctxOf(ok).ctx)).toEqual({ payout_status: "confirmed", paid_at: NOW.toISOString(), last_error: null });
    const rev = fakeChain({}, { receipt: "reverted" });
    expect(await processSent(sentRow(), rev, ctxOf(rev).ctx)).toMatchObject({ payout_status: "failed", fail_kind: "reverted", attempts: 1 });
  });
  it("pending receipt but nonce consumed → re-check once, then nonce_conflict (terminal) or confirmed", async () => {
    const conflict = fakeChain({}, { receipt: "pending", latest: 8 });
    expect(await processSent(sentRow(), conflict, ctxOf(conflict).ctx)).toMatchObject({ payout_status: "failed", fail_kind: "nonce_conflict" });
    let calls = 0;
    const lag = fakeChain({ getReceipt: async () => (++calls === 1 ? "pending" : "success") }, { latest: 8 });
    expect(await processSent(sentRow(), lag, ctxOf(lag).ctx)).toMatchObject({ payout_status: "confirmed" });
  });
  it("pending + nonce free: wait before the timeout; re-broadcast after it while attempts < max; terminal timeout at max", async () => {
    const chain = fakeChain({}, { receipt: "pending", latest: 7 });
    expect(await processSent(sentRow(), chain, ctxOf(chain, true, new Date(NOW.getTime() + 1000)).ctx)).toBeNull();
    expect(chain.log).toEqual([]);
    const late = new Date(NOW.getTime() + PAYOUT_CONFIRM_TIMEOUT_MS + 1);
    const again = await processSent(sentRow({ attempts: PAYOUT_MAX_ATTEMPTS - 1 }), chain, ctxOf(chain, true, late).ctx);
    expect(again).toMatchObject({ payout_status: "sent", attempts: PAYOUT_MAX_ATTEMPTS, tx_hash: HASH });
    const terminal = await processSent(sentRow({ attempts: PAYOUT_MAX_ATTEMPTS }), chain, ctxOf(chain, true, late).ctx);
    expect(terminal).toMatchObject({ payout_status: "failed", fail_kind: "timeout", attempts: PAYOUT_MAX_ATTEMPTS });
    expect(chain.log.filter((l) => l.startsWith("broadcast")).length).toBe(1); // no broadcast on the terminal path
  });
  it("requires the full sent tuple", async () => {
    const chain = fakeChain();
    await expect(processSent(sentRow({ tx_raw: null }), chain, ctxOf(chain).ctx)).rejects.toThrow();
    await expect(processSent(row(), chain, ctxOf(chain).ctx)).rejects.toThrow();
  });
});

describe("retryUpdate (00:35 run)", () => {
  it("send → pending keeping the nonce; reverted → pending with every tx field cleared", () => {
    expect(retryUpdate(row({ payout_status: "failed", fail_kind: "send", attempts: 1, tx_nonce: 7, tx_from: DISPENSER }), PAYOUT_MAX_ATTEMPTS)).toEqual({ payout_status: "pending", fail_kind: null, last_error: null });
    expect(retryUpdate(sentRow({ payout_status: "failed", fail_kind: "reverted" }), PAYOUT_MAX_ATTEMPTS)).toEqual({ payout_status: "pending", tx_nonce: null, tx_hash: null, tx_raw: null, tx_from: null, sent_at: null, fail_kind: null, last_error: null });
  });
  it("timeout and nonce_conflict are terminal; attempts ≥ max never retries; non-failed rows untouched", () => {
    expect(retryUpdate(sentRow({ payout_status: "failed", fail_kind: "timeout" }), PAYOUT_MAX_ATTEMPTS)).toBeNull();
    expect(retryUpdate(sentRow({ payout_status: "failed", fail_kind: "nonce_conflict" }), PAYOUT_MAX_ATTEMPTS)).toBeNull();
    expect(retryUpdate(row({ payout_status: "failed", fail_kind: "send", attempts: PAYOUT_MAX_ATTEMPTS }), PAYOUT_MAX_ATTEMPTS)).toBeNull();
    expect(retryUpdate(row(), PAYOUT_MAX_ATTEMPTS)).toBeNull();
  });
});

describe("errorText redaction", () => {
  const KEY = "0x" + "ab".repeat(32);
  it("redacts 0x/bare 64-hex strings and explicitly passed secrets, prefers viem shortMessage, truncates", () => {
    expect(errorText(new Error(`bad key ${KEY}`))).toBe("bad key [redacted]");
    expect(errorText(new Error(`bare ${"cd".repeat(32)} end`))).toBe("bare [redacted] end");
    expect(errorText(new Error("my-secret-value-1234567890 leaked"), ["my-secret-value-1234567890"])).toBe("[redacted] leaked");
    expect(errorText(new Error(`k=${KEY.slice(2)}`), [KEY])).toBe("k=[redacted]");
    expect(errorText({ shortMessage: "short", message: "long " + "x".repeat(600) })).toBe("short");
    expect(errorText(new Error("y".repeat(600))).length).toBe(500);
    expect(errorText("plain")).toBe("plain");
    // integration session tokens (Axiom auth cookies are JWTs)
    expect(errorText(new Error("refresh failed for eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2ln-_x end"))).toBe("refresh failed for [redacted] end");
  });
  it("isNonceConsumed", () => {
    expect(isNonceConsumed(8, 7)).toBe(true);
    expect(isNonceConsumed(7, 7)).toBe(false);
  });
});
