import { describe, expect, it } from "vitest";
import nacl from "tweetnacl";
import bs58 from "bs58";
import { buildSignMessage, messageMatches, STATEMENTS } from "@/lib/auth/message";
import { checkNonce, generateNonce, isNonceFormat, nonceExpiry } from "@/lib/auth/nonce";
import { isBase58Address, signMessageForTest, verifySignedMessage } from "@/lib/auth/verify";
import { NONCE_TTL_MIN } from "@/lib/rules";

const kp = nacl.sign.keyPair.fromSeed(new Uint8Array(32).fill(7));
const address = bs58.encode(kp.publicKey);
const other = nacl.sign.keyPair.fromSeed(new Uint8Array(32).fill(9));

const input = {
  address,
  purpose: "login" as const,
  uri: "http://localhost:3000",
  nonce: "0123456789abcdef0123456789abcdef",
  issuedAt: "2026-11-04T10:00:00.000Z",
};

describe("sign message", () => {
  it("has the template shape with a URI line (domain bound)", () => {
    const msg = buildSignMessage(input);
    expect(msg.split("\n")).toEqual([
      "FADEMAN wants you to sign in with your Solana account:",
      address,
      "",
      "Sign in to FADEMAN. No transaction, no approval.",
      "",
      "URI: http://localhost:3000",
      "Nonce: 0123456789abcdef0123456789abcdef",
      "Issued at: 2026-11-04T10:00:00.000Z",
    ]);
  });
  it("link statement is the template text verbatim", () => {
    expect(STATEMENTS.link_pumpfun).toBe("Link this wallet's pump.fun callouts to FADEMAN.\nOnly callouts posted after this signature count.");
    expect(buildSignMessage({ ...input, purpose: "link_pumpfun" })).toContain("Only callouts posted after this signature count.\n\nURI:");
  });
  it("server rebuild must match byte-for-byte (AC1.4: another domain is rejected)", () => {
    const msg = buildSignMessage(input);
    expect(messageMatches(input, msg)).toBe(true);
    expect(messageMatches({ ...input, uri: "https://evil.example" }, msg)).toBe(false);
    expect(messageMatches(input, msg + "\nextra")).toBe(false);
  });
});

describe("ed25519 verification (tweetnacl + bs58)", () => {
  const msg = buildSignMessage(input);
  const sig = signMessageForTest(msg, kp.secretKey);
  it("accepts a valid signature from the claimed address", () => {
    expect(verifySignedMessage(msg, sig, address)).toBe(true);
  });
  it("AC1.2: rejects a signature from another key, a tampered message, or garbage", () => {
    expect(verifySignedMessage(msg, sig, bs58.encode(other.publicKey))).toBe(false);
    expect(verifySignedMessage(msg + " ", sig, address)).toBe(false);
    expect(verifySignedMessage(msg, "not-base58-!!!", address)).toBe(false);
    expect(verifySignedMessage(msg, sig, "tooShort")).toBe(false);
    expect(verifySignedMessage(msg, bs58.encode(new Uint8Array(10)), address)).toBe(false);
  });
  it("validates base58 32-byte addresses", () => {
    expect(isBase58Address(address)).toBe(true);
    expect(isBase58Address("So11111111111111111111111111111111111111112")).toBe(true);
    expect(isBase58Address("0x71C7656EC7ab88b098defB751B7401B5f6d8976F")).toBe(false);
    expect(isBase58Address("")).toBe(false);
  });
});

describe("nonce", () => {
  it("generates 32 hex chars from 16 random bytes", () => {
    const n = generateNonce((b) => b.fill(0xab));
    expect(n).toBe("ab".repeat(16));
    expect(isNonceFormat(n)).toBe(true);
    expect(isNonceFormat("ABCD")).toBe(false);
    expect(isNonceFormat(generateNonce())).toBe(true);
  });
  it("expires after NONCE_TTL_MIN minutes", () => {
    expect(nonceExpiry(new Date("2026-11-04T10:00:00Z")).toISOString()).toBe(`2026-11-04T10:${String(NONCE_TTL_MIN).padStart(2, "0")}:00.000Z`);
  });
  const stored = { nonce: "n", address, purpose: "login" as const, issuedAt: "2026-11-04T10:00:00.000Z", expiresAt: "2026-11-04T10:10:00.000Z", usedAt: null };
  it("AC1.1: used or expired nonces are rejected; a nonce is single-use", () => {
    expect(checkNonce(stored, { address, purpose: "login" }, new Date("2026-11-04T10:05:00Z"))).toBe("ok");
    expect(checkNonce({ ...stored, usedAt: "2026-11-04T10:01:00Z" }, { address, purpose: "login" }, new Date("2026-11-04T10:05:00Z"))).toBe("used");
    expect(checkNonce(stored, { address, purpose: "login" }, new Date("2026-11-04T10:10:00Z"))).toBe("expired");
    expect(checkNonce(stored, { address: bs58.encode(other.publicKey), purpose: "login" }, new Date("2026-11-04T10:05:00Z"))).toBe("address_mismatch");
    expect(checkNonce(stored, { address, purpose: "link_pumpfun" }, new Date("2026-11-04T10:05:00Z"))).toBe("purpose_mismatch");
  });
});
