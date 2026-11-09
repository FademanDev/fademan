import { describe, expect, it } from "vitest";
// Official SIWS text builder/parser (installed with the wallet adapter): the reference Phantom's format follows.
import { createSignInMessageText, parseSignInMessageText } from "@solana/wallet-standard-util";
import { LINK_STATEMENT, STATEMENT, buildLinkMessage, buildMessageFor, buildSignMessage, messageMatches, siwsChainId, siwsDomain } from "@/lib/auth/message";
import { checkNonce, generateNonce, isNonceFormat, nonceExpiry } from "@/lib/auth/nonce";
import { SIGNATURE_RE, isSignatureFormat, signMessageForTest, verifySignedMessage } from "@/lib/auth/verify";
import { NONCE_TTL_MIN } from "@/lib/rules";
import { keypairFromSeed } from "./helpers/solana";

const me = keypairFromSeed(7);
const other = keypairFromSeed(9);

const input = {
  address: me.address,
  uri: "https://thefademan.lol",
  cluster: "mainnet-beta",
  nonce: "0123456789abcdef0123456789abcdef",
  issuedAt: "2026-11-04T10:00:00.000Z",
};

describe("sign message: exact Sign-In With Solana format (Phantom hard-blocks anything else)", () => {
  it("equals the official createSignInMessageText output byte for byte", () => {
    const official = createSignInMessageText({
      domain: "thefademan.lol", address: me.address, statement: STATEMENT, uri: "https://thefademan.lol",
      version: "1", chainId: "mainnet", nonce: input.nonce, issuedAt: input.issuedAt,
    });
    expect(buildSignMessage(input)).toBe(official);
    expect(buildLinkMessage(input)).toBe(createSignInMessageText({
      domain: "thefademan.lol", address: me.address, statement: LINK_STATEMENT, uri: "https://thefademan.lol",
      version: "1", chainId: "mainnet", nonce: input.nonce, issuedAt: input.issuedAt,
    }));
  });
  it("parses back with the official SIWS parser (domain, address, chain, nonce)", () => {
    for (const m of [buildSignMessage(input), buildLinkMessage(input), buildSignMessage({ ...input, uri: "http://localhost:3000", cluster: "devnet" })]) {
      const parsed = parseSignInMessageText(m);
      expect(parsed).not.toBeNull();
      expect(parsed?.address).toBe(me.address);
      expect(parsed?.nonce).toBe(input.nonce);
    }
    expect(parseSignInMessageText(buildSignMessage({ ...input, uri: "http://localhost:3000", cluster: "devnet" }))).toMatchObject({ domain: "localhost:3000", chainId: "devnet" });
  });
  it("first line is the bare domain (host[:port]); statements are single ASCII lines", () => {
    expect(siwsDomain("https://thefademan.lol")).toBe("thefademan.lol");
    expect(siwsDomain("http://localhost:3000/")).toBe("localhost:3000");
    expect(siwsChainId("mainnet-beta")).toBe("mainnet");
    expect(siwsChainId("devnet")).toBe("devnet");
    for (const st of [STATEMENT, LINK_STATEMENT]) {
      expect(st).not.toContain("\n");
      expect(/^[\x20-\x7e]+$/.test(st)).toBe(true);
    }
    expect(LINK_STATEMENT).toBe("Link this wallet's pump.fun callouts to FADEMAN. Only callouts posted after this signature count.");
  });
  it("server rebuild must match byte-for-byte (another domain, cluster or trailing text is rejected)", () => {
    const msg = buildSignMessage(input);
    expect(messageMatches(input, msg)).toBe(true);
    expect(messageMatches({ ...input, uri: "https://evil.example" }, msg)).toBe(false);
    expect(messageMatches({ ...input, cluster: "devnet" }, msg)).toBe(false);
    expect(messageMatches(input, `${msg}\nextra`)).toBe(false);
    expect(buildMessageFor("link_pumpfun", input)).toBe(buildLinkMessage(input));
    expect(buildMessageFor("login", input)).toBe(msg);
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
