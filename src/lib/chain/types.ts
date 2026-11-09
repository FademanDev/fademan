/** Read-only Solana access needed by the game (SPL balance + mint decimals). Transfers live in payout-solana.ts. */
export interface ChainReader {
  readonly name: "mock" | "helius";
  /** Raw balance (base units) of `mint` held by `owner` across all its token accounts; 0n when none. */
  getTokenBalanceRaw(owner: string, mint: string): Promise<bigint>;
  /** Decimals from the mint account on chain (never hardcoded); cached per mint. */
  getMintDecimals(mint: string): Promise<number>;
}
