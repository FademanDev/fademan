/**
 * Axiom callout payloads → ExternalCallout (Plan A, Langkah 2). Pure, unit-tested against the owner's redacted
 * DevTools capture of 2026-11-09 (tests/fixtures/axiom/).
 *
 * Shapes seen:
 * - `GET {host}/callouts-feed` → array of callout items (captured on the eth host; the Robinhood host is pending).
 * - `GET {rh host}/caller-profile?callerKey=` → object with `activeCallouts: item[]`.
 * Item fields used: id, chain ("rh" = Robinhood Chain), createdAt, walletAddress (null for `callerIdentity: "alias"`),
 * tokenAddress, tokenTicker, kind ("callout" | "manifesto"). marketCapUsdAtPost is deliberately ignored: mc_start
 * always comes from our price adapter (brief F6).
 */
import type { ExternalCallout } from "@/lib/callouts/types";

/** Axiom's chain code for Robinhood Chain. */
export const AXIOM_RH_CHAIN = "rh";
/** Item kinds that count as a call. `manifesto` is a paid, pinned callout on a token. [ASUMSI] 2026-11-09 */
export const AXIOM_CALL_KINDS: readonly string[] = ["callout", "manifesto"];

const ADDR_RE = /^0x[0-9a-fA-F]{40}$/;

interface ItemLike {
  id?: unknown;
  chain?: unknown;
  createdAt?: unknown;
  walletAddress?: unknown;
  tokenAddress?: unknown;
  tokenTicker?: unknown;
  kind?: unknown;
}

function itemsOf(body: unknown): unknown[] {
  if (Array.isArray(body)) return body;
  if (body && typeof body === "object") {
    const o = body as Record<string, unknown>;
    if (Array.isArray(o.activeCallouts)) return o.activeCallouts;
    if (Array.isArray(o.callouts)) return o.callouts;
  }
  throw new Error("axiom: unexpected callout payload shape");
}

/** One item → ExternalCallout, or null when it is not a Robinhood callout from an identifiable wallet. */
export function mapAxiomItem(raw: unknown): ExternalCallout | null {
  if (!raw || typeof raw !== "object") return null;
  const it = raw as ItemLike;
  if (it.chain !== AXIOM_RH_CHAIN) return null;
  if (typeof it.kind !== "string" || !AXIOM_CALL_KINDS.includes(it.kind)) return null;
  if (typeof it.id !== "string" || it.id.length === 0 || it.id.length > 128) return null;
  if (typeof it.walletAddress !== "string" || !ADDR_RE.test(it.walletAddress)) return null;
  if (typeof it.tokenAddress !== "string" || !ADDR_RE.test(it.tokenAddress)) return null;
  if (typeof it.createdAt !== "string") return null;
  const postedAt = new Date(it.createdAt);
  if (Number.isNaN(postedAt.getTime())) return null;
  const symbolHint = typeof it.tokenTicker === "string" && it.tokenTicker.trim() ? it.tokenTicker.trim().slice(0, 32) : null;
  return { ref: it.id, wallet: it.walletAddress.toLowerCase(), token: it.tokenAddress.toLowerCase(), postedAt, symbolHint };
}

/** Whole payload → Robinhood callouts. Throws on an unknown shape so a format change fails loudly instead of importing nothing. */
export function mapAxiomCallouts(body: unknown): ExternalCallout[] {
  const out: ExternalCallout[] = [];
  for (const raw of itemsOf(body)) {
    const c = mapAxiomItem(raw);
    if (c) out.push(c);
  }
  return out;
}
