import { describe, expect, it } from "vitest";
import { LINK_PUMPFUN_LINES, SIGN_IN_HEADER, STATEMENT, buildLinkMessage, buildMessageFor, buildSignMessage, messageMatches } from "@/lib/auth/message";
import { checkNonce, generateNonce, isNonceFormat, nonceExpiry } from "@/lib/auth/nonce";
import { SIGNATURE_RE, isSignatureFormat, signMessageForTest, verifySignedMessage } from "@/lib/auth/verify";
import { NONCE_TTL_MIN } from "@/lib/rules";
import { keypairFromSeed } from "./helpers/solana";

const me = keypairFromSeed(7);
const other = keypairFromSeed(9);

const input = {
  address: me.address,
  uri: "http://localhost:3000",
  cluster: "devnet",
  nonce: "0123456789abcdef0123456789abcdef",
  issuedAt: "2026-11-04T10:00:00.000Z",
};

describe("sign message (Sign-In-With-Solana style, template 396-403)", () => {
  it("has the template header and statement plus URI and Cluster lines; the address is shown as-is", () => {
    expect(buildSignMessage(input).split("\n")).toEqual([
      "FADEMAN wants you to sign in with your Solana account:",
      me.address,
      "",
      "Sign in to FADEMAN. No transaction, no approval.",
      "",
      "URI: http://localhost:3000",
      "Cluster: devnet",
      "Nonce: 0123456789abcdef0123456789abcdef",
      "Issued at: 2026-11-04T10:00:00.000Z",
    ]);
    expect(SIGN_IN_HEADER).toContain("Solana");
    expect(STATEMENT).toBe("Sign in to FADEMAN. No transaction, no approval.");
  });
  it("server rebuild must match byte-for-byte (another domain, cluster or trailing text is rejected)", () => {
    const msg = buildSignMessage(input);
    expect(messageMatches(input, msg)).toBe(true);
    expect(messageMatches({ ...input, uri: "https://evil.example" }, msg)).toBe(false);
    expect(messageMatches({ ...input, cluster: "mainnet-beta" }, msg)).toBe(false);
    expect(messageMatches(input, `${msg}\nextra`)).toBe(false);
  });
  it("link message uses the template's pump.fun lines (399-400) in the same frame", () => {
    const m = buildLinkMessage(input);
    expect(m.split("\n").slice(3, 5)).toEqual([...LINK_PUMPFUN_LINES]);
    expect(LINK_PUMPFUN_LINES[0]).toBe("Link this wallet's pump.fun callouts to FADEMAN.");
    expect(m).not.toContain(STATEMENT);
    expect(buildMessageFor("link_pumpfun", input)).toBe(m);
    expect(buildMessageFor("login", input)).toBe(buildSignMessage(input));
  });
});

describe("ed25519 verification (tweetnacl + bs58)", () => {
  it("accepts the signer's own signature only", async () => {
    const msg = buildSignMessage(input);
    const sig = signMessageForTest(msg, me.secretKey);
    expect(isSignatureFormat(sig)).toBe(true);
    expect(SIGNATURE_RE.test(sig)).toBe(true);
    expect(await verifySignedMessage(msg, sig, me.address)).toBe(true);
    expect(await verifySignedMessage(msg, sig, other.address)).toBe(false);
    expect(await verifySignedMessage(`${msg} `, sig, me.address)).toBe(false);
    expect(await verifySignedMessage(msg, signMessageForTest(msg, other.secretKey), me.address)).toBe(false);
  });
  it("garbage never throws", async () => {
    expect(await verifySignedMessage("m", "not-a-signature", me.address)).toBe(false);
    expect(await verifySignedMessage("m", "1".repeat(88), "not-an-address")).toBe(false);
    expect(isSignatureFormat("0x" + "ab".repeat(65))).toBe(false);
  });
});

describe("nonce", () => {
  it("is 32 lowercase hex chars", () => {
    const n = generateNonce();
    expect(isNonceFormat(n)).toBe(true);
    expect(n).not.toBe(generateNonce());
    expect(isNonceFormat("XYZ")).toBe(false);
  });
  it("expires after NONCE_TTL_MIN minutes", () => {
    expect(nonceExpiry(new Date("2026-11-04T10:00:00Z")).toISOString()).toBe(`2026-11-04T10:${String(NONCE_TTL_MIN).padStart(2, "0")}:00.000Z`);
  });
  const stored = { nonce: "n", address: me.address, purpose: "login" as const, issuedAt: "2026-11-04T10:00:00.000Z", expiresAt: "2026-11-04T10:10:00.000Z", usedAt: null };
  const at = new Date("2026-11-04T10:05:00Z");
  it("used or expired nonces are rejected; the address compares exactly (base58)", () => {
    expect(checkNonce(stored, { address: me.address }, at)).toBe("ok");
    expect(checkNonce({ ...stored, usedAt: "2026-11-04T10:01:00Z" }, { address: me.address }, at)).toBe("used");
    expect(checkNonce(stored, { address: me.address }, new Date("2026-11-04T10:10:00Z"))).toBe("expired");
    expect(checkNonce(stored, { address: other.address }, at)).toBe("address_mismatch");
    expect(checkNonce(stored, { address: me.address.toLowerCase() }, at)).toBe("address_mismatch");
  });
  it("a login nonce cannot link and a link nonce cannot sign in (purpose pinned)", () => {
    expect(checkNonce(stored, { address: me.address, purpose: "link_pumpfun" }, at)).toBe("purpose_mismatch");
    expect(checkNonce({ ...stored, purpose: "link_pumpfun" }, { address: me.address }, at)).toBe("purpose_mismatch");
    expect(checkNonce({ ...stored, purpose: "link_pumpfun" }, { address: me.address, purpose: "link_pumpfun" }, at)).toBe("ok");
  });
});
