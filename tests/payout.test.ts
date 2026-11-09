import { describe, expect, it } from "vitest";
import { errorText, PayoutRaceError, processPending, processSent, retryUpdate, type PayoutChain, type PayoutContext, type PayoutRow, type PayoutUpdate, type SignatureState } from "@/lib/payout";
import { rawAmount } from "@/lib/distribution";
import { PAYOUT_MAX_ATTEMPTS } from "@/lib/rules";
import type { PayoutStatus } from "@/types/domain";
import { addr } from "./helpers/solana";

const MINT = addr(21);
const WINNER = addr(22);
const DISPENSER = addr(23);
const SIG = "5".repeat(87);
const RAW = "AQID"; // base64 placeholder
const LVBH = 1_000;
const NOW = new Date("2026-11-05T00:05:00Z");

const row = (over: Partial<PayoutRow> = {}): PayoutRow => ({
  day: "2026-11-04", address: WINNER, amount: 1_250_000, payout_status: "pending", tx_hash: null, tx_raw: null,
  last_valid_block_height: null, sent_at: null, attempts: 0, fail_kind: null, ...over,
});
const sentRow = (over: Partial<PayoutRow> = {}): PayoutRow =>
  row({ payout_status: "sent", tx_hash: SIG, tx_raw: RAW, last_valid_block_height: LVBH, sent_at: NOW.toISOString(), attempts: 1, ...over });

interface Fake extends PayoutChain { log: string[] }
const fakeChain = (opts: { statuses?: SignatureState[]; height?: number; signFails?: boolean; broadcastFails?: boolean } = {}): Fake => {
  const log: string[] = [];
  const statuses = [...(opts.statuses ?? ["success"])];
  return {
    log,
    dispenser: DISPENSER,
    getMintDecimals: async () => 6,
    signTransfer: async ({ amountRaw, to }) => {
      if (opts.signFails) throw new Error("dispenser has no SOL for fees");
      log.push(`sign:${to}:${amountRaw}`);
      return { signature: SIG, raw: RAW, lastValidBlockHeight: LVBH };
    },
    broadcast: async (raw) => {
      log.push(`broadcast:${raw}`);
      if (opts.broadcastFails) throw new Error("node is behind");
      return SIG;
    },
    getStatus: async () => {
      const s = statuses.length > 1 ? (statuses.shift() as SignatureState) : statuses[0];
      log.push(`status:${s}`);
      return s;
    },
    getBlockHeight: async () => {
      log.push(`height:${opts.height ?? 0}`);
      return opts.height ?? 0;
    },
  };
};
const ctxOf = (chain: Fake, persistOk: boolean = true) => {
  const persisted: Array<{ from: PayoutStatus; update: PayoutUpdate }> = [];
  const ctx: PayoutContext = {
    mint: MINT, now: NOW,
    persist: async (update, from) => {
      chain.log.push(`persist:${from}->${update.payout_status}`);
      persisted.push({ from, update });
      return persistOk;
    },
  };
  return { ctx, persisted };
};

describe("processPending: sign → persist sent → broadcast", () => {
  it("persists `sent` with signature, raw and expiry BEFORE broadcasting; amount scaled by mint decimals", async () => {
    const chain = fakeChain();
    const { ctx, persisted } = ctxOf(chain);
    const u = await processPending(row(), chain, ctx);
    expect(chain.log).toEqual([`sign:${WINNER}:${rawAmount(1_250_000, 6)}`, "persist:pending->sent", `broadcast:${RAW}`]);
    expect(u).toMatchObject({ payout_status: "sent", tx_hash: SIG, tx_raw: RAW, last_valid_block_height: LVBH, attempts: 1 });
    expect(persisted).toHaveLength(1);
  });
  it("a signing failure is `failed/send` with nothing on chain", async () => {
    const chain = fakeChain({ signFails: true });
    const { ctx } = ctxOf(chain);
    const u = await processPending(row(), chain, ctx);
    expect(u).toMatchObject({ payout_status: "failed", fail_kind: "send", attempts: 1 });
    expect(chain.log.some((l) => l.startsWith("broadcast"))).toBe(false);
  });
  it("a broadcast failure keeps the row `sent` (the same raw is retried or expires), never a new transaction", async () => {
    const chain = fakeChain({ broadcastFails: true });
    const { ctx } = ctxOf(chain);
    const u = await processPending(row(), chain, ctx);
    expect(u.payout_status).toBe("sent");
    expect(u).toMatchObject({ last_error: expect.stringContaining("broadcast") });
  });
  it("losing the race to persist `sent` aborts before broadcasting", async () => {
    const chain = fakeChain();
    const { ctx } = ctxOf(chain, false);
    await expect(processPending(row(), chain, ctx)).rejects.toBeInstanceOf(PayoutRaceError);
    expect(chain.log.some((l) => l.startsWith("broadcast"))).toBe(false);
  });
  it("only pending rows", async () => {
    const chain = fakeChain();
    await expect(processPending(sentRow(), chain, ctxOf(chain).ctx)).rejects.toThrow();
  });
});

