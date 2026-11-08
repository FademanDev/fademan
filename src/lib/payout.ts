/**
 * ERC-20 payout from the dispenser EOA with a nonce-bound state machine (PRD F7, ARCHITECTURE §6.6, ADR-13).
 *
 * Invariant: a `daily_results` row is bound to exactly ONE dispenser nonce for its whole life. A new nonce is
 * taken only after the previous one is provably burnt without paying (receipt `reverted` for our own hash).
 * Order per attempt: reserve nonce → sign locally → persist `sent` (hash, raw, nonce) → broadcast.
 * Timeouts / lost mempool entries re-broadcast the IDENTICAL raw transaction (same hash, same nonce), so a
 * slow transaction can never be paid twice. `timeout` and `nonce_conflict` are terminal (manual review).
 *
 * The chain is abstracted (`PayoutChain`) so the machine is unit-tested with a fake; the real implementation
 * (viem) lives in src/lib/chain/payout-rpc.ts and is only built when PAYOUT_MODE ≠ dry_run (Phase 4B+).
 */
import type { Address, Hex } from "viem";
import { PAYOUT_CONFIRM_TIMEOUT_MS, PAYOUT_MAX_ATTEMPTS } from "@/lib/rules";
import { rawAmount } from "@/lib/distribution";
import type { PayoutFailKind, PayoutStatus } from "@/types/domain";

export interface PayoutRow {
  day: string;
  address: string;
  amount: number;
  payout_status: PayoutStatus;
  tx_hash: Hex | null;
  tx_nonce: number | null;
  tx_from: Address | null;
  tx_raw: Hex | null;
  sent_at: string | null;
  attempts: number;
  fail_kind: PayoutFailKind | null;
}

/** Minimal chain surface used by the payout logic. */
export interface PayoutChain {
  /** Dispenser address, lowercase. */
  readonly dispenser: Address;
  getDecimals(token: Address): Promise<number>;
  /** eth_getTransactionCount(dispenser, tag): "pending" = next free nonce, "latest" = count of mined txs. */
  getNonce(tag: "pending" | "latest"): Promise<number>;
  /** Build, estimate and sign locally. No broadcast. */
  signTransfer(args: { token: Address; to: Address; amountRaw: bigint; nonce: number }): Promise<{ hash: Hex; raw: Hex }>;
  /** eth_sendRawTransaction. "already known" / "nonce too low" must be non-fatal (resolve with the hash). */
  broadcast(raw: Hex): Promise<Hex>;
  getReceipt(hash: Hex): Promise<"success" | "reverted" | "pending">;
}

/** nonce `n` is consumed when the mined count exceeds it. */
export const isNonceConsumed = (latestCount: number, nonce: number): boolean => latestCount > nonce;

export type PayoutUpdate =
  /** nonce reserved before signing (row stays pending) */
  | { payout_status: "pending"; tx_nonce: number; tx_from: Address; last_error: null }
  | { payout_status: "sent"; tx_hash: Hex; tx_raw: Hex; tx_nonce: number; tx_from: Address; sent_at: string; attempts: number; last_error: string | null; fail_kind: null }
  | { payout_status: "confirmed"; paid_at: string; last_error: null }
  | { payout_status: "failed"; fail_kind: PayoutFailKind; attempts: number; last_error: string }
  /** retry after a reverted receipt: everything cleared, a new nonce is taken next run */
  | { payout_status: "pending"; tx_nonce: null; tx_hash: null; tx_raw: null; tx_from: null; sent_at: null; fail_kind: null; last_error: null }
  /** retry after a signing failure: the reserved nonce is kept */
  | { payout_status: "pending"; fail_kind: null; last_error: null };

export class PayoutRaceError extends Error {
  constructor(message = "another run owns this payout row") {
    super(message);
    this.name = "PayoutRaceError";
  }
}

export interface PayoutContext {
  token: Address;
  now: Date;
  /**
   * Conditional write: apply `update` only while the row is still in `from` (and, for a nonce reservation,
   * while tx_nonce IS NULL). Resolves false when no row matched (another run won).
   */
  persist(update: PayoutUpdate, from: PayoutStatus): Promise<boolean>;
}

function failed(kind: PayoutFailKind, attempts: number, last_error: string): PayoutUpdate {
  return { payout_status: "failed", fail_kind: kind, attempts, last_error };
}

