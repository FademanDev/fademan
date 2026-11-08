import { describe, expect, it } from "vitest";
import { countUpDuration, countUpValue, easeOutCubic, quantize } from "@/lib/count-up";

describe("easeOutCubic", () => {
  it("hits the ends and clamps", () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutCubic(0.5)).toBeCloseTo(0.875, 10);
    expect(easeOutCubic(-1)).toBe(0);
    expect(easeOutCubic(2)).toBe(1);
  });
  it("is monotonic on [0, 1]", () => {
    let prev = -1;
    for (let i = 0; i <= 100; i++) {
      const v = easeOutCubic(i / 100);
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
  });
});

describe("countUpValue", () => {
  it("returns from before the start and exactly to after the end", () => {
    expect(countUpValue({ from: 0, to: 63.7, elapsed: -5, duration: 800 })).toBe(0);
    expect(countUpValue({ from: 0, to: 63.7, elapsed: 0, duration: 800 })).toBe(0);
    expect(countUpValue({ from: 0, to: 63.7, elapsed: 800, duration: 800 })).toBe(63.7);
    expect(countUpValue({ from: 0, to: 63.7, elapsed: 9000, duration: 800 })).toBe(63.7);
  });
  it("jumps to the target when the duration is zero or negative", () => {
    expect(countUpValue({ from: 10, to: 20, elapsed: 0, duration: 0 })).toBe(20);
    expect(countUpValue({ from: 10, to: 20, elapsed: 0, duration: -1 })).toBe(20);
  });
  it("sits strictly between the ends midway, increasing or decreasing", () => {
    const up = countUpValue({ from: 0, to: 100, elapsed: 400, duration: 800 });
    expect(up).toBeGreaterThan(0);
    expect(up).toBeLessThan(100);
    const down = countUpValue({ from: 100, to: 40, elapsed: 400, duration: 800 });
    expect(down).toBeLessThan(100);
    expect(down).toBeGreaterThan(40);
  });
  it("respects a custom easing", () => {
    expect(countUpValue({ from: 0, to: 100, elapsed: 400, duration: 800, ease: (t) => t })).toBe(50);
  });
});

describe("countUpDuration", () => {
  it("is zero when nothing changes and clamped otherwise", () => {
    expect(countUpDuration(5, 5)).toBe(0);
    expect(countUpDuration(0, 1)).toBeCloseTo(600 + 80 * Math.log10(2), 6);
    expect(countUpDuration(0, 1e9)).toBe(1200);
    expect(countUpDuration(0, 1, { min: 700, max: 900 })).toBe(700);
    expect(countUpDuration(0, 1e9, { min: 100, max: 200 })).toBe(200);
  });
  it("does not decrease with |Δ| and is symmetric", () => {
    let prev = 0;
    for (const d of [1, 10, 100, 1000, 10000, 100000]) {
      const v = countUpDuration(0, d);
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
    expect(countUpDuration(0, 1234)).toBe(countUpDuration(1234, 0));
  });
});

describe("quantize", () => {
  it("rounds to the requested decimals and is idempotent", () => {
    expect(quantize(47.26, 0)).toBe(47);
    expect(quantize(47.26, 1)).toBe(47.3);
    expect(quantize(47.3, 1)).toBe(47.3);
    expect(quantize(quantize(12.3456, 2), 2)).toBe(12.35);
    expect(quantize(5, -1)).toBe(5);
  });
});

describe("a sampled run", () => {
  it("is monotonic at 16 ms steps and ends exactly on the target", () => {
    const from = 0;
    const to = 12345;
    const duration = countUpDuration(from, to);
    let prev = -Infinity;
    let last = NaN;
    for (let t = 0; t <= duration + 16; t += 16) {
      last = quantize(countUpValue({ from, to, elapsed: t, duration }), 0);
      expect(last).toBeGreaterThanOrEqual(prev);
      prev = last;
    }
    expect(last).toBe(12345);
  });
});
