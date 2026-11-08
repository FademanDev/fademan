import { describe, expect, it } from "vitest";
import { FUTURE_SKEW_MS, finalizeImport, normalizeCallouts, precheckCallout } from "@/lib/callouts/decide";
import { seal, unseal } from "@/lib/callouts/session-crypto";
import { MOCK_CALLOUT_TOKENS, mockCalloutsFor } from "@/lib/callouts/mock";
import { IMPORT_INTERVAL_MIN, IMPORT_MAX_LAG_MIN } from "@/lib/rules";
import type { ExternalCallout } from "@/lib/callouts/types";
import { sealToken, seedSql } from "../scripts/seed-axiom-session.mjs";
import { cookiesFrom, describeBody } from "../scripts/axiom-spike.mjs";

const W = "0x98bc7f61cce2117b27795517abda6710f72d8991";
const T = "0x2932b2f5761cadca5cb3e09d940092ca723d9ee2";
const FADE = "0x30526e9499d518048a7bea0d54d406b78df73b9c";
const now = new Date("2026-11-09T12:00:00Z");
const linkedAt = new Date("2026-11-09T11:30:00Z");
const c = (over: Partial<ExternalCallout> = {}): ExternalCallout => ({ ref: "r1", wallet: W, token: T, postedAt: new Date("2026-11-09T11:50:00Z"), ...over });
const ctx = { linkedAt, now, fadeToken: FADE, rule: null };
const market = { mc: 230_000, liq: 44_000, lastKnownMc: 230_000, source: "dexscreener", symbol: "Hood" };

describe("precheckCallout (K2: allowlist not checked at import)", () => {
  it("passes a fresh callout after the link, even for a token missing from token_rules", () => {
    expect(precheckCallout(c(), ctx)).toBeNull();
    expect(precheckCallout(c(), { ...ctx, rule: { blocked: false } })).toBeNull();
  });
  it("refuses unlinked wallets and callouts posted before the link (from the link onward)", () => {
    expect(precheckCallout(c(), { ...ctx, linkedAt: null })).toBe("unlinked");
    expect(precheckCallout(c({ postedAt: new Date("2026-11-09T11:29:59Z") }), ctx)).toBe("before_link");
    expect(precheckCallout(c({ postedAt: linkedAt }), ctx)).toBeNull();
  });
  it("skips stale callouts (mc_start is read at import time) and ones from the future", () => {
    const early = { ...ctx, linkedAt: new Date(0) };
    expect(precheckCallout(c({ postedAt: new Date(now.getTime() - IMPORT_MAX_LAG_MIN * 60_000 - 1) }), early)).toBe("stale");
    expect(precheckCallout(c({ postedAt: new Date(now.getTime() - IMPORT_MAX_LAG_MIN * 60_000) }), early)).toBeNull();
    expect(precheckCallout(c({ postedAt: new Date(now.getTime() + FUTURE_SKEW_MS + 1) }), ctx)).toBe("future");
  });
  it("refuses $FADE itself (any case) and blocked tokens", () => {
    expect(precheckCallout(c({ token: FADE.toUpperCase().replace("0X", "0x") }), ctx)).toBe("fade_token");
    expect(precheckCallout(c(), { ...ctx, rule: { blocked: true } })).toBe("blocked");
  });
  it("pre-launch (no $FADE token) does not trip the fade_token check", () => {
    expect(precheckCallout(c({ token: FADE }), { ...ctx, fadeToken: null })).toBeNull();
  });
});

describe("finalizeImport", () => {
  it("below the minimum hold → skipped (re-checked at settle too)", () => {
    expect(finalizeImport(c(), { holds: false, market, now })).toEqual({ kind: "skip", reason: "below_hold" });
  });
  it("no live market cap → no_price", () => {
    expect(finalizeImport(c(), { holds: true, market: null, now })).toEqual({ kind: "skip", reason: "no_price" });
    expect(finalizeImport(c(), { holds: true, market: { ...market, mc: null }, now })).toEqual({ kind: "skip", reason: "no_price" });
    expect(finalizeImport(c(), { holds: true, market: { ...market, mc: 0 }, now })).toEqual({ kind: "skip", reason: "no_price" });
  });
  it("builds the row: our mc/liq, import time as created_at, posting time kept, symbol from the price source", () => {
    const d = finalizeImport(c({ symbolHint: "HOODIE" }), { holds: true, market, now });
    expect(d).toEqual({
      kind: "insert",
      row: { address: W, mint: T, symbol: "Hood", mcStart: 230_000, liqStart: 44_000, priceSource: "dexscreener", createdAt: now, sourceCreatedAt: new Date("2026-11-09T11:50:00Z"), sourceRef: "r1" },
    });
  });
  it("symbol falls back to the source hint, then '?'", () => {
    const noSym = { ...market, symbol: null };
    const a = finalizeImport(c({ symbolHint: "HOODIE" }), { holds: true, market: noSym, now });
    const b = finalizeImport(c(), { holds: true, market: noSym, now });
    expect(a.kind === "insert" && a.row.symbol).toBe("HOODIE");
    expect(b.kind === "insert" && b.row.symbol).toBe("?");
  });
});

