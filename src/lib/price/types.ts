/** Market cap / liquidity source behind an adapter (TODO(decision): T4). */
export interface Market {
  /** USD market cap; null when the token has no live quote (dead/unlisted). */
  mc: number | null;
  /** USD liquidity; 0 when dead. */
  liq: number;
  /** Last market cap seen before the quote disappeared, if the source knows it. */
  lastKnownMc: number | null;
  /** Adapter name, stored in calls.price_source. */
  source: string;
  /** Token symbol as the source reports it (imported callouts have no token_rules row). Optional. */
  symbol?: string | null;
  /** USD price of one token, used only to value an imported buy against MIN_BUY_USD. Optional. */
  priceUsd?: number | null;
}

export interface PriceAdapter {
  readonly name: string;
  /** Current market for a mint. Throws on transport errors (caller decides retry); returns a "dead" Market when the token is unknown. */
  getMarket(mint: string): Promise<Market>;
}
