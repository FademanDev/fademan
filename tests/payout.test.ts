import { describe, expect, it } from "vitest";
import { processPending, processSent, retryUpdate, type PayoutChain, type PayoutRow } from "@/lib/payout";
import { PAYOUT_CONFIRM_TIMEOUT_MS, PAYOUT_MAX_ATTEMPTS } from "@/lib/rules";

const MINT = "So11111111111111111111111111111111111111112";
const row = (over: Partial<PayoutRow> = {}): PayoutRow => ({
  day: "2026-11-04", address: "W1", amount: 1_250_000, payout_status: "pending", tx_hash: null, sent_at: null, attempts: 0, ...over,
});
const fakeChain = (over: Partial<PayoutChain> = {}): PayoutChain & { sent: bigint[] } => {
  const sent: bigint[] = [];
  return {
    sent,
    getMintDecimals: async () => 9,
    sendTransfer: async ({ amountRaw }) => { sent.push(amountRaw); return "sig" + sent.length; },
    getStatus: async () => "confirmed",
    ...over,
  };
};

describe("payout state machine with a fake chain (no network)", () => {
  it("pending → sent with a real signature, amount scaled by on-chain decimals", async () => {
    const chain = fakeChain();
    const u = await processPending(row(), chain, MINT, new Date("2026-11-05T00:05:00Z"));
    expect(u).toMatchObject({ payout_status: "sent", tx_hash: "sig1", attempts: 1, last_error: null });
    expect(chain.sent).toEqual([1_250_000_000_000_000n]);
  });
  it("AC7.2: send failure → failed with last_error, no tx hash, never 'confirmed'", async () => {
    const chain = fakeChain({ sendTransfer: async () => { throw new Error("insufficient funds"); } });
    const u = await processPending(row(), chain, MINT);
    expect(u).toEqual({ payout_status: "failed", attempts: 1, last_error: "insufficient funds" });
    expect("tx_hash" in u).toBe(false);
  });
  it("redacts key-like strings from stored errors", async () => {
    const leak = "x".repeat(10) + "5".repeat(90);
    const chain = fakeChain({ sendTransfer: async () => { throw new Error(`bad key ${leak}`); } });
    const u = await processPending(row(), chain, MINT);
    expect(u.payout_status).toBe("failed");
    expect((u as { last_error: string }).last_error).not.toContain("5".repeat(90));
  });
  it("sent → confirmed only after on-chain confirmation; pending keeps waiting; timeout → failed", async () => {
    const sentRow = row({ payout_status: "sent", tx_hash: "sig1", sent_at: "2026-11-05T00:05:00.000Z", attempts: 1 });
    expect(await processSent(sentRow, fakeChain(), new Date("2026-11-05T00:05:30Z"))).toMatchObject({ payout_status: "confirmed" });
    expect(await processSent(sentRow, fakeChain({ getStatus: async () => "pending" }), new Date("2026-11-05T00:05:30Z"))).toBeNull();
    const late = new Date(new Date(sentRow.sent_at as string).getTime() + PAYOUT_CONFIRM_TIMEOUT_MS + 1);
    expect(await processSent(sentRow, fakeChain({ getStatus: async () => "pending" }), late)).toMatchObject({ payout_status: "failed" });
    expect(await processSent(sentRow, fakeChain({ getStatus: async () => "failed" }))).toMatchObject({ payout_status: "failed" });
  });
  it("AC7.1: processPending refuses non-pending rows, so a sent/confirmed row is never paid twice", async () => {
    const chain = fakeChain();
    await expect(processPending(row({ payout_status: "sent", tx_hash: "s" }), chain, MINT)).rejects.toThrow();
    await expect(processPending(row({ payout_status: "confirmed", tx_hash: "s" }), chain, MINT)).rejects.toThrow();
    await expect(processPending(row({ payout_status: "dry_run" }), chain, MINT)).rejects.toThrow();
    expect(chain.sent).toEqual([]);
  });
  it("retry: failed → pending while attempts < max", () => {
    expect(retryUpdate(row({ payout_status: "failed", attempts: 1 }), PAYOUT_MAX_ATTEMPTS)).toEqual({ payout_status: "pending", attempts: 1, last_error: null });
    expect(retryUpdate(row({ payout_status: "failed", attempts: PAYOUT_MAX_ATTEMPTS }), PAYOUT_MAX_ATTEMPTS)).toBeNull();
    expect(retryUpdate(row({ payout_status: "pending" }), PAYOUT_MAX_ATTEMPTS)).toBeNull();
  });
});
