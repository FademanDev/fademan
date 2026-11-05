/**
 * viem implementation of PayoutChain for Robinhood Chain. Built only when PAYOUT_MODE is testnet/mainnet
 * (Phase 4B+). Signs locally and exposes broadcast separately so payout.ts can persist before sending.
 * Never logs or returns the private key.
 */
import "server-only";
import {
  createPublicClient, createWalletClient, encodeFunctionData, erc20Abi, http, keccak256, TransactionReceiptNotFoundError,
  type Address, type Hex, type Transport,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { chainFor } from "@/lib/chain/chains";
import type { PayoutChain } from "@/lib/payout";

const PRIVATE_KEY_RE = /^0x[0-9a-fA-F]{64}$/;
const NON_FATAL_BROADCAST_RE = /already known|already imported|nonce too low|ALREADY_EXISTS|replacement transaction underpriced/i;

/** Validates the dispenser key format. The error never includes the value. */
export function parseDispenserKey(secret: string): Hex {
  const t = secret.trim();
  if (!PRIVATE_KEY_RE.test(t)) throw new Error("dispenser key must be 0x + 64 hex");
  return t as Hex;
}

/** `transport` may be injected by tests (e.g. a custom EIP-1193 mock); production uses http(rpcUrl). */
export function createEvmPayoutChain(args: { rpcUrl: string; chainId: number; privateKey: Hex }, transport?: Transport): PayoutChain {
  const chain = chainFor(args.chainId);
  const account = privateKeyToAccount(args.privateKey);
  const t = transport ?? http(args.rpcUrl);
  const publicClient = createPublicClient({ chain, transport: t });
  const walletClient = createWalletClient({ account, chain, transport: t });

  return {
    dispenser: account.address.toLowerCase() as Address,
    async getDecimals(token) {
      return publicClient.readContract({ address: token, abi: erc20Abi, functionName: "decimals" });
    },
    async getNonce(tag) {
      return publicClient.getTransactionCount({ address: account.address, blockTag: tag });
    },
    async signTransfer({ token, to, amountRaw, nonce }) {
      if ((await publicClient.getBalance({ address: account.address })) === 0n) throw new Error("dispenser has no gas (ETH balance is 0)"); // [ASUMSI] preflight
      const data = encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [to, amountRaw] });
      const request = await walletClient.prepareTransactionRequest({ to: token, data, nonce });
      const raw = await walletClient.signTransaction(request);
      return { hash: keccak256(raw), raw };
    },
    async broadcast(raw) {
      try {
        return await publicClient.sendRawTransaction({ serializedTransaction: raw });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (NON_FATAL_BROADCAST_RE.test(msg)) return keccak256(raw);
        throw err;
      }
    },
    async getReceipt(hash) {
      try {
        const r = await publicClient.getTransactionReceipt({ hash });
        return r.status === "success" ? "success" : "reverted";
      } catch (err) {
        if (err instanceof TransactionReceiptNotFoundError) return "pending";
        throw err;
      }
    },
  };
}
