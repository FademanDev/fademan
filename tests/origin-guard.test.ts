import { describe, expect, it } from "vitest";
import { allowedOrigins, checkOrigin } from "@/lib/origin-guard";

const allowed = allowedOrigins("https://fademan.example", "production");
const dev = allowedOrigins("http://localhost:3000", "development");
const h = (o: Partial<{ origin: string; secFetchSite: string; host: string; forwardedProto: string }>) => ({
  origin: o.origin ?? null, secFetchSite: o.secFetchSite ?? null, host: o.host ?? null, forwardedProto: o.forwardedProto ?? null,
});

describe("checkOrigin (R3 CSRF guard)", () => {
  it("accepts a matching Origin, case-insensitively", () => {
    expect(checkOrigin(h({ origin: "https://fademan.example" }), allowed)).toEqual({ ok: true, via: "origin" });
    expect(checkOrigin(h({ origin: "HTTPS://FADEMAN.EXAMPLE" }), allowed).ok).toBe(true);
  });
  it("rejects a foreign, malformed, or 'null' Origin even with a matching Host", () => {
    expect(checkOrigin(h({ origin: "https://evil.example", host: "fademan.example" }), allowed)).toEqual({ ok: false, code: "bad_origin" });
    expect(checkOrigin(h({ origin: "null" }), allowed).ok).toBe(false);
    expect(checkOrigin(h({ origin: "https://fademan.example.evil.com" }), allowed).ok).toBe(false);
    expect(checkOrigin(h({ origin: "http://fademan.example" }), allowed).ok).toBe(false);
  });
  it("without Origin: Sec-Fetch-Site same-origin passes, cross-site fails", () => {
    expect(checkOrigin(h({ secFetchSite: "same-origin", host: "x" }), allowed)).toEqual({ ok: true, via: "sec-fetch-site" });
    expect(checkOrigin(h({ secFetchSite: "cross-site", host: "fademan.example" }), allowed).ok).toBe(false);
    expect(checkOrigin(h({ secFetchSite: "none", host: "fademan.example" }), allowed).ok).toBe(false);
  });
  it("without Origin and Sec-Fetch-Site: Host must match an allowed origin", () => {
    expect(checkOrigin(h({ host: "fademan.example", forwardedProto: "https" }), allowed)).toEqual({ ok: true, via: "host" });
    expect(checkOrigin(h({ host: "fademan.example" }), allowed).ok).toBe(true);
    expect(checkOrigin(h({ host: "evil.example" }), allowed).ok).toBe(false);
    expect(checkOrigin(h({ host: "fademan.example", forwardedProto: "http" }), allowed).ok).toBe(false);
  });
  it("no headers at all → rejected", () => {
    expect(checkOrigin(h({}), allowed)).toEqual({ ok: false, code: "bad_origin" });
  });
  it("development allows localhost on any port; production does not", () => {
    expect(checkOrigin(h({ origin: "http://localhost:3104" }), dev).ok).toBe(true);
    expect(checkOrigin(h({ origin: "http://127.0.0.1:3000" }), dev).ok).toBe(true);
    expect(checkOrigin(h({ origin: "http://localhost:3000" }), allowed).ok).toBe(false);
    expect(allowed).toEqual(["https://fademan.example"]);
  });
});
