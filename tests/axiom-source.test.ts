import { describe, expect, it } from "vitest";
import { AxiomResponseError, AxiomSessionError, fetchAxiomCallouts, type AxiomDeps, type AxiomStore } from "@/lib/callouts/axiom";
import { accessUsable, cookiesFromSetCookie, jwtExpiry } from "@/lib/callouts/axiom-session";
import type { SessionTokens } from "@/lib/callouts/session-store";
import profileRh from "./fixtures/axiom/caller-profile.rh.json";

const now = new Date("2026-11-09T12:00:00Z");
const WALLET = "0x6f802283261ffc198d6b287713ebdbe5b3560884";
const item = (profileRh as { activeCallouts: Record<string, unknown>[] }).activeCallouts[0];
const feed = [
  { ...item, id: "fresh", createdAt: "2026-11-09T11:50:00.000Z" },
  { ...item, id: "other-wallet", walletAddress: "0x1111111111111111111111111111111111111111", createdAt: "2026-11-09T11:55:00.000Z" },
  { ...item, id: "too-old", createdAt: "2026-11-09T10:00:00.000Z" },
];
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwt = (exp: number) => `eyJhbGciOiJIUzI1NiJ9.${b64({ exp })}.sig`;
const ACCESS_NEW = jwt(now.getTime() / 1000 + 900);

interface FakeRes { status: number; contentType?: string; setCookie?: string[]; body?: unknown }
function res(r: FakeRes): Response {
  return {
    status: r.status,
    ok: r.status >= 200 && r.status < 300,
    headers: { get: (n: string) => (n.toLowerCase() === "content-type" ? r.contentType ?? "application/json" : null), getSetCookie: () => r.setCookie ?? [] },
    json: async () => r.body,
  } as unknown as Response;
}

function setup(tokens: SessionTokens | null, responses: FakeRes[], lease = true) {
  const log: string[] = [];
  let stored = tokens;
  const store: AxiomStore = {
    claimLease: async () => (log.push("lease"), lease),
    releaseLease: async () => void log.push("release"),
    loadTokens: async () => stored,
    saveTokens: async (_p, _k, t) => {
      log.push(`save:${t.refreshToken}`);
      stored = t;
    },
  };
  const queue = [...responses];
  const calls: { url: string; init?: RequestInit }[] = [];
  const fakeFetch = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    log.push(`fetch:${new URL(url).pathname}`);
    const next = queue.shift();
    if (!next) throw new Error("unexpected fetch");
    return res(next);
  }) as unknown as typeof fetch;
  const deps: AxiomDeps = { fetch: fakeFetch, store, apiBase: "https://rh.example/", refreshUrl: "https://auth.example/refresh-access-token", keyHex: "aa".repeat(32) };
  return { deps, log, calls, stored: () => stored };
}
const input = { wallets: [WALLET], since: new Date("2026-11-09T11:00:00Z"), now };

describe("axiom session helpers", () => {
  it("reads Set-Cookie names/values and the JWT expiry", () => {
    expect(cookiesFromSetCookie(["auth-access-token=a.b.c; Path=/; HttpOnly", "auth-refresh-token=r2; Max-Age=1"])).toEqual({ "auth-access-token": "a.b.c", "auth-refresh-token": "r2" });
    expect(jwtExpiry(ACCESS_NEW)?.toISOString()).toBe("2026-11-09T12:15:00.000Z");
    expect(jwtExpiry("not-a-jwt")).toBeNull();
    expect(accessUsable("t", new Date(now.getTime() + 120_000), now)).toBe(true);
    expect(accessUsable("t", new Date(now.getTime() + 30_000), now)).toBe(false);
    expect(accessUsable(null, new Date(now.getTime() + 120_000), now)).toBe(false);
  });
});

