import { describe, expect, it } from "vitest";
import { dayProgress, nextDistributionAt, periodStart, rankOf, rankWallets, snapshotDayFor, startOfUtcWeek, utcDayKey } from "@/lib/ranking";
import type { WalletAggregate } from "@/types/domain";

const w = (address: string, wrong: number, right: number, firstCallAt = "2026-11-01T00:00:00.000Z"): WalletAggregate => ({
  address, wrong, right, firstCallAt, longestWrongStreak: 0,
});

describe("rankWallets", () => {
  it("AC5.1: 4 settled calls not in Today, 5 are", () => {
    const rows = rankWallets([w("A", 4, 0), w("B", 5, 0)], "today");
    expect(rows.map((r) => r.address)).toEqual(["B"]);
  });
  it("AC5.2: ties go to more calls, then the earlier first call", () => {
    const rows = rankWallets(
      [w("A", 5, 0, "2026-11-02T00:00:00Z"), w("B", 7, 0, "2026-11-03T00:00:00Z"), w("C", 5, 0, "2026-11-01T00:00:00Z"), w("D", 9, 1)],
      "today",
    );
    expect(rows.map((r) => [r.rank, r.address])).toEqual([[1, "B"], [2, "C"], [3, "A"], [4, "D"]]);
  });
  it("week/all minimums are 25 and 100", () => {
    expect(rankWallets([w("A", 24, 0), w("B", 25, 0)], "week").map((r) => r.address)).toEqual(["B"]);
    expect(rankWallets([w("A", 99, 0), w("B", 60, 40)], "all").map((r) => r.address)).toEqual(["B"]);
  });
  it("rankOf returns null when unranked", () => {
    const rows = rankWallets([w("A", 5, 0)], "today");
    expect(rankOf(rows, "A")).toBe(1);
    expect(rankOf(rows, "Z")).toBeNull();
  });
});

describe("UTC helpers", () => {
  const now = new Date("2026-11-04T13:05:09.000Z"); // Wednesday
  it("periodStart: today 00:00 UTC, week Monday 00:00 UTC, all null", () => {
    expect(periodStart("today", now)?.toISOString()).toBe("2026-11-04T00:00:00.000Z");
    expect(periodStart("week", now)?.toISOString()).toBe("2026-11-02T00:00:00.000Z");
    expect(periodStart("all", now)).toBeNull();
  });
  it("week starts Monday even on Sunday", () => {
    expect(startOfUtcWeek(new Date("2026-11-08T23:59:59Z")).toISOString()).toBe("2026-11-02T00:00:00.000Z");
    expect(startOfUtcWeek(new Date("2026-11-09T00:00:00Z")).toISOString()).toBe("2026-11-09T00:00:00.000Z");
  });
  it("next distribution is the next 00:00 UTC; snapshot day is yesterday", () => {
    expect(nextDistributionAt(now).toISOString()).toBe("2026-11-05T00:00:00.000Z");
    expect(snapshotDayFor(new Date("2026-11-05T00:05:00Z"))).toBe("2026-11-04");
    expect(utcDayKey(now)).toBe("2026-11-04");
  });
  it("day progress is a fraction of the UTC day", () => {
    expect(dayProgress(new Date("2026-11-04T12:00:00Z"))).toBeCloseTo(0.5, 6);
    expect(dayProgress(new Date("2026-11-04T00:00:00Z"))).toBe(0);
  });
});
