/**
 * web3.js + spl-token implementation of PayoutChain. Built only when PAYOUT_MODE is devnet/mainnet. Signs locally and
 * exposes broadcast separately so payout.ts can persist before sending. Never logs or returns the secret key.
 */
import "server-only";
import { Connection, Keypair, PublicKey, Transaction } from "@solana/web3.js";
import {
  TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID, createAssociatedTokenAccountIdempotentInstruction, createTransferCheckedInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import bs58 from "bs58";
import type { PayoutChain, SignatureState } from "@/lib/payout";

const ALREADY_PROCESSED_RE = /already been processed|AlreadyProcessed|already processed/i;

/** Accepts a base58 secret key or a JSON byte array (both 64 bytes). The error never includes the value. */
export function parseDispenserKey(secret: string): Keypair {
  const t = secret.trim();
  let bytes: Uint8Array;
  try {
    bytes = t.startsWith("[") ? Uint8Array.from(JSON.parse(t) as number[]) : bs58.decode(t);
  } catch {
    throw new Error("dispenser key is not base58 or a JSON byte array");
  }
  if (bytes.length !== 64) throw new Error("dispenser key must be 64 bytes");
  return Keypair.fromSecretKey(bytes);
}

/** Signature of a signed, serialized transaction (first signature = fee payer). */
export function signatureOfRaw(rawBase64: string): string {
  const tx = Transaction.from(Buffer.from(rawBase64, "base64"));
  if (!tx.signature) throw new Error("transaction is not signed");
  return bs58.encode(tx.signature);
}

export function createSolanaPayoutChain(rpcUrl: string, dispenser: Keypair, connection: Connection = new Connection(rpcUrl, "confirmed")): PayoutChain {
  const programCache = new Map<string, PublicKey>();
  const tokenProgramOf = async (mint: PublicKey): Promise<PublicKey> => {
    const key = mint.toBase58();
    const hit = programCache.get(key);
    if (hit) return hit;
    const info = await connection.getAccountInfo(mint);
    if (!info) throw new Error("mint account not found");
    const program = info.owner.equals(TOKEN_2022_PROGRAM_ID) ? TOKEN_2022_PROGRAM_ID : info.owner.equals(TOKEN_PROGRAM_ID) ? TOKEN_PROGRAM_ID : null;
    if (!program) throw new Error("mint is not owned by an SPL token program");
    programCache.set(key, program);
    return program;
  };

  return {
    dispenser: dispenser.publicKey.toBase58(),
    async getMintDecimals(mint) {
      const res = await connection.getParsedAccountInfo(new PublicKey(mint));
      const decimals = (res.value?.data as { parsed?: { info?: { decimals?: unknown } } } | undefined)?.parsed?.info?.decimals;
      if (typeof decimals !== "number") throw new Error("mint account has no decimals");
      return decimals;
    },
    async signTransfer({ mint, to, amountRaw }) {
      if ((await connection.getBalance(dispenser.publicKey)) === 0) throw new Error("dispenser has no SOL for fees"); // [ASUMSI] preflight
      const mintPk = new PublicKey(mint);
      const toPk = new PublicKey(to);
      const program = await tokenProgramOf(mintPk);
      const decimals = await this.getMintDecimals(mint);
      const fromAta = getAssociatedTokenAddressSync(mintPk, dispenser.publicKey, false, program);
      const toAta = getAssociatedTokenAddressSync(mintPk, toPk, false, program);
      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
      const tx = new Transaction({ feePayer: dispenser.publicKey, blockhash, lastValidBlockHeight });
      tx.add(createAssociatedTokenAccountIdempotentInstruction(dispenser.publicKey, toAta, toPk, mintPk, program));
      tx.add(createTransferCheckedInstruction(fromAta, mintPk, toAta, dispenser.publicKey, amountRaw, decimals, [], program));
      tx.sign(dispenser);
      const raw = tx.serialize().toString("base64");
      return { signature: bs58.encode(tx.signature as Buffer), raw, lastValidBlockHeight };
    },
    async broadcast(raw) {
      try {
        return await connection.sendRawTransaction(Buffer.from(raw, "base64"), { skipPreflight: false, maxRetries: 0 });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (ALREADY_PROCESSED_RE.test(msg)) return signatureOfRaw(raw);
        throw err;
      }
    },
    async getStatus(signature): Promise<SignatureState> {
      const res = await connection.getSignatureStatuses([signature], { searchTransactionHistory: true });
      const s = res.value[0];
      if (!s) return "not_found";
      if (s.err) return "failed";
      return s.confirmationStatus === "confirmed" || s.confirmationStatus === "finalized" ? "success" : "pending";
    },
    async getBlockHeight() {
      return connection.getBlockHeight("confirmed");
    },
  };
}
