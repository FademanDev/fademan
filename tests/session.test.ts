import { describe, expect, it } from "vitest";
import { createSessionToken, readCookie, serializeCookie, sessionCookieAttrs, verifySessionToken, SESSION_COOKIE } from "@/lib/auth/session";
import { SESSION_TTL_DAYS } from "@/lib/rules";

const secret = "session-secret-0123456789-0123456789";
const addr = "0xd8da6bf26964af9d7eed9e03e53415d37aa96045";
const now = new Date("2026-11-04T10:00:00Z");

describe("session token (HMAC, R3)", () => {
  it("round-trips and binds the wallet address", () => {
    const token = createSessionToken(addr, secret, now);
    const payload = verifySessionToken(token, secret, now);
    expect(payload?.address).toBe(addr);
    expect(payload?.exp).toBe(payload!.iat + SESSION_TTL_DAYS * 86_400);
  });
  it("rejects tampering, a different secret, and expiry (7 days)", () => {
    const token = createSessionToken(addr, secret, now);
    expect(verifySessionToken(token, "other-secret-0123456789-0123456789", now)).toBeNull();
    expect(verifySessionToken(token.slice(0, -2) + "zz", secret, now)).toBeNull();
    const [data] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ address: "0x000000000000000000000000000000000000dead", iat: 1, exp: 9e9 })).toString("base64url");
    expect(verifySessionToken(`${forged}.${token.split(".")[1]}`, secret, now)).toBeNull();
    expect(data.length).toBeGreaterThan(10);
    const later = new Date(now.getTime() + SESSION_TTL_DAYS * 86_400_000);
    expect(verifySessionToken(token, secret, later)).toBeNull();
    expect(verifySessionToken(token, secret, new Date(later.getTime() - 1000))).not.toBeNull();
    expect(verifySessionToken("", secret)).toBeNull();
    expect(verifySessionToken("garbage", secret)).toBeNull();
    expect(verifySessionToken(null, secret)).toBeNull();
  });
  it("a correctly signed cookie from the Solana edition (base58 address) or with a mixed-case address is refused", () => {
    // same secret, valid HMAC, not expired: only the address form differs
    for (const old of ["7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU", "0xD8dA6BF26964aF9D7eEd9e03E53415D37aA96045", "0x1234"]) {
      const token = createSessionToken(old, secret, now);
      expect(verifySessionToken(token, secret, now)).toBeNull();
    }
    expect(verifySessionToken(createSessionToken(addr, secret, now), secret, now)?.address).toBe(addr);
  });
  it("cookie attributes: httpOnly, SameSite=Lax, Path=/, 7 days, Secure in production only", () => {
    const prod = serializeCookie(SESSION_COOKIE, "t", sessionCookieAttrs(true));
    const dev = serializeCookie(SESSION_COOKIE, "t", sessionCookieAttrs(false));
    expect(prod).toBe(`fademan_session=t; Path=/; Max-Age=${SESSION_TTL_DAYS * 86_400}; SameSite=Lax; HttpOnly; Secure`);
    expect(dev).not.toContain("Secure");
    expect(dev).toContain("HttpOnly");
  });
  it("reads the cookie from a Request header", () => {
    const req = new Request("http://x", { headers: { cookie: "a=1; fademan_session=abc.def; b=2" } });
    expect(readCookie(req, SESSION_COOKIE)).toBe("abc.def");
    expect(readCookie(new Request("http://x"), SESSION_COOKIE)).toBeNull();
  });
});
