/** Read-only Solana access needed by the game (balance + mint decimals). Transfers live in payout.ts. */
export interface SolanaReader {
  readonly name: string;
  /** Balance of `mint` held by `owner`, in token units (not raw). 0 when no token account. */
  getTokenBalance(owner: string, mint: string): Promise<number>;
  /** Decimals from the mint account on-chain. */
  getMintDecimals(mint: string): Promise<number>;
}
