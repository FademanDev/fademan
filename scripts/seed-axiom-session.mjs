#!/usr/bin/env node
/**
 * Seed the dedicated Axiom account session into `integration_sessions` (Plan A, docs/PLAN-CALLOUT-IMPORT.md).
 *
 * Usage (owner, on their own machine; the token never touches the repo, a log, or a chat):
 *   1. Log in to axiom.trade with the DEDICATED, UNFUNDED FADEMAN account.
 *   2. DevTools → Application → Cookies → copy the VALUE of `auth-refresh-token`.
 *   3. pbpaste | INTEGRATION_TOKEN_KEY=<same 64-hex value as in Vercel> node scripts/seed-axiom-session.mjs
 *   4. Paste the printed SQL into the Supabase SQL Editor and run it. Then clear the clipboard.
 *
 * Output = ciphertext only (AES-256-GCM, same format as src/lib/callouts/session-crypto.ts). Pure Node, no dependency.
 */
import { createCipheriv, randomBytes } from "node:crypto";

export function sealToken(plaintext, keyHex, iv = randomBytes(12)) {
  if (!/^[0-9a-fA-F]{64}$/.test(keyHex ?? "")) throw new Error("INTEGRATION_TOKEN_KEY must be 64 hex characters");
  const cipher = createCipheriv("aes-256-gcm", Buffer.from(keyHex, "hex"), iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return { ciphertext: ciphertext.toString("base64"), iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64") };
}

export function seedSql(sealed) {
  const q = (v) => `'${String(v).replace(/'/g, "''")}'`;
  return [
    "insert into public.integration_sessions (provider, ciphertext, iv, tag)",
    `values ('axiom', ${q(sealed.ciphertext)}, ${q(sealed.iv)}, ${q(sealed.tag)})`,
    "on conflict (provider) do update set ciphertext = excluded.ciphertext, iv = excluded.iv, tag = excluded.tag,",
    "  access_ciphertext = null, access_iv = null, access_tag = null, access_expires_at = null, lease_until = null, updated_at = now();",
  ].join("\n");
}

async function readStdin() {
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  return Buffer.concat(chunks).toString("utf8").trim();
}

async function main() {
  const key = process.env.INTEGRATION_TOKEN_KEY;
  if (!key) {
    console.error("INTEGRATION_TOKEN_KEY is not set (pass it inline, see the header of this file).");
    process.exit(1);
  }
  if (process.stdin.isTTY) {
    console.error("Pipe the refresh token in (e.g. `pbpaste | ...`); typing it would echo it to the terminal.");
    process.exit(1);
  }
  const token = await readStdin();
  if (!token) {
    console.error("No token on stdin.");
    process.exit(1);
  }
  if (!token.startsWith("eyJ")) console.error("Warning: this does not look like a JWT; check you copied the auth-refresh-token value.");
  console.log(seedSql(sealToken(token, key)));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : "failed");
    process.exit(1);
  });
}