/** For a `pending` row: reserve a nonce, sign, persist `sent`, then broadcast. Every state change is persisted here. */
export async function processPending(row: PayoutRow, chain: PayoutChain, ctx: PayoutContext): Promise<PayoutUpdate> {
  if (row.payout_status !== "pending") throw new Error(`processPending called on ${row.payout_status}`);

  // 1. nonce: reuse a reservation from a run that died before signing, else take the next free one
  let nonce: number;
  if (row.tx_nonce !== null) {
    const latest = await chain.getNonce("latest");
    if (isNonceConsumed(latest, row.tx_nonce)) {
      const u = failed("nonce_conflict", row.attempts, "reserved nonce was consumed before our transaction was signed; manual review");
      await ctx.persist(u, "pending");
      return u;
    }
    nonce = row.tx_nonce;
  } else {
    nonce = await chain.getNonce("pending");
    const reserve: PayoutUpdate = { payout_status: "pending", tx_nonce: nonce, tx_from: chain.dispenser, last_error: null };
    if (!(await ctx.persist(reserve, "pending"))) throw new PayoutRaceError();
  }

  // 2. amount in raw units (decimals from the token contract, never hardcoded)
  const decimals = await chain.getDecimals(ctx.token);
  const amountRaw = rawAmount(row.amount, decimals);

  // 3. sign locally; nothing is on chain yet if this fails
  let signed: { hash: Hex; raw: Hex };
  try {
    signed = await chain.signTransfer({ token: ctx.token, to: row.address as Address, amountRaw, nonce });
  } catch (err) {
    const u = failed("send", row.attempts + 1, errorText(err));
    await ctx.persist(u, "pending");
    return u;
  }

  // 4. commit `sent` BEFORE broadcasting: the hash/nonce/raw are known and recoverable even if we crash now
  const sent: PayoutUpdate = {
    payout_status: "sent", tx_hash: signed.hash, tx_raw: signed.raw, tx_nonce: nonce, tx_from: chain.dispenser,
    sent_at: ctx.now.toISOString(), attempts: row.attempts + 1, last_error: null, fail_kind: null,
  };
  if (!(await ctx.persist(sent, "pending"))) throw new PayoutRaceError();

  // 5. broadcast; a failure here is not a payout failure (next run re-broadcasts the same raw)
  try {
    await chain.broadcast(signed.raw);
    return sent;
  } catch (err) {
    const u: PayoutUpdate = { ...sent, last_error: `broadcast: ${errorText(err)}` };
    await ctx.persist(u, "sent");
    return u;
  }
}

/** For a `sent` row: confirm, detect a burnt nonce, re-broadcast the same raw after a timeout, or fail terminally. */
export async function processSent(row: PayoutRow, chain: PayoutChain, ctx: PayoutContext): Promise<PayoutUpdate | null> {
  if (row.payout_status !== "sent" || !row.tx_hash || row.tx_nonce === null || !row.tx_raw || !row.tx_from) {
    throw new Error("processSent requires a sent row with tx_hash, tx_nonce, tx_raw and tx_from");
  }
  const decide = async (): Promise<PayoutUpdate | null> => {
    const receipt = await chain.getReceipt(row.tx_hash as Hex);
    if (receipt === "success") return { payout_status: "confirmed", paid_at: ctx.now.toISOString(), last_error: null };
    if (receipt === "reverted") return failed("reverted", row.attempts, "reverted on-chain: nonce consumed, no transfer happened");

    const latest = await chain.getNonce("latest");
    if (isNonceConsumed(latest, row.tx_nonce as number)) {
      // receipt/nonce read lag: look once more before declaring a conflict
      const again = await chain.getReceipt(row.tx_hash as Hex);
      if (again === "success") return { payout_status: "confirmed", paid_at: ctx.now.toISOString(), last_error: null };
      if (again === "reverted") return failed("reverted", row.attempts, "reverted on-chain: nonce consumed, no transfer happened");
      return failed("nonce_conflict", row.attempts, "nonce consumed by another transaction; manual review");
    }

    const sentAt = row.sent_at ? new Date(row.sent_at).getTime() : ctx.now.getTime();
    if (ctx.now.getTime() - sentAt <= PAYOUT_CONFIRM_TIMEOUT_MS) return null; // still in flight

    if (row.attempts < PAYOUT_MAX_ATTEMPTS) {
      let note = "re-broadcast after timeout";
      try {
        await chain.broadcast(row.tx_raw as Hex); // identical raw: same hash, same nonce
      } catch (err) {
        note = `re-broadcast failed: ${errorText(err)}`;
      }
      return {
        payout_status: "sent", tx_hash: row.tx_hash as Hex, tx_raw: row.tx_raw as Hex, tx_nonce: row.tx_nonce as number, tx_from: row.tx_from as Address,
        sent_at: row.sent_at ?? ctx.now.toISOString(), attempts: row.attempts + 1, last_error: note, fail_kind: null,
      };
    }
    // the transaction may still be mined later, so no new nonce is ever taken: terminal, manual fee-bump [TERBUKA]
    return failed("timeout", row.attempts, `not mined after ${row.attempts} broadcasts; manual review (same-nonce fee bump)`);
  };
  const update = await decide();
  if (update) await ctx.persist(update, "sent");
  return update;
}

/** Retry gate for `failed` rows (00:35 run). Pure; the caller persists. */
export function retryUpdate(row: PayoutRow, maxAttempts: number): PayoutUpdate | null {
  if (row.payout_status !== "failed" || row.attempts >= maxAttempts) return null;
  if (row.fail_kind === "send") return { payout_status: "pending", fail_kind: null, last_error: null }; // nonce kept
  if (row.fail_kind === "reverted") {
    return { payout_status: "pending", tx_nonce: null, tx_hash: null, tx_raw: null, tx_from: null, sent_at: null, fail_kind: null, last_error: null };
  }
  return null; // timeout / nonce_conflict: terminal
}

const HEX64_RE = /\b(?:0x)?[0-9a-fA-F]{64}\b/g;
/** JSON Web Tokens (integration session tokens, e.g. Axiom auth cookies). */
const JWT_RE = /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*/g;

/** Error text safe for the database: viem's shortMessage when present, 64-hex secrets redacted, 500 chars max. */
export function errorText(err: unknown, secrets: readonly string[] = []): string {
  const short = (err as { shortMessage?: unknown })?.shortMessage;
  let msg = typeof short === "string" ? short : err instanceof Error ? err.message : String(err);
  for (const s of secrets) {
    if (!s) continue;
    msg = msg.split(s).join("[redacted]");
    const bare = s.replace(/^0x/i, "");
    if (bare.length >= 16) msg = msg.split(bare).join("[redacted]");
  }
  return msg.replace(HEX64_RE, "[redacted]").replace(JWT_RE, "[redacted]").slice(0, 500);
}
