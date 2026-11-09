import { describe, expect, it } from "vitest";
import { isSolanaAddress, normalizeAddress, sameAddress, tryNormalizeAddress } from "@/lib/auth/address";
import { shortAddress } from "@/lib/format";
import { addr } from "./helpers/solana";

const A = addr(7);

describe("Solana addresses (base58, case-sensitive)", () => {
  it("accepts 32-byte base58 keys only", () => {
    expect(isSolanaAddress(A)).toBe(true);
    expect(isSolanaAddress(` ${A} `)).toBe(true);
    expect(isSolanaAddress("0xD8dA6BF26964aF9D7eEd9e03E53415D37aA96045")).toBe(false);
    expect(isSolanaAddress("0OIl" + A.slice(4))).toBe(false); // 0, O, I, l are not base58
    expect(isSolanaAddress(A.slice(0, 20))).toBe(false);
    expect(isSolanaAddress(123)).toBe(false);
  });
  it("never lowercases: a case change is a different (usually invalid) key", () => {
    expect(normalizeAddress(` ${A}`)).toBe(A);
    expect(tryNormalizeAddress(A)).toBe(A);
    expect(tryNormalizeAddress("nope")).toBeNull();
    expect(sameAddress(A, ` ${A} `)).toBe(true);
    expect(sameAddress(A, A.toLowerCase())).toBe(false);
    expect(() => normalizeAddress("nope")).toThrow();
  });
  it("short form is 4…4 as in the template, other strings pass through", () => {
    expect(shortAddress(A)).toBe(`${A.slice(0, 4)}…${A.slice(-4)}`);
    expect(shortAddress("not an address")).toBe("not an address");
  });
});