describe("processSent: confirm, fail, re-broadcast the identical raw, or expire", () => {
  it("confirmed/finalized without error → confirmed", async () => {
    const chain = fakeChain({ statuses: ["success"] });
    const u = await processSent(sentRow(), chain, ctxOf(chain).ctx);
    expect(u).toMatchObject({ payout_status: "confirmed", paid_at: NOW.toISOString() });
  });
  it("landed with an error → failed/reverted", async () => {
    const chain = fakeChain({ statuses: ["failed"] });
    expect(await processSent(sentRow(), chain, ctxOf(chain).ctx)).toMatchObject({ payout_status: "failed", fail_kind: "reverted" });
  });
  it("seen but not confirmed → wait (null), nothing persisted", async () => {
    const chain = fakeChain({ statuses: ["pending"] });
    const { ctx, persisted } = ctxOf(chain);
    expect(await processSent(sentRow(), chain, ctx)).toBeNull();
    expect(persisted).toHaveLength(0);
  });
  it("NEVER PAID TWICE: unknown signature while the blockhash is valid → re-broadcast the SAME raw, no new signature", async () => {
    const chain = fakeChain({ statuses: ["not_found"], height: LVBH });
    expect(await processSent(sentRow(), chain, ctxOf(chain).ctx)).toBeNull();
    expect(chain.log).toEqual(["status:not_found", `height:${LVBH}`, `broadcast:${RAW}`]);
    expect(chain.log.some((l) => l.startsWith("sign:"))).toBe(false);
  });
  it("past lastValidBlockHeight and still unknown after a second look → failed/expired (provably not on chain)", async () => {
    const chain = fakeChain({ statuses: ["not_found", "not_found"], height: LVBH + 1 });
    const u = await processSent(sentRow(), chain, ctxOf(chain).ctx);
    expect(u).toMatchObject({ payout_status: "failed", fail_kind: "expired" });
    expect(chain.log.filter((l) => l.startsWith("status:"))).toHaveLength(2);
  });
  it("past expiry but the second look finds it → confirmed (status lag is not an expiry)", async () => {
    const chain = fakeChain({ statuses: ["not_found", "success"], height: LVBH + 50 });
    expect(await processSent(sentRow(), chain, ctxOf(chain).ctx)).toMatchObject({ payout_status: "confirmed" });
  });
  it("requires a complete sent row", async () => {
    const chain = fakeChain();
    await expect(processSent(sentRow({ tx_raw: null }), chain, ctxOf(chain).ctx)).rejects.toThrow();
  });
});

describe("retryUpdate (00:35 run)", () => {
  it("every Solana fail kind is provably dead → back to pending with the transaction fields cleared", () => {
    for (const kind of ["send", "reverted", "expired"] as const) {
      expect(retryUpdate(row({ payout_status: "failed", fail_kind: kind, attempts: 1 }), PAYOUT_MAX_ATTEMPTS)).toEqual({
        payout_status: "pending", tx_hash: null, tx_raw: null, last_valid_block_height: null, sent_at: null, fail_kind: null, last_error: null,
      });
    }
  });
  it("stops at PAYOUT_MAX_ATTEMPTS and ignores non-failed rows", () => {
    expect(retryUpdate(row({ payout_status: "failed", fail_kind: "send", attempts: PAYOUT_MAX_ATTEMPTS }), PAYOUT_MAX_ATTEMPTS)).toBeNull();
    expect(retryUpdate(sentRow(), PAYOUT_MAX_ATTEMPTS)).toBeNull();
    expect(retryUpdate(row({ payout_status: "failed", fail_kind: null, attempts: 0 }), PAYOUT_MAX_ATTEMPTS)).toBeNull();
  });
});

describe("errorText redaction", () => {
  it("redacts base58 secret keys, JSON byte arrays, 64-hex strings and JWTs; truncates", () => {
    const secret = "4".repeat(88);
    expect(errorText(new Error(`bad key ${secret}`))).toBe("bad key [redacted]");
    expect(errorText(new Error(`k=[${Array.from({ length: 64 }, () => "12").join(",")}] end`))).toBe("k=[redacted] end");
    expect(errorText(new Error(`hex ${"cd".repeat(32)}`))).toBe("hex [redacted]");
    expect(errorText(new Error("token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2ln end"))).toBe("token [redacted] end");
    expect(errorText(new Error("my-secret-value-123 leaked"), ["my-secret-value-123"])).toBe("[redacted] leaked");
    expect(errorText(new Error("0".repeat(600))).length).toBe(500); // "0" is not base58, so this is truncation only
    expect(errorText("plain")).toBe("plain");
  });
});
