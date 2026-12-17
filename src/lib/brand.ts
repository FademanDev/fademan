/**
 * Brand constants shared by metadata and UI copy.
 * TOKEN_SYMBOL is the only place the ticker is written (TODO(decision): T1 — $FADE vs $FADEMAN / $WRONG).
 */
export const BRAND_NAME = "FADEMAN";
export const TOKEN_SYMBOL = "$FADE"; // TODO(decision): T1
/** Template line 3 with "Solana" → "Elysium" (copy decision D5; Robinhood Chain 2026-11-14, Elysium since 2026-12-03). */
export const SITE_DESCRIPTION =
  "FADEMAN: an Elysium prediction arena where holders log their own 24h calls and the most wrong get the daily airdrop.";
/** Footer disclaimer, verbatim and mandatory (PRD NF8). Never edit. */
export const DISCLAIMER =
  "$FADE is a meme token with no promise of value. Nothing on this page is trading advice, including the calls on the leaderboard.";
/** Theme colour for browser chrome; same value as --color-felt in globals.css. */
export const THEME_COLOR_FELT = "#0f2620";
/** Wallet setup help shown when no browser wallet is found (official Kinetiq docs, "Connecting to Elysium"). */
export const WALLET_HELP_URL = "https://elysium.kinetiq.xyz/docs/connecting-to-elysium";
/** CA box / footer text while `NEXT_PUBLIC_FADE_TOKEN` is empty (owner wording 2026-11-09; TODO(decision): T2). */
export const CA_PENDING = "Contract address to be announced at launch";
/**
 * $FADE contract address shown in the Hero CA box and the footer (owner, 2026-12-18: "CA sudah ada, tempelkan di UI
 * dulu"). Display only: public data, lowercase like every address in the app. The Call Desk and payouts still read
 * `NEXT_PUBLIC_FADE_TOKEN` (pre-launch gate), so setting this constant does not open the desk.
 * TODO(decision): read it from `NEXT_PUBLIC_FADE_TOKEN` once the owner sets that env and opens the desk.
 */
export const FADE_CA_DISPLAY = "0x48dd88453b68e8c90a7edc8f186804bfbf3758dd";
/** Official X account (owner decision 2026-11-09). Telegram link removed the same day. */
export const X_URL = "https://x.com/TheFadeArena";
export const X_HANDLE = "@TheFadeArena";
