import { describe, expect, it } from "vitest";
import { isEvmAddress, normalizeAddress, sameAddress, toChecksum, tryNormalizeAddress } from "@/lib/auth/address";

const LOWER = "0xd8da6bf26964af9d7eed9e03e53415d37aa96045";
const CHECK = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";

describe("EVM address helpers", () => {
  it("isEvmAddress accepts any case, rejects base58 / short / missing 0x", () => {
    expect(isEvmAddress(LOWER)).toBe(true);
    expect(isEvmAddress(CHECK)).toBe(true);
    expect(isEvmAddress(LOWER.toUpperCase().replace("0X", "0x"))).toBe(true);
    expect(isEvmAddress("So11111111111111111111111111111111111111112")).toBe(false);
    expect(isEvmAddress("0xd8da6bf26964af9d7eed9e03e53415d37aa9604")).toBe(false);
    expect(isEvmAddress("d8da6bf26964af9d7eed9e03e53415d37aa96045")).toBe(false);
    expect(isEvmAddress(42)).toBe(false);
  });
  it("normalizeAddress lowercases and trims; throws on invalid", () => {
    expect(normalizeAddress(` ${CHECK} `)).toBe(LOWER);
    expect(() => normalizeAddress("0xdead")).toThrow(TypeError);
    expect(tryNormalizeAddress(CHECK)).toBe(LOWER);
    expect(tryNormalizeAddress(42)).toBeNull();
    expect(tryNormalizeAddress(null)).toBeNull();
  });
  it("toChecksum returns the EIP-55 form", () => {
    expect(toChecksum(LOWER)).toBe(CHECK);
    expect(toChecksum(CHECK)).toBe(CHECK);
    expect(() => toChecksum("nope")).toThrow();
  });
  it("sameAddress is case-insensitive", () => {
    expect(sameAddress(LOWER, CHECK)).toBe(true);
    expect(sameAddress(LOWER, "0x000000000000000000000000000000000000dead")).toBe(false);
  });
});
