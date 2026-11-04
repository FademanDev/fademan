import { describe, expect, it } from "vitest";
import { buildTicket, formatMc } from "@/lib/ticket";

describe("ticket", () => {
  it("matches the template preview format", () => {
    expect(buildTicket({ symbol: "SOL", direction: "up", confidence: 80, thesis: "", result: "open" })).toBe(
      [
        "FADEMAN CALL TICKET", "-------------------", "TOKEN ...... SOL", "CALL ....... ▲ UP", "CONFIDENCE . 80%",
        "WINDOW ..... 24h", "THESIS ..... —", "STATUS ..... OPEN", "", "FADEMAN SAYS: ▼ DOWN",
      ].join("\n"),
    );
  });
  it("adds MC AT CALL and SETTLES once saved; DOWN flips FADEMAN SAYS; excluded status", () => {
    const t = buildTicket({ symbol: "BONK", direction: "down", confidence: 55, thesis: "Cup. Or handle.", result: "excluded", mcStart: 1_230_000, settlesAt: "2026-11-05T14:02:00.000Z" });
    expect(t).toContain("CALL ....... ▼ DOWN");
    expect(t).toContain("THESIS ..... Cup. Or handle.");
    expect(t).toContain("MC AT CALL . $1.23M");
    expect(t).toContain("SETTLES .... 2026-11-05 14:02 UTC");
    expect(t).toContain("STATUS ..... EXCLUDED");
    expect(t.endsWith("FADEMAN SAYS: ▲ UP")).toBe(true);
  });
  it("formatMc", () => {
    expect(formatMc(48_200)).toBe("$48.2K");
    expect(formatMc(2_500_000_000)).toBe("$2.50B");
    expect(formatMc(999)).toBe("$999");
  });
});
