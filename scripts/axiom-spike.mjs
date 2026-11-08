#!/usr/bin/env node
/**
 * Plan A gate (Langkah 3): can a datacenter server read Axiom callouts with a legitimate session only?
 * Run by .github/workflows/axiom-spike.yml (workflow_dispatch). Prints ONLY metadata: HTTP status, content type,
 * whether a Cloudflare challenge answered, whether the refresh token rotated, top-level JSON keys and item counts.
 * Never prints a body, a cookie, or a token.
 *
 * Hard lines: standard headers + the session cookies, nothing else. No challenge solving, no browser automation,
 * no TLS impersonation, no spoofed Origin/Referer. A refusal here means Plan A stops (switch to Plan B).
 *
 * Note: a successful refresh rotates the dedicated account's refresh token; re-seed the session afterwards
 * (scripts/seed-axiom-session.mjs) with a fresh login.
 *
 * Env: AXIOM_SPIKE_REFRESH_TOKEN (secret), AXIOM_REFRESH_URL, AXIOM_REFRESH_METHOD (GET|POST), AXIOM_CALLOUTS_URL.
 */
const UA = "FADEMAN-callout-import/0.1";

export function cookiesFrom(setCookie) {
  const out = {};
  for (const line of setCookie) {
    const first = String(line).split(";")[0];
    const i = first.indexOf("=");
    if (i > 0) out[first.slice(0, i).trim()] = first.slice(i + 1).trim();
  }
  return out;
}

export function describeBody(text, contentType) {
  const challenge = /just a moment|cf-chl|challenge-platform/i.test(text);
  if (!/json/i.test(contentType ?? "")) return { json: false, challenge };
  try {
    const v = JSON.parse(text);
    if (Array.isArray(v)) return { json: true, challenge, kind: "array", length: v.length, itemKeys: v[0] && typeof v[0] === "object" ? Object.keys(v[0]).sort() : [] };
    const keys = v && typeof v === "object" ? Object.keys(v).sort() : [];
    const arrays = Object.fromEntries(keys.filter((k) => Array.isArray(v[k])).map((k) => [k, v[k].length]));
    const firstArr = keys.find((k) => Array.isArray(v[k]) && v[k][0] && typeof v[k][0] === "object");
    return { json: true, challenge, kind: "object", keys, arrays, itemKeys: firstArr ? Object.keys(v[firstArr][0]).sort() : [] };
  } catch {
    return { json: false, challenge, parseError: true };
  }
}

function need(name) {
  const v = process.env[name];
  if (!v) {
    console.error(`${name} is missing`);
    process.exit(1);
  }
  return v;
}

async function main() {
  const refresh = need("AXIOM_SPIKE_REFRESH_TOKEN");
  const refreshUrl = need("AXIOM_REFRESH_URL");
  const method = need("AXIOM_REFRESH_METHOD").toUpperCase();
  const calloutsUrl = need("AXIOM_CALLOUTS_URL");

  // Captured 2026-11-09: POST https://api10.axiom.trade/refresh-access-token with JSON body {"v":2}.
  const body = method === "POST" ? JSON.stringify({ v: 2 }) : undefined;
  const r1 = await fetch(refreshUrl, {
    method,
    headers: { accept: "application/json", "user-agent": UA, cookie: `auth-refresh-token=${refresh}`, ...(body ? { "content-type": "application/json" } : {}) },
    body,
  });
  const t1 = await r1.text();
  const c1 = cookiesFrom(r1.headers.getSetCookie?.() ?? []);
  console.log("refresh:", JSON.stringify({ status: r1.status, contentType: r1.headers.get("content-type"), cfMitigated: r1.headers.get("cf-mitigated"), gotAccess: Boolean(c1["auth-access-token"]), rotatedRefresh: Boolean(c1["auth-refresh-token"]), body: describeBody(t1, r1.headers.get("content-type")) }));
  if (r1.status === 425) {
    console.log("RESULT: RETRY (425 Too Early: the access token from this login is still valid; wait > 15 min after login with every Axiom tab closed, then run again)");
    process.exit(3);
  }
  if (!c1["auth-access-token"]) {
    console.log("RESULT: FAIL (no access token from refresh)");
    process.exit(2);
  }

  const cookie = `auth-access-token=${c1["auth-access-token"]}; auth-refresh-token=${c1["auth-refresh-token"] ?? refresh}`;
  const r2 = await fetch(calloutsUrl, { headers: { accept: "application/json", "user-agent": UA, cookie } });
  const t2 = await r2.text();
  const d2 = describeBody(t2, r2.headers.get("content-type"));
  console.log("callouts:", JSON.stringify({ status: r2.status, contentType: r2.headers.get("content-type"), cfMitigated: r2.headers.get("cf-mitigated"), body: d2 }));
  const pass = r2.ok && d2.json && !d2.challenge;
  console.log(pass ? "RESULT: PASS" : "RESULT: FAIL");
  process.exit(pass ? 0 : 2);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error("spike error:", err instanceof Error ? err.message.replace(/eyJ[\w-]+\.[\w-]+\.[\w-]*/g, "[redacted]") : "failed");
    process.exit(1);
  });
}
