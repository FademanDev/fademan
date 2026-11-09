/**
 * Canonical UI/API messages. Source: USER_FLOWS.md §3.2, §14 (template text where marked).
 * Numbers are interpolated from rules.ts so a T3 decision changes them in one place.
 */
import { MAX_CALLS_PER_DAY, MIN_HOLD_FADE, MIN_LIQUIDITY_USD } from "@/lib/rules";
import { TOKEN_SYMBOL } from "@/lib/brand";

const n = (v: number) => v.toLocaleString("en-US");
const usdK = (v: number) => `$${Math.round(v / 1000)}K`;

export const MSG = {
  // auth
  auth_required: "Connect and sign in to log a call.",
  auth_declined: "Signature declined. Nothing was sent.",
  auth_expired: "That sign-in request expired. Try again.",
  auth_mismatch: "Signature didn't match this wallet.",
  auth_session_expired: "Session expired. Sign in again.",
  // wallet (USER_FLOWS §14, [ASUMSI] 2026-11-06)
  wallet_empty: "No browser wallet found.",
  /** [ASUMSI] a connected wallet without signMessage support (some hardware/watch-only setups). */
  wallet_cannot_sign: "This wallet can't sign messages. Try Phantom, Solflare or Backpack.",
  // call desk (USER_FLOWS §3.2)
  call_invalid: "Check the call: confidence 50–100, thesis up to 80 characters.",
  token_not_open: (symbol: string) => `${symbol} is not open for calls.`,
  token_excluded: (symbol: string) => `${symbol} is excluded from the desk.`,
  token_is_fade: `No calls on ${TOKEN_SYMBOL} itself.`,
  daily_limit: `Desk closed for today: ${MAX_CALLS_PER_DAY} calls per wallet per UTC day. Opens again at 00:00 UTC.`,
  token_cooldown: (symbol: string) => `You already have a call on ${symbol} inside the last 24h. Pick another token.`,
  below_min_hold: `This wallet holds less than ${n(MIN_HOLD_FADE)} ${TOKEN_SYMBOL}. Top up to open the desk.`,
  price_unavailable: "Fademan couldn't read the market cap right now. Try again in a minute.",
  excluded_liquidity: (symbol: string) =>
    `Logged, but excluded: ${symbol} had under ${usdK(MIN_LIQUIDITY_USD)} liquidity at call time. It won't count.`,
  rate_limited: "Too many requests. Slow down.",
  generic: "Something broke on the desk. Nothing was locked. Try again.",
  locked: "Locked. Your call settles in 24h.",
  desk_gated_anon: `Connect a wallet holding ${n(MIN_HOLD_FADE)} ${TOKEN_SYMBOL} to open the desk.`,
  /** Pre-launch (no $FADE contract configured). Same words as the tape's empty line (template). [ASUMSI] 2026-11-08 */
  desk_closed: "The desk opens at launch.",
  desk_gated_nosession: "Sign in to log a call.",
  desk_note: "Once locked, a call cannot be edited or deleted. Wrong calls count toward your rank the same way right ones do.",
  calls_left: (left: number) => `${left} of ${MAX_CALLS_PER_DAY} calls left today (UTC).`,
  bad_origin: "Request blocked: unexpected origin.",
  // callouts (template lines 380-430 verbatim; Solana edition 2026-11-09)
  co_not_linked: "Not linked.",
  co_waiting_signature: "Waiting for signature…",
  co_linked: (addr: string) => `Signature verified. Profile ${addr} linked.`,
  co_empty: "Link a profile to see your callouts here. Each one becomes an UP call.",
  /** [ASUMSI] 2026-11-09 (not in the template) */
  co_sign_in_first: "Sign in to link your pump.fun callouts.",
  /** [ASUMSI] owner decision 2026-11-09: the one line added to the template section (buys count via Helius). */
  co_buys_count: "Buys from your linked wallet count as UP calls too.",
  co_unlinked: "Unlinked. New callouts are no longer imported.",
  co_degraded: "Callout import is delayed. Linked callouts are picked up when it recovers.",
  co_wrong_wallet: "Switch to the signed-in wallet to link it.",
  // newsletter (USER_FLOWS §10)
  news_invalid: "Enter a full email address, like you@example.com.",
  news_ok: "You're on the list. Check your inbox to confirm.",
  news_rate: "Too many signups from this connection. Try again in a few minutes.",
  news_provider_down: "The mailing list didn't answer. Try again later.",
} as const;
