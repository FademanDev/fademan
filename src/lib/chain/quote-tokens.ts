/**
 * Quote tokens per chain: what a wallet PAYS with when it buys a token. Used by the buy import (a token increase only
 * counts as a buy when the wallet paid with one of these, or with native ETH) and by the automatic token list (quote
 * tokens are never offered on the Call Desk). Addresses are contract identifiers (not URLs or secrets), lowercase.
 *
 * Evidence, 2026-11-14 (.tmp-check/probe-quotes.mjs, 213 Robinhood Chain pairs on DexScreener): USDG quotes 67 pairs
 * ($12.2M liquidity), WETH 55 pairs ($11.7M), native ETH 31 pairs (Uniswap v4, no token contract). `symbol()` and
 * `decimals()` read on chain: USDG / 6, WETH / 18. Memecoins paired against tokenized stocks (SPY, GME, AMC, …) are a
 * known gap: a buy paid with a stock token has no quote leg and is not imported.
 * TODO(decision): T3 — owner confirms this set ([ASUMSI] until then).
 */
import { MAINNET_CHAIN_ID } from "@/lib/chain/chains";

export const QUOTE_TOKENS: Readonly<Record<number, readonly string[]>> = {
  [MAINNET_CHAIN_ID]: [
    "0x0bd7d308f8e1639fab988df18a8011f41eacad73", // WETH (18 decimals)
    "0x5fc5360d0400a0fd4f2af552add042d716f1d168", // USDG, Global Dollar (6 decimals)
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
