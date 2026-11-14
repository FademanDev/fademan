/**
 * Brand constants shared by metadata and UI copy.
 * TOKEN_SYMBOL is the only place the ticker is written (TODO(decision): T1 — $FADE vs $FADEMAN / $WRONG).
 */
export const BRAND_NAME = "FADEMAN";
export const TOKEN_SYMBOL = "$FADE"; // TODO(decision): T1
/** Template line 3 with "Solana" → "Robinhood Chain" (copy decision D5, again since 2026-11-14). */
export const SITE_DESCRIPTION =
  "FADEMAN: a Robinhood Chain prediction arena where holders log their own 24h calls and the most wrong get the daily airdrop.";
/** Footer disclaimer, verbatim and mandatory (PRD NF8). Never edit. */
export const DISCLAIMER =
  "$FADE is a meme token with no promise of value. Nothing on this page is trading advice, including the calls on the leaderboard.";
/** Theme colour for browser chrome; same value as --color-felt in globals.css. */
export const THEME_COLOR_FELT = "#0f2620";
/** Wallet setup help shown when no browser wallet is found (official Robinhood Chain docs). */
export const WALLET_HELP_URL = "https://docs.robinhood.com/chain/add-network-to-wallet";
/** CA box / footer text while `NEXT_PUBLIC_FADE_TOKEN` is empty (owner wording 2026-11-09; TODO(decision): T2). */
export const CA_PENDING = "Contract address to be announced at launch";
/** Official X account (owner decision 2026-11-09). Telegram link removed the same day. */
export const X_URL = "https://x.com/TheFadeArena";
export const X_HANDLE = "@TheFadeArena";