describe("fetchAxiomCallouts", () => {
  it("expired access → refresh with {v:2}, save the rotated tokens BEFORE reading the feed, keep linked wallets only", async () => {
    const t = setup({ refreshToken: "r1", accessToken: null, accessExpiresAt: null }, [
      { status: 200, setCookie: [`auth-access-token=${ACCESS_NEW}; Path=/`, "auth-refresh-token=r2; Path=/"] },
      { status: 200, body: feed },
    ]);
    const out = await fetchAxiomCallouts(t.deps, input);
    expect(out.map((c) => c.ref)).toEqual(["fresh"]);
    expect(t.log).toEqual(["lease", "fetch:/refresh-access-token", "save:r2", "fetch:/callouts-feed", "release"]);
    expect(t.calls[0].init?.method).toBe("POST");
    expect(t.calls[0].init?.body).toBe(JSON.stringify({ v: 2 }));
    expect(String((t.calls[0].init?.headers as Record<string, string>).cookie)).toBe("auth-refresh-token=r1");
    expect(t.calls[1].url).toBe("https://rh.example/callouts-feed");
    expect(String((t.calls[1].init?.headers as Record<string, string>).cookie)).toBe(`auth-access-token=${ACCESS_NEW}; auth-refresh-token=r2`);
    const headers = t.calls[1].init?.headers as Record<string, string>;
    expect(Object.keys(headers).sort()).toEqual(["accept", "cookie", "user-agent"]); // no spoofed Origin/Referer
    expect(t.stored()?.accessExpiresAt?.toISOString()).toBe("2026-11-09T12:15:00.000Z");
  });

  it("valid stored access → no refresh", async () => {
    const t = setup({ refreshToken: "r1", accessToken: "a1", accessExpiresAt: new Date(now.getTime() + 600_000) }, [{ status: 200, body: feed }]);
    await fetchAxiomCallouts(t.deps, input);
    expect(t.log).toEqual(["lease", "fetch:/callouts-feed", "release"]);
  });

  it("stored access revoked early → one refresh and retry", async () => {
    const t = setup({ refreshToken: "r1", accessToken: "a1", accessExpiresAt: new Date(now.getTime() + 600_000) }, [
      { status: 401 },
      { status: 200, setCookie: [`auth-access-token=${ACCESS_NEW}`, "auth-refresh-token=r2"] },
      { status: 200, body: feed },
    ]);
    expect((await fetchAxiomCallouts(t.deps, input)).length).toBe(1);
    expect(t.log).toEqual(["lease", "fetch:/callouts-feed", "fetch:/refresh-access-token", "save:r2", "fetch:/callouts-feed", "release"]);
  });

  it("refresh refused → session error, lease released", async () => {
    const t = setup({ refreshToken: "r1", accessToken: null, accessExpiresAt: null }, [{ status: 401 }]);
    await expect(fetchAxiomCallouts(t.deps, input)).rejects.toBeInstanceOf(AxiomSessionError);
    expect(t.log.at(-1)).toBe("release");
  });

  it("425 on refresh is a failure (job fails, degraded flag), never a silent skip; lease released", async () => {
    const t = setup({ refreshToken: "r1", accessToken: null, accessExpiresAt: null }, [{ status: 425, body: {} }]);
    await expect(fetchAxiomCallouts(t.deps, input)).rejects.toBeInstanceOf(AxiomResponseError);
    expect(t.log).toEqual(["lease", "fetch:/refresh-access-token", "release"]);
  });

  it("a challenge page (non-JSON) is a response error, never parsed", async () => {
    const t = setup({ refreshToken: "r1", accessToken: "a1", accessExpiresAt: new Date(now.getTime() + 600_000) }, [{ status: 200, contentType: "text/html" }]);
    await expect(fetchAxiomCallouts(t.deps, input)).rejects.toBeInstanceOf(AxiomResponseError);
  });

  it("no seeded session → session error; lease held elsewhere → nothing fetched", async () => {
    await expect(fetchAxiomCallouts(setup(null, []).deps, input)).rejects.toBeInstanceOf(AxiomSessionError);
    const busy = setup({ refreshToken: "r1", accessToken: null, accessExpiresAt: null }, [], false);
    expect(await fetchAxiomCallouts(busy.deps, input)).toEqual([]);
    expect(busy.log).toEqual(["lease"]);
  });
});
