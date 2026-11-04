import { describe, expect, it } from "vitest";
import {
  crowdAccuracy, gaugeTone, longestWrongStreak, mostFadedToken, mostWrongAbout,
  shareText, shareUrl, verdictFor, wrongRate, wrongScore,
} from "@/lib/score";

describe("wrongRate / wrongScore (brief formula)", () => {
  it("AC4.1: 46 settled, 39 wrong → 84.8%, score 86 (not the template's demo 87)", () => {
    expect(wrongRate(39, 7)).toBeCloseTo(0.8478, 4);
    expect(wrongScore(39, 7)).toBe(86);
  });
  it("AC4.2: 1 wrong, 0 right → 100% but score 90", () => {
    expect(wrongRate(1, 0)).toBe(1);
    expect(wrongScore(1, 0)).toBe(90);
  });
  it("sample weight caps at 50 settled", () => {
    expect(wrongScore(50, 0)).toBe(100);
    expect(wrongScore(60, 0)).toBe(100);
    expect(wrongScore(0, 50)).toBe(10);
  });
  it("nothing settled → null, never 0", () => {
    expect(wrongRate(0, 0)).toBeNull();
    expect(wrongScore(0, 0)).toBeNull();
  });
});

describe("verdict bands (template lines 678-683)", () => {
  it.each([
    [0.8, "inverse", "paper"], [0.999, "inverse", "paper"],
    [0.79, "contrarian", "confident"], [0.6, "contrarian", "confident"],
    [0.59, "coinflip", "waiting"], [0.4, "coinflip", "waiting"],
    [0.39, "competent", "analyst"], [0, "competent", "analyst"],
  ])("rate %f → %s / %s", (rate, key, pose) => {
    const v = verdictFor(rate as number);
    expect(v.key).toBe(key);
    expect(v.pose).toBe(pose);
  });
  it("verdict copy is verbatim", () => {
    expect(verdictFor(0.9).title).toBe("Certified Inverse Indicator");
    expect(verdictFor(0.9).line).toBe("The desk fades you by default. Please never change.");
    expect(verdictFor(0.1).line).toBe("You are right too often for this building. Security has been notified.");
  });
  it("gauge tone thresholds (template line 704)", () => {
    expect(gaugeTone(60)).toBe("wrong");
    expect(gaugeTone(59)).toBe("brass");
    expect(gaugeTone(40)).toBe("brass");
    expect(gaugeTone(39)).toBe("right");
  });
});

describe("share text (template line 706)", () => {
  it("matches the template string exactly", () => {
    expect(shareText(86, "Certified Inverse Indicator", 0.8478)).toBe(
      'Fademan gave me a Wrong Score of 86/100: "Certified Inverse Indicator". 85% of my calls settled wrong. Fade me accordingly.',
    );
    expect(shareUrl(86, "Certified Inverse Indicator", 0.8478)).toMatch(/^https:\/\/x\.com\/intent\/tweet\?text=Fademan%20gave/);
  });
});

describe("streak / most wrong about", () => {
  const t = (i: number) => `2026-11-0${1 + Math.floor(i / 9)}T0${i % 9}:00:00.000Z`;
  it("longest wrong streak is computed in settled_at order even if input is shuffled", () => {
    const seq = ["wrong", "wrong", "right", "wrong", "wrong", "wrong", "right"] as const;
    const calls = seq.map((result, i) => ({ result, settledAt: t(i) }));
    const shuffled = [calls[5], calls[0], calls[3], calls[6], calls[1], calls[4], calls[2]];
    expect(longestWrongStreak(shuffled)).toBe(3);
    expect(longestWrongStreak([])).toBe(0);
    expect(longestWrongStreak([{ result: "right", settledAt: t(0) }])).toBe(0);
  });
  it("most wrong about: most wrong calls, then higher rate, then most recent", () => {
    const calls = [
      { symbol: "BONK", result: "wrong", settledAt: t(0) },
      { symbol: "BONK", result: "wrong", settledAt: t(1) },
      { symbol: "BONK", result: "right", settledAt: t(2) },
      { symbol: "WIF", result: "wrong", settledAt: t(3) },
      { symbol: "WIF", result: "wrong", settledAt: t(4) },
      { symbol: "SOL", result: "right", settledAt: t(5) },
    ] as const;
    // BONK 2/3 vs WIF 2/2 → WIF (higher rate)
    expect(mostWrongAbout([...calls])).toBe("WIF");
    expect(mostWrongAbout([{ symbol: "SOL", result: "right", settledAt: t(0) }])).toBeNull();
    expect(mostWrongAbout([])).toBeNull();
  });
});

describe("crowd accuracy / most faded", () => {
  it("accuracy = right / (right + wrong), null when empty", () => {
    expect(crowdAccuracy(386, 614)).toBeCloseTo(0.386, 3);
    expect(crowdAccuracy(0, 0)).toBeNull();
  });
  it("most faded token needs the minimum number of calls", () => {
    const calls = [
      { symbol: "BONK", result: "wrong" }, { symbol: "BONK", result: "wrong" }, { symbol: "BONK", result: "right" },
      { symbol: "WIF", result: "wrong" }, { symbol: "WIF", result: "wrong" },
    ] as const;
    expect(mostFadedToken([...calls], 3)).toEqual({ symbol: "BONK", wrongRate: 2 / 3, settled: 3 });
    expect(mostFadedToken([...calls], 2)?.symbol).toBe("WIF");
    expect(mostFadedToken([], 3)).toBeNull();
  });
});
