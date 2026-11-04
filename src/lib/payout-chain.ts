/**
 * Real Solana implementation of PayoutChain (web3.js + spl-token). Built only when PAYOUT_MODE is devnet/mainnet,
 * which is LOCKED until Phase 4/5. Never logs or returns the keypair.
 */
import "server-only";
import { Connection, Keypair, PublicKey, Transaction, sendAndConfirmRawTransaction } from "@solana/web3.js";
import {
  createAssociatedTokenAccountInstruction, createTransferInstruction, getAssociatedTokenAddress, getMint,
} from "@solana/spl-token";
import bs58 from "bs58";
import type { PayoutChain } from "@/lib/payout";

/** Accepts a base58 secret key or a JSON byte array (both 64 bytes). */
export function parseDispenserKey(secret: string): Keypair {
  const trimmed = secret.trim();
  const bytes = trimmed.startsWith("[") ? Uint8Array.from(JSON.parse(trimmed) as number[]) : bs58.decode(trimmed);
  if (bytes.length !== 64) throw new Error("dispenser key must be 64 bytes");
  return Keypair.fromSecretKey(bytes);
}

export function createSolanaPayoutChain(rpcUrl: string, dispenser: Keypair, connection: Connection = new Connection(rpcUrl, "confirmed")): PayoutChain {
  return {
    async getMintDecimals(mint) {
      return (await getMint(connection, new PublicKey(mint))).decimals;
    },
    async sendTransfer({ mint, to, amountRaw }) {
      const mintPk = new PublicKey(mint);
      const toPk = new PublicKey(to);
      const fromAta = await getAssociatedTokenAddress(mintPk, dispenser.publicKey);
      const toAta = await getAssociatedTokenAddress(mintPk, toPk);
      const tx = new Transaction();
      if ((await connection.getAccountInfo(toAta)) === null) {
        tx.add(createAssociatedTokenAccountInstruction(dispenser.publicKey, toAta, toPk, mintPk));
      }
      tx.add(createTransferInstruction(fromAta, toAta, dispenser.publicKey, amountRaw));
      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
      tx.recentBlockhash = blockhash;
      tx.lastValidBlockHeight = lastValidBlockHeight;
      tx.feePayer = dispenser.publicKey;
      tx.sign(dispenser);
      const raw = tx.serialize();
      // Send only; confirmation is checked on the next run (state `sent` → `confirmed`).
      return connection.sendRawTransaction(raw, { skipPreflight: false });
    },
    async getStatus(signature) {
      const res = await connection.getSignatureStatuses([signature], { searchTransactionHistory: true });
      const s = res.value[0];
      if (!s) return "pending";
      if (s.err) return "failed";
      return s.confirmationStatus === "confirmed" || s.confirmationStatus === "finalized" ? "confirmed" : "pending";
    },
  };
}

// Kept for parity with the old route's approach; not used in the send path above.
export { sendAndConfirmRawTransaction };
