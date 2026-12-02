/**
 * Quote tokens per chain: what a wallet PAYS with when it buys a token. Used by the buy import (a token increase only
 * counts as a buy when the wallet paid with one of these, or with native HYPE) and by the automatic token list (quote
 * tokens are never offered on the Call Desk). Addresses are contract identifiers (not URLs or secrets), lowercase.
 *
 * Elysium mainnet 99901, decided 2026-12-03 (head dev: "all" of HYPE, KNTQ and stablecoins count as payment).
 * Evidence, 2026-12-03:
 *   - WHYPE and USDC are the canonical addresses on Kinetiq's docs (elysium.kinetiq.xyz/docs/contract-addresses);
 *   - `name()/symbol()/decimals()` read on chain: WHYPE "WHYPE"/18 (supply == HYPE held, ≈80k), USDC "USDC"/6,
 *     KNTQ "Kinetiq Governance Token"/18;
 *   - DexScreener `elysium` pairs: memecoins quote mostly against WHYPE (Uniswap, Ramses, Aero) and KNTQ, some against
 *     native HYPE (Uniswap v4, no token contract → the `tx.value` branch in callouts/buys.ts) and USDC.
 * Consequence: KNTQ is a quote token, so it cannot be called and never enters the automatic list.
 * NOT quote tokens (look-alikes, blocked in supabase/ops/block_elysium_tokens.sql): "WHYPE" 0x5ab3…fa11 (elyspump's own
 * wrapper) and 0x01f5…90da, "USDH" 0x5a93…7b95 (unverified, 1e29 supply). A buy paid with one of them is missed.
 * TODO(decision): T3 — owner confirms this set ([ASUMSI] until then).
 */
import { MAINNET_CHAIN_ID } from "@/lib/chain/chains";

export const QUOTE_TOKENS: Readonly<Record<number, readonly string[]>> = {
  [MAINNET_CHAIN_ID]: [
    "0xba876237b0f021a6c6d852d6c26e107997cc5e81", // WHYPE, wrapped HYPE (18 decimals)
    "0xb47c4c8f73f009cc0c0d3f92b388d13e293f0b65", // USDC (6 decimals)
    "0xe45a355d9e9cad2ad85f2d03e3ee3102a036acf0", // KNTQ, Kinetiq Governance Token (18 decimals)
  ],
};

/** Lowercase quote token addresses for a chain; empty for chains without a table (testnet, mock ids). Pure. */
export function quoteTokensFor(chainId: number): ReadonlySet<string> {
  return new Set(QUOTE_TOKENS[chainId] ?? []);
}

/** True when the chain has a quote table, i.e. buys can be recognised there. Pure. */
export function hasQuoteTokens(chainId: number): boolean {
  return (QUOTE_TOKENS[chainId]?.length ?? 0) > 0;
}
