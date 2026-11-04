/**
 * SPL transfer from the dispenser wallet with an honest payout state machine (PRD F7, ARCHITECTURE §4.10, §6.6).
 * - decimals always from the mint on-chain (never 1e6)
 * - `sent` is written as soon as the signature is known; `confirmed` only after on-chain confirmation
 * - no fake hashes, no "simulated" success
 * - PAYOUT_MODE=dry_run never constructs a connection; devnet/mainnet are LOCKED until Phase 4/5
 * The chain is abstracted (`PayoutChain`) so the state machine is unit-tested with a fake; the real
 * implementation uses @solana/web3.js + @solana/spl-token (same pattern as the old /api/airdrop route).
 */
import { PAYOUT_CONFIRM_TIMEOUT_MS } from "@/lib/rules";
import { rawAmount } from "@/lib/distribution";
import type { PayoutStatus } from "@/types/domain";

export interface PayoutRow {
  day: string;
  address: string;
  amount: number;
  payout_status: PayoutStatus;
  tx_hash: string | null;
  sent_at: string | null;
  attempts: number;
}

/** Minimal chain surface used by the payout logic. */
export interface PayoutChain {
  getMintDecimals(mint: string): Promise<number>;
  /** Build, sign and send the transfer; resolves with the transaction signature. Throws on failure. */
  sendTransfer(args: { mint: string; to: string; amountRaw: bigint }): Promise<string>;
  /** "confirmed" | "pending" | "failed" (dropped/expired/not found after timeout) */
  getStatus(signature: string): Promise<"confirmed" | "pending" | "failed">;
}

export type PayoutUpdate =
  | { payout_status: "sent"; tx_hash: string; sent_at: string; attempts: number; last_error: null }
  | { payout_status: "failed"; attempts: number; last_error: string }
  | { payout_status: "confirmed"; paid_at: string }
  | { payout_status: "pending"; attempts: number; last_error: null };

/** For a `pending` row: send once; the resulting update is `sent` (hash known) or `failed` (with error, no hash). */
export async function processPending(row: PayoutRow, chain: PayoutChain, mint: string, now: Date = new Date()): Promise<PayoutUpdate> {
  if (row.payout_status !== "pending") throw new Error(`processPending called on ${row.payout_status}`);
  const attempts = row.attempts + 1;
  try {
    const decimals = await chain.getMintDecimals(mint);
    const amountRaw = rawAmount(row.amount, decimals);
    const signature = await chain.sendTransfer({ mint, to: row.address, amountRaw });
    return { payout_status: "sent", tx_hash: signature, sent_at: now.toISOString(), attempts, last_error: null };
  } catch (err) {
    return { payout_status: "failed", attempts, last_error: errorText(err) };
  }
}

/** For a `sent` row: confirm on-chain, keep waiting, or fail after the timeout. Never re-sends. */
export async function processSent(row: PayoutRow, chain: PayoutChain, now: Date = new Date()): Promise<PayoutUpdate | null> {
  if (row.payout_status !== "sent" || !row.tx_hash) throw new Error("processSent requires a sent row with tx_hash");
  const status = await chain.getStatus(row.tx_hash);
  if (status === "confirmed") return { payout_status: "confirmed", paid_at: now.toISOString() };
  if (status === "failed") return { payout_status: "failed", attempts: row.attempts, last_error: "transaction not confirmed" };
  const sentAt = row.sent_at ? new Date(row.sent_at).getTime() : now.getTime();
  if (now.getTime() - sentAt > PAYOUT_CONFIRM_TIMEOUT_MS) {
    return { payout_status: "failed", attempts: row.attempts, last_error: "confirmation timeout" };
  }
  return null; // still pending on-chain; check again next run
}

/** Retry gate for `failed` rows (00:35 run): back to pending while attempts < max. */
export function retryUpdate(row: PayoutRow, maxAttempts: number): PayoutUpdate | null {
  if (row.payout_status !== "failed" || row.attempts >= maxAttempts) return null;
  return { payout_status: "pending", attempts: row.attempts, last_error: null };
}

function errorText(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  // never let a key-like string reach the database
  return msg.replace(/[1-9A-HJ-NP-Za-km-z]{80,}/g, "[redacted]").slice(0, 500);
}
