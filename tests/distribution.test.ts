import { describe, expect, it } from "vitest";
import { amountFor, buildSnapshot, needsTransfer, payoutTransition, rawAmount, sharePct, sharesSum } from "@/lib/distribution";
import { selectPoolEligible } from "@/lib/antisybil";
import { DAILY_POOL, PAYOUT_MAX_ATTEMPTS, SHARES_PCT } from "@/lib/rules";
import type { WalletAggregate } from "@/types/domain";

const w = (i: number, wrong: number, right = 0): WalletAggregate => ({
  address: `W${String(i).padStart(2, "0")}`, wrong, right, firstCallAt: `2026-11-01T00:00:${String(i).padStart(2, "0")}Z`, longestWrongStreak: 0,
});
// 12 wallets, all ≥ 5 settled, strictly decreasing wrong rate so the order is unambiguous
const twelve = Array.from({ length: 12 }, (_, i) => w(i + 1, 12 - i, i));

describe("shares", () => {
  it("shares sum to 100 and map ranks 1-10", () => {
    expect(sharesSum()).toBe(100);
    expect(SHARES_PCT).toEqual([25, 18, 13, 10, 8, 7, 6, 5, 4, 4]);
    expect(sharePct(1)).toBe(25);
    expect(sharePct(10)).toBe(4);
    expect(sharePct(11)).toBe(0);
    expect(sharePct(0)).toBe(0);
  });
  it("AC5.3 amounts from the daily pool", () => {
    expect(amountFor(1)).toBe(1_250_000);
    expect(amountFor(4)).toBe(500_000);
    expect(amountFor(11)).toBe(0);
    expect(amountFor(1, 1_000_000)).toBe(250_000);
  });
});

describe("buildSnapshot", () => {
  it("takes the top 10 of the eligible wallets and distributes the whole pool", () => {
    const rows = buildSnapshot("2026-11-04", twelve, [], { payoutMode: "dry_run" });
    expect(rows).toHaveLength(10);
    expect(rows.map((r) => r.rank)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(rows[0]).toMatchObject({ address: "W01", share_pct: 25, amount: 1_250_000, payout_status: "dry_run", day: "2026-11-04" });
    expect(rows.reduce((s, r) => s + r.amount, 0)).toBe(DAILY_POOL);
  });
  it("P1: an excluded wallet's slot is filled by the next rank, pool still fully distributed", () => {
    const rows = buildSnapshot("2026-11-04", twelve, [{ address: "W01", reason: "sybil cluster" }], { payoutMode: "dry_run" });
    expect(rows.map((r) => r.address)).toEqual(["W02", "W03", "W04", "W05", "W06", "W07", "W08", "W09", "W10", "W11"]);
    expect(rows[0]).toMatchObject({ rank: 1, share_pct: 25 });
    expect(rows.reduce((s, r) => s + r.amount, 0)).toBe(DAILY_POOL);
    expect(rows.find((r) => r.address === "W01")).toBeUndefined();
  });
  it("wallets below the minimum never enter the snapshot", () => {
    const rows = buildSnapshot("2026-11-04", [w(1, 4), w(2, 5)], [], { payoutMode: "dry_run" });
    expect(rows.map((r) => r.address)).toEqual(["W02"]);
  });
  it("pending in testnet/mainnet, dry_run in dry_run", () => {
    expect(buildSnapshot("d", [w(1, 5)], [], { payoutMode: "testnet" })[0].payout_status).toBe("pending");
    expect(buildSnapshot("d", [w(1, 5)], [], { payoutMode: "dry_run" })[0].payout_status).toBe("dry_run");
  });
  it("is deterministic: the same input yields identical rows (idempotent snapshot)", () => {
    const a = buildSnapshot("2026-11-04", twelve, [], { payoutMode: "dry_run" });
    const b = buildSnapshot("2026-11-04", [...twelve].reverse(), [], { payoutMode: "dry_run" });
    expect(a).toEqual(b);
  });
});

describe("selectPoolEligible (anti-sybil check order)", () => {
  it("reports excluded wallets with the rank they would have had", () => {
    const sel = selectPoolEligible(twelve, [{ address: "W03", reason: "lockstep" }, { address: "W99", reason: "not ranked anyway" }]);
    expect(sel.excluded).toEqual([{ address: "W03", reason: "lockstep", wouldBeRank: 3 }]);
    expect(sel.eligible.map((r) => r.address).slice(0, 4)).toEqual(["W01", "W02", "W04", "W05"]);
    expect(sel.eligible[2].rank).toBe(3);
  });
  it("a wallet below the minimum is neither eligible nor listed as excluded", () => {
    const sel = selectPoolEligible([w(1, 3), w(2, 5)], [{ address: "W01", reason: "x" }]);
    expect(sel.eligible.map((r) => r.address)).toEqual(["W02"]);
    expect(sel.excluded).toEqual([]);
  });
});

describe("rawAmount (decimals from the token contract, never hardcoded)", () => {
  it("AC7.5: amount × 10^decimals as bigint", () => {
    expect(rawAmount(1_250_000, 18)).toBe(1_250_000_000_000_000_000_000_000n);
    expect(rawAmount(1_250_000, 6)).toBe(1_250_000_000_000n);
    expect(rawAmount(1_250_000, 9)).toBe(1_250_000_000_000_000n);
    expect(rawAmount(0.5, 6)).toBe(500_000n);
    expect(rawAmount(0, 6)).toBe(0n);
  });
  it("rejects more fractional digits than the mint supports and bad input", () => {
    expect(() => rawAmount(0.1234567, 6)).toThrow();
    expect(() => rawAmount(-1, 6)).toThrow();
    expect(() => rawAmount(1, 19)).toThrow();
  });
});

describe("payout state machine (ARCHITECTURE §4.10)", () => {
  it("pending → sent → confirmed", () => {
    expect(payoutTransition("pending", "send_ok", 1)).toBe("sent");
    expect(payoutTransition("sent", "confirmed", 1)).toBe("confirmed");
  });
  it("failures and bounded retries", () => {
    expect(payoutTransition("pending", "send_failed", 1)).toBe("failed");
    expect(payoutTransition("sent", "confirm_timeout", 1)).toBe("failed");
    expect(payoutTransition("sent", "reverted", 1)).toBe("failed");
    expect(payoutTransition("sent", "nonce_conflict", 1)).toBe("failed");
    expect(payoutTransition("sent", "rebroadcast", 1)).toBe("sent");
    expect(payoutTransition("failed", "retry", PAYOUT_MAX_ATTEMPTS - 1, "send")).toBe("pending");
    expect(payoutTransition("failed", "retry", 1, "reverted")).toBe("pending");
    expect(() => payoutTransition("failed", "retry", PAYOUT_MAX_ATTEMPTS, "send")).toThrow();
    expect(() => payoutTransition("failed", "retry", 0, "timeout")).toThrow();
    expect(() => payoutTransition("failed", "retry", 0, "nonce_conflict")).toThrow();
    expect(() => payoutTransition("failed", "retry", 0)).toThrow();
  });
  it("AC7.1: confirmed and dry_run are terminal; sent is never re-sent", () => {
    expect(() => payoutTransition("confirmed", "send_ok", 0)).toThrow();
    expect(() => payoutTransition("dry_run", "send_ok", 0)).toThrow();
    expect(() => payoutTransition("sent", "send_ok", 0)).toThrow();
    expect(needsTransfer("pending")).toBe(true);
    for (const s of ["sent", "confirmed", "failed", "dry_run"] as const) expect(needsTransfer(s)).toBe(false);
  });
});