describe("normalizeCallouts", () => {
  it("lowercases, drops malformed addresses, bad dates and duplicate refs", () => {
    const out = normalizeCallouts([
      c({ wallet: W.toUpperCase().replace("0X", "0x") }),
      c(), // duplicate ref
      c({ ref: "r2", token: "0x123" }),
      c({ ref: "r3", postedAt: new Date("nope") }),
      c({ ref: "" }),
      c({ ref: "r4" }),
    ]);
    expect(out.map((x) => x.ref)).toEqual(["r1", "r4"]);
    expect(out[0].wallet).toBe(W);
  });
});

describe("session crypto (AES-256-GCM)", () => {
  const key = "11".repeat(32);
  it("round-trips and refuses a wrong key or tampered data", () => {
    const sealed = seal("eyJhbGciOiJIUzI1NiJ9.e30.sig", key);
    expect(unseal(sealed, key)).toBe("eyJhbGciOiJIUzI1NiJ9.e30.sig");
    expect(() => unseal(sealed, "22".repeat(32))).toThrow();
    expect(() => unseal({ ...sealed, ciphertext: Buffer.from("x").toString("base64") }, key)).toThrow();
    expect(() => seal("x", "short")).toThrow();
  });
  it("the seed script output opens with the server key (same format)", () => {
    const sealed = sealToken("refresh-token-value", key);
    expect(unseal(sealed, key)).toBe("refresh-token-value");
    const sql = seedSql(sealed) as string;
    expect(sql).toContain("insert into public.integration_sessions");
    expect(sql).not.toContain("refresh-token-value");
  });
});

describe("mock callout source", () => {
  it("one callout per linked wallet per slot, deterministic, never before `since`", () => {
    const a = mockCalloutsFor({ wallets: [W], since: new Date(0), now });
    const b = mockCalloutsFor({ wallets: [W], since: new Date(0), now });
    expect(a).toEqual(b);
    expect(a).toHaveLength(1);
    expect(MOCK_CALLOUT_TOKENS.map((t) => t.token)).toContain(a[0].token);
    expect(a[0].postedAt.getTime() % (IMPORT_INTERVAL_MIN * 60_000)).toBe(0);
    expect(mockCalloutsFor({ wallets: [W], since: new Date(now.getTime() + 1), now })).toEqual([]);
  });
});

describe("axiom spike helpers (metadata only)", () => {
  it("reads cookie names/values from Set-Cookie lines", () => {
    expect(cookiesFrom(["auth-access-token=abc; Path=/; HttpOnly", "auth-refresh-token=def; Max-Age=1"])).toEqual({ "auth-access-token": "abc", "auth-refresh-token": "def" });
  });
  it("describes JSON shape without values and flags Cloudflare challenges", () => {
    const d = describeBody(JSON.stringify({ callouts: [{ id: 1, wallet: "0x" }], next: null }), "application/json");
    expect(d).toEqual({ json: true, challenge: false, kind: "object", keys: ["callouts", "next"], arrays: { callouts: 1 }, itemKeys: ["id", "wallet"] });
    expect(describeBody("<title>Just a moment...</title>", "text/html")).toEqual({ json: false, challenge: true });
  });
});

import { mapAxiomCallouts, mapAxiomItem } from "@/lib/callouts/axiom-map";
import profileRh from "./fixtures/axiom/caller-profile.rh.json";
import feedEth from "./fixtures/axiom/callouts-feed.eth.json";

describe("mapAxiomCallouts (owner capture 2026-11-09)", () => {
  it("caller-profile on Robinhood → one call candidate keyed by the Axiom callout id", () => {
    expect(mapAxiomCallouts(profileRh)).toEqual([
      {
        ref: "0c24c4a7-f5c3-4349-9791-0df0cfd91555",
        wallet: "0x6f802283261ffc198d6b287713ebdbe5b3560884",
        token: "0x88888cc1c17ffcba563f418c61596b3fa2ca2e2c",
        postedAt: new Date("2026-11-04T16:35:41.254Z"),
        symbolHint: "INTERNET",
      },
    ]);
  });
  it("feed items from another chain, or from alias callers without a wallet, are dropped", () => {
    expect(mapAxiomCallouts(feedEth)).toEqual([]);
    const item = (profileRh as { activeCallouts: Record<string, unknown>[] }).activeCallouts[0];
    expect(mapAxiomItem({ ...item, walletAddress: null })).toBeNull();
    expect(mapAxiomItem({ ...item, kind: "repost" })).toBeNull();
    expect(mapAxiomItem({ ...item, tokenAddress: "0x123" })).toBeNull();
    expect(mapAxiomItem({ ...item, createdAt: "nope" })).toBeNull();
    expect(mapAxiomItem({ ...item, kind: "callout" })?.ref).toBe(item.id);
  });
  it("an unknown payload shape throws instead of silently importing nothing", () => {
    expect(() => mapAxiomCallouts({ error: "Session invalid, please login again" })).toThrow();
    expect(() => mapAxiomCallouts("<html>")).toThrow();
    expect(mapAxiomCallouts({ callouts: [] })).toEqual([]);
  });
});
