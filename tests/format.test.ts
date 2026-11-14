import { describe, expect, it } from "vitest";
import { agoShort, countdown, fmtChange, formatMcShort, settlesIn, shortAddress, utcClock, utcDayTime } from "@/lib/format";

describe("format helpers", () => {
  it("shortAddress 6…4 with EIP-55 checksum; non-addresses pass through", () => {
    expect(shortAddress("0xd8da6bf26964af9d7eed9e03e53415d37aa96045")).toBe("0xd8dA…6045");
    expect(shortAddress("0xD8DA6BF26964AF9D7EED9E03E53415D37AA96045")).toBe("0xd8dA…6045");
    expect(shortAddress("short")).toBe("short");
    expect(shortAddress("7xQpAbCdEfGhIjKlMnOpQrStUvWxYz1234567k3Fa")).toBe("7xQpAbCdEfGhIjKlMnOpQrStUvWxYz1234567k3Fa");
  });
  it("UTC clock, day·time, countdown", () => {
    const d = new Date("2026-11-05T00:41:07Z");
    expect(utcClock(d)).toBe("00:41:07");
    expect(utcDayTime(d)).toBe("5 Nov · 00:41 UTC");
    expect(countdown(new Date("2026-11-05T00:00:00Z"), new Date("2026-11-04T13:05:09Z"))).toBe("10:54:51");
  });
  it("relative times and change", () => {
    const now = new Date("2026-11-04T12:00:00Z");
    expect(agoShort(new Date("2026-11-03T10:00:00Z"), now)).toBe("26h ago");
    expect(agoShort(new Date("2026-11-04T11:57:00Z"), now)).toBe("3m ago");
    expect(settlesIn(new Date("2026-11-05T02:00:00Z"), now)).toBe("Settles in 14h");
    expect(settlesIn(new Date("2026-11-04T11:00:00Z"), now)).toBe("Settling…");
    expect(fmtChange(0.123)).toBe("+12.3%");
    expect(fmtChange(-0.081)).toBe("-8.1%");
    expect(formatMcShort(1_230_000)).toBe("$1.23M");
  });
});
