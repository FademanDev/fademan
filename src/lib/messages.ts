/**
 * Canonical UI/API messages. Source: USER_FLOWS.md §3.2, §7.3, §14 (template text where marked).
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
  link_expired: "That link request expired. Try again.",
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
  desk_gated_nosession: "Sign in to log a call.",
  desk_note: "Once locked, a call cannot be edited or deleted. Wrong calls count toward your rank the same way right ones do.",
  calls_left: (left: number) => `${left} of ${MAX_CALLS_PER_DAY} calls left today (UTC).`,
  bad_origin: "Request blocked: unexpected origin.",
  // callouts (USER_FLOWS §7.3)
  co_bad_link: "That doesn't look like a pump.fun callout link.",
  co_not_yours: "That callout isn't from your linked wallet.",
  co_link_first: "Link your profile first.",
  co_already: "Already imported.",
  co_before_link: "Posted before you linked. Only callouts after the signature count.",
  co_same_token: "Same token inside 24h.",
  co_daily_limit: "Daily limit reached.",
  co_pumpfun_down: "pump.fun didn't answer. Try again later.",
  co_already_linked: "This wallet is already linked.",
  co_paused: "Automatic import is paused. Paste your callout link and Fademan will verify it.",
  // newsletter (USER_FLOWS §10)
  news_invalid: "Enter a full email address, like you@example.com.",
  news_ok: "You're on the list. Check your inbox to confirm.",
  news_rate: "Too many signups from this connection. Try again in a few minutes.",
  news_provider_down: "The mailing list didn't answer. Try again later.",
} as const;
