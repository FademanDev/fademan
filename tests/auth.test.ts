import { describe, expect, it } from "vitest";
import { privateKeyToAccount } from "viem/accounts";
import { LINK_STATEMENT, SIGN_IN_HEADER, STATEMENT, buildLinkMessage, buildMessageFor, buildSignMessage, messageLines, messageMatches } from "@/lib/auth/message";
import { checkNonce, generateNonce, isNonceFormat, nonceExpiry } from "@/lib/auth/nonce";
import { SIGNATURE_RE, isSignatureFormat, signMessageForTest, verifySignedMessage } from "@/lib/auth/verify";
import { NONCE_TTL_MIN } from "@/lib/rules";

const PK = ("0x" + "07".repeat(32)) as `0x${string}`;
const OTHER_PK = ("0x" + "09".repeat(32)) as `0x${string}`;
const account = privateKeyToAccount(PK);
const other = privateKeyToAccount(OTHER_PK);
const address = account.address.toLowerCase();

const input = {
  address,
  uri: "http://localhost:3000",
  chainId: 46630,
  nonce: "0123456789abcdef0123456789abcdef",
  issuedAt: "2026-11-04T10:00:00.000Z",
};

describe("sign message (SIWE-like, Robinhood Chain)", () => {
  it("has the template shape with URI and Chain ID lines; address rendered as EIP-55", () => {
    const msg = buildSignMessage(input);
    expect(msg.split("\n")).toEqual([
      "FADEMAN wants you to sign in with your Robinhood Chain account:",
      account.address, // checksum form
      "",
      "Sign in to FADEMAN. No transaction, no approval.",
      "",
      "URI: http://localhost:3000",
      "Chain ID: 46630",
      "Nonce: 0123456789abcdef0123456789abcdef",
      "Issued at: 2026-11-04T10:00:00.000Z",
    ]);
    expect(SIGN_IN_HEADER).not.toContain("Solana");
    expect(STATEMENT).toBe("Sign in to FADEMAN. No transaction, no approval.");
  });
  it("server rebuild must match byte-for-byte (AC1.4: another domain, chain or trailing text is rejected)", () => {
    const msg = buildSignMessage(input);
    expect(messageMatches(input, msg)).toBe(true);
    expect(messageMatches({ ...input, address: account.address }, msg)).toBe(true); // case-insensitive input
    expect(messageMatches({ ...input, uri: "https://evil.example" }, msg)).toBe(false);
    expect(messageMatches({ ...input, chainId: 4663 }, msg)).toBe(false);
    expect(messageMatches(input, msg + "\nextra")).toBe(false);
  });
});

describe("EIP-191 verification (viem, secp256k1 recovery)", () => {
  const msg = buildSignMessage(input);
  it("accepts a valid signature from the claimed address, any address case", async () => {
    const sig = await signMessageForTest(msg, PK);
    expect(sig).toMatch(SIGNATURE_RE);
    expect(isSignatureFormat(sig)).toBe(true);
    expect(await verifySignedMessage(msg, sig, address)).toBe(true);
    expect(await verifySignedMessage(msg, sig, account.address)).toBe(true);
  });
  it("AC1.2: rejects another key, a tampered message, malformed signatures and non-EVM addresses", async () => {
    const sig = await signMessageForTest(msg, PK);
    expect(await verifySignedMessage(msg, sig, other.address)).toBe(false);
    expect(await verifySignedMessage(msg + " ", sig, address)).toBe(false);
    expect(await verifySignedMessage(msg, "not-hex", address)).toBe(false);
    expect(await verifySignedMessage(msg, "0x" + "00".repeat(64), address)).toBe(false); // 64 bytes, not 65
    expect(await verifySignedMessage(msg, "0x" + "00".repeat(65), address)).toBe(false); // right length, invalid
    expect(await verifySignedMessage(msg, sig, "So11111111111111111111111111111111111111112")).toBe(false);
  });
  it("a throwing verifier yields false, never an exception", async () => {
    const sig = await signMessageForTest(msg, PK);
    expect(await verifySignedMessage(msg, sig, address, async () => { throw new Error("rpc down"); })).toBe(false);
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
  it("AC1.1: used or expired nonces are rejected; a nonce is single-use; address compare is case-insensitive", () => {
    expect(checkNonce(stored, { address }, new Date("2026-11-04T10:05:00Z"))).toBe("ok");
    expect(checkNonce(stored, { address: account.address }, new Date("2026-11-04T10:05:00Z"))).toBe("ok");
    expect(checkNonce({ ...stored, usedAt: "2026-11-04T10:01:00Z" }, { address }, new Date("2026-11-04T10:05:00Z"))).toBe("used");
    expect(checkNonce(stored, { address }, new Date("2026-11-04T10:10:00Z"))).toBe("expired");
    expect(checkNonce(stored, { address: other.address }, new Date("2026-11-04T10:05:00Z"))).toBe("address_mismatch");
    expect(checkNonce({ ...stored, purpose: "link_pumpfun" as unknown as "login" }, { address }, new Date("2026-11-04T10:05:00Z"))).toBe("purpose_mismatch");
  });
  it("a login nonce cannot link callouts and a link nonce cannot sign in (purpose pinned)", () => {
    const at = new Date("2026-11-04T10:05:00Z");
    expect(checkNonce(stored, { address, purpose: "link_onchain" }, at)).toBe("purpose_mismatch");
    expect(checkNonce({ ...stored, purpose: "link_onchain" }, { address }, at)).toBe("purpose_mismatch");
    expect(checkNonce({ ...stored, purpose: "link_onchain" }, { address, purpose: "link_onchain" }, at)).toBe("ok");
  });
});

describe("link_onchain message (owner-approved copy 2026-11-14)", () => {
  const input = { address, uri: "https://fademan.example", chainId: 4663, nonce: "ab".repeat(16), issuedAt: "2026-11-09T10:00:00.000Z" };
  it("same frame as sign-in with the link statement instead of the login statement", () => {
    const m = buildLinkMessage(input);
    expect(m.split("\n")).toEqual([
      SIGN_IN_HEADER, account.address, "", LINK_STATEMENT, "",
      "URI: https://fademan.example", "Chain ID: 4663", `Nonce: ${input.nonce}`, "Issued at: 2026-11-09T10:00:00.000Z",
    ]);
    expect(m).not.toContain(STATEMENT);
    expect(buildMessageFor("link_onchain", input)).toBe(m);
    expect(buildMessageFor("login", input)).toBe(buildSignMessage(input));
  });
  it("is one line of plain ASCII about buys, and the UI preview uses the same frame as the signed message", () => {
    expect(LINK_STATEMENT).toBe("Count this wallet's buys on Robinhood Chain as UP calls on FADEMAN. Only buys after this signature count.");
    expect(/^[\x20-\x7e]+$/.test(LINK_STATEMENT)).toBe(true);
    const m = buildLinkMessage(input);
    expect(messageLines(LINK_STATEMENT, { address: account.address, uri: input.uri, chainId: "4663", nonce: input.nonce, issuedAt: input.issuedAt }).join("\n")).toBe(m);
    expect(m.split("\n")).toHaveLength(9);
  });
  it("a signed link message verifies for the same wallet only", async () => {
    const m = buildLinkMessage(input);
    const sig = await signMessageForTest(m, PK);
    expect(await verifySignedMessage(m, sig, address)).toBe(true);
    expect(await verifySignedMessage(m, sig, other.address.toLowerCase())).toBe(false);
  });
});
