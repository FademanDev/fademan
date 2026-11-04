import { describe, expect, it } from "vitest";
import { parseCallout, parseCalloutList, parseCalloutUrl, PumpfunShapeError } from "@/lib/pumpfun";

const W = "So11111111111111111111111111111111111111112";
const M = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
const T = Date.UTC(2026, 10, 4, 10) / 1000; // 2026-11-04T10:00:00Z in seconds

describe("pump.fun defensive parsing (AC6.4)", () => {
  it("maps common field names and normalises timestamps", () => {
    expect(parseCallout({ id: "c1", creator: W, mint: M, symbol: "BONK", createdAt: "2026-11-04T10:00:00Z" })).toEqual({ id: "c1", creator: W, mint: M, symbol: "BONK", createdAt: "2026-11-04T10:00:00.000Z" });
    expect(parseCallout({ _id: "c2", wallet: W, coinMint: M, created_timestamp: T })?.createdAt).toBe("2026-11-04T10:00:00.000Z");
    expect(parseCallout({ _id: "c3", wallet: W, coinMint: M, timestamp: T * 1000 })?.symbol).toBeNull();
  });
  it("rejects items with missing or non-base58 fields", () => {
    expect(parseCallout({ id: "x", creator: "0xabc", mint: M, createdAt: "2026-11-04T10:00:00Z" })).toBeNull();
    expect(parseCallout({ id: "x", creator: W, createdAt: "2026-11-04T10:00:00Z" })).toBeNull();
    expect(parseCallout(null)).toBeNull();
    expect(parseCallout("str")).toBeNull();
  });
  it("an unknown list shape or one bad item throws, so nothing partial is imported", () => {
    const good = { id: "c1", creator: W, mint: M, createdAt: "2026-11-04T10:00:00Z" };
    expect(parseCalloutList([good])).toHaveLength(1);
    expect(parseCalloutList({ callouts: [good] })).toHaveLength(1);
    expect(parseCalloutList({ data: [good] })).toHaveLength(1);
    expect(() => parseCalloutList({ weird: true })).toThrow(PumpfunShapeError);
    expect(() => parseCalloutList([good, { nope: 1 }])).toThrow(PumpfunShapeError);
  });
  it("parses pasted links only from pump.fun", () => {
    expect(parseCalloutUrl("https://pump.fun/callout/abc123")).toBe("abc123");
    expect(parseCalloutUrl("https://www.pump.fun/callouts/abc-123_x/")).toBe("abc-123_x");
    expect(parseCalloutUrl("https://evil.example/callout/abc123")).toBeNull();
    expect(parseCalloutUrl("https://pump.fun/coin/abc123")).toBeNull();
    expect(parseCalloutUrl("not a url")).toBeNull();
  });
});
