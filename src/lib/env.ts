import "server-only";

/**
 * Server-side environment access for FADEMAN (Elysium edition 2026-12-03; before: Robinhood Chain v2 2026-11-14, first edition 2026-11-06).
 *
 * Rules (CLAUDE.md "Aturan keamanan" #1, ARCHITECTURE.md §9):
 * - This is the ONLY module that reads secret env vars.
 * - No fallback values. Missing or invalid values throw `EnvError` on first access
 *   and in `src/instrumentation.ts` at server start.
 * - Error messages list variable NAMES only, never values.
 *
 * Client-safe NEXT_PUBLIC_* values live in `src/lib/public-env.ts`.
 */

import type { CalloutSourceName, ChainProvider, NewsletterProvider, PayoutMode, PriceProvider, TokenListSourceName } from "@/lib/env-types";
import { SUPPORTED_CHAIN_IDS, TESTNET_CHAIN_ID, MAINNET_CHAIN_ID } from "@/lib/chain/chains";
export type { CalloutSourceName, ChainProvider, NewsletterProvider, PayoutMode, PriceProvider, TokenListSourceName };

export interface Env {
  nodeEnv: "development" | "production" | "test";
  isProduction: boolean;
  supabaseUrl: string;
  supabaseAnonKey: string;
  supabaseServiceRoleKey: string;
  appUrl: string;
  chainProvider: ChainProvider;
  /** Numeric chain id (CHAIN_ID). Must equal NEXT_PUBLIC_CHAIN_ID. */
  chainId: number;
  /** JSON-RPC URL; null while CHAIN_PROVIDER=mock. May carry an API key → secret. */
  chainRpcUrl: string | null;
  /** $FADE ERC-20 address, lowercase; null while T2 is undecided (allowed only with CHAIN_PROVIDER=mock). */
  fadeToken: `0x${string}` | null;
  /** Dispenser EOA private key (0x + 64 hex); null while PAYOUT_MODE=dry_run. Never logged. */
  dispenserPrivateKey: `0x${string}` | null;
  payoutMode: PayoutMode;
  priceProvider: PriceProvider;
  cronSecret: string;
  sessionSecret: string;
  newsletterProvider: NewsletterProvider;
  newsletterApiKey: string | null;
  /** Enabled outside call sources (CALLOUT_SOURCES, comma separated); empty = import off. */
  calloutSources: readonly CalloutSourceName[];
  /** Fast test rules (TEST_RULES=1); allowed only while PAYOUT_MODE=dry_run. */
  testRules: boolean;
  /** Automatic Call Desk token list sources (TOKEN_LIST_SOURCES, comma separated); empty = refresh-tokens is a no-op. */
  tokenListSources: readonly TokenListSourceName[];
}

export type RawEnv = Record<string, string | undefined>;

export class EnvError extends Error {
  readonly problems: readonly string[];
  constructor(problems: readonly string[]) {
    super(`Invalid environment:\n  - ${problems.join("\n  - ")}`);
    this.name = "EnvError";
    this.problems = problems;
  }
}

const PAYOUT_MODES: readonly PayoutMode[] = ["dry_run", "testnet", "mainnet"];
const CHAIN_PROVIDERS: readonly ChainProvider[] = ["mock", "rpc"];
const PRICE_PROVIDERS: readonly PriceProvider[] = ["mock", "dexscreener"];
const NEWSLETTER_PROVIDERS: readonly NewsletterProvider[] = ["noop", "buttondown", "beehiiv", "mailchimp"];

const CALLOUT_SOURCES: readonly CalloutSourceName[] = ["mock", "rpc"];
const TOKEN_LIST_SOURCES: readonly TokenListSourceName[] = ["dexscreener", "activity"];

const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;
const PRIVATE_KEY_RE = /^0x[0-9a-fA-F]{64}$/;
const CHAIN_ID_RE = /^[1-9][0-9]{0,9}$/;

function str(raw: RawEnv, name: string): string | null {
  const v = raw[name];
  if (v === undefined) return null;
  const t = v.trim();
  return t.length === 0 ? null : t;
}

function isUrl(v: string): boolean {
  try {
    const u = new URL(v);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

function oneOf<T extends string>(raw: RawEnv, name: string, allowed: readonly T[], problems: string[]): T | null {
  const v = str(raw, name);
  if (v === null) {
    problems.push(`${name} is required (one of: ${allowed.join(", ")})`);
    return null;
  }
  if (!(allowed as readonly string[]).includes(v)) {
    problems.push(`${name} must be one of: ${allowed.join(", ")}`);
    return null;
  }
  return v as T;
}

/**
 * Pure validator. Takes a raw key/value map and returns a typed `Env`,
 * or throws `EnvError` listing every problem at once. Unit-tested in isolation.
 */
export function validateEnv(raw: RawEnv): Env {
  const problems: string[] = [];

  const nodeEnvRaw = str(raw, "NODE_ENV");
  const nodeEnv: Env["nodeEnv"] = nodeEnvRaw === "production" || nodeEnvRaw === "test" ? nodeEnvRaw : "development";
  const isProduction = nodeEnv === "production" || str(raw, "VERCEL_ENV") === "production";

  const supabaseUrl = str(raw, "NEXT_PUBLIC_SUPABASE_URL");
  if (!supabaseUrl || !isUrl(supabaseUrl)) problems.push("NEXT_PUBLIC_SUPABASE_URL must be an http(s) URL");

  const supabaseAnonKey = str(raw, "NEXT_PUBLIC_SUPABASE_ANON_KEY");
  if (!supabaseAnonKey) problems.push("NEXT_PUBLIC_SUPABASE_ANON_KEY is required");

  const supabaseServiceRoleKey = str(raw, "SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseServiceRoleKey) problems.push("SUPABASE_SERVICE_ROLE_KEY is required");

  const appUrl = str(raw, "NEXT_PUBLIC_APP_URL");
  if (!appUrl || !isUrl(appUrl)) problems.push("NEXT_PUBLIC_APP_URL must be an http(s) URL");

  const payoutMode = oneOf(raw, "PAYOUT_MODE", PAYOUT_MODES, problems);
  const chainProvider = oneOf(raw, "CHAIN_PROVIDER", CHAIN_PROVIDERS, problems);
  const priceProvider = oneOf(raw, "PRICE_PROVIDER", PRICE_PROVIDERS, problems);
  const newsletterProvider = oneOf(raw, "NEWSLETTER_PROVIDER", NEWSLETTER_PROVIDERS, problems);

  // --- Chain id: CHAIN_ID (server) must equal NEXT_PUBLIC_CHAIN_ID (client) ---
  const chainIdRaw = str(raw, "CHAIN_ID");
  let chainId: number | null = null;
  if (chainIdRaw === null) problems.push(`CHAIN_ID is required (${TESTNET_CHAIN_ID} testnet | ${MAINNET_CHAIN_ID} mainnet)`);
  else if (!CHAIN_ID_RE.test(chainIdRaw)) problems.push("CHAIN_ID must be a positive integer");
  else chainId = Number(chainIdRaw);
  const publicChainIdRaw = str(raw, "NEXT_PUBLIC_CHAIN_ID");
  if (publicChainIdRaw === null) problems.push("NEXT_PUBLIC_CHAIN_ID is required and must equal CHAIN_ID");
  else if (chainIdRaw !== null && publicChainIdRaw !== chainIdRaw) problems.push("NEXT_PUBLIC_CHAIN_ID must equal CHAIN_ID");
  // [ASUMSI] with a mock chain any positive id is accepted (local QA); a real RPC needs a supported chain.
  if (chainProvider === "rpc" && chainId !== null && !SUPPORTED_CHAIN_IDS.includes(chainId))
    problems.push(`CHAIN_ID must be ${MAINNET_CHAIN_ID} (mainnet) or ${TESTNET_CHAIN_ID} (testnet) when CHAIN_PROVIDER=rpc`);

  const chainRpcUrl = str(raw, "CHAIN_RPC_URL");
  if (chainProvider === "rpc" && (!chainRpcUrl || !isUrl(chainRpcUrl))) problems.push("CHAIN_RPC_URL must be an http(s) URL when CHAIN_PROVIDER=rpc");

  const fadeTokenRaw = str(raw, "NEXT_PUBLIC_FADE_TOKEN");
  if (fadeTokenRaw !== null && !ADDRESS_RE.test(fadeTokenRaw)) problems.push("NEXT_PUBLIC_FADE_TOKEN must be a 0x address (40 hex)");
  // Pre-launch mode (owner decision 2026-11-08, Phase 5): the token may be empty while PAYOUT_MODE=dry_run, even on a
  // real chain. The site runs with the CA box "Contract address to be announced at launch" and the desk closed (`deskClosed()` → createCall
  // answers 403 `desk_closed`, holdsMinimum → false). Any payout mode needs the token: distribute transfers it.
  if (fadeTokenRaw === null && payoutMode !== null && payoutMode !== "dry_run") problems.push("NEXT_PUBLIC_FADE_TOKEN is required when PAYOUT_MODE is not dry_run");

  const dispenserRaw = str(raw, "DISPENSER_PRIVATE_KEY");
  if (payoutMode !== null && payoutMode !== "dry_run") {
    if (!dispenserRaw) problems.push("DISPENSER_PRIVATE_KEY is required when PAYOUT_MODE is not dry_run");
    else if (!PRIVATE_KEY_RE.test(dispenserRaw)) problems.push("DISPENSER_PRIVATE_KEY must be 0x + 64 hex");
  }

  const cronSecret = str(raw, "CRON_SECRET");
  if (!cronSecret || cronSecret.length < 16) problems.push("CRON_SECRET must be at least 16 characters");

  const sessionSecret = str(raw, "SESSION_SECRET");
  if (!sessionSecret || sessionSecret.length < 32) problems.push("SESSION_SECRET must be at least 32 characters");

  const newsletterApiKey = str(raw, "NEWSLETTER_API_KEY");
  if (newsletterProvider !== null && newsletterProvider !== "noop" && !newsletterApiKey)
    problems.push("NEWSLETTER_API_KEY is required when NEWSLETTER_PROVIDER is not noop");

  // --- Outside call import (F6). Empty = off. ---
  const calloutSources: CalloutSourceName[] = [];
  const calloutSourcesRaw = str(raw, "CALLOUT_SOURCES");
  if (calloutSourcesRaw !== null) {
    for (const part of calloutSourcesRaw.split(",").map((p) => p.trim()).filter(Boolean)) {
      if (!(CALLOUT_SOURCES as readonly string[]).includes(part)) problems.push(`CALLOUT_SOURCES entries must be one of: ${CALLOUT_SOURCES.join(", ")}`);
      else if (!calloutSources.includes(part as CalloutSourceName)) calloutSources.push(part as CalloutSourceName);
    }
  }
  if (isProduction && calloutSources.includes("mock")) problems.push("CALLOUT_SOURCES=mock is not allowed in production");
  // Buys are read from the chain RPC and recognised by the quote tokens of the mainnet (src/lib/chain/quote-tokens.ts).
  if (calloutSources.includes("rpc")) {
    if (chainProvider !== null && chainProvider !== "rpc") problems.push("CALLOUT_SOURCES=rpc requires CHAIN_PROVIDER=rpc");
    if (chainId !== null && chainId !== MAINNET_CHAIN_ID) problems.push(`CALLOUT_SOURCES=rpc requires CHAIN_ID=${MAINNET_CHAIN_ID}`);
  }

  // --- Automatic Call Desk token list (docs/PLAN-AUTO-TOKEN-LIST.md). Empty = off. ---
  const tokenListSources: TokenListSourceName[] = [];
  const tokenListRaw = str(raw, "TOKEN_LIST_SOURCES");
  if (tokenListRaw !== null) {
    for (const part of tokenListRaw.split(",").map((p) => p.trim()).filter(Boolean)) {
      if (!(TOKEN_LIST_SOURCES as readonly string[]).includes(part)) problems.push(`TOKEN_LIST_SOURCES entries must be one of: ${TOKEN_LIST_SOURCES.join(", ")}`);
      else if (!tokenListSources.includes(part as TokenListSourceName)) tokenListSources.push(part as TokenListSourceName);
    }
  }
  // Market data for every source comes from DexScreener, which indexes the mainnet only.
  if (tokenListSources.length > 0 && chainId !== null && chainId !== MAINNET_CHAIN_ID)
    problems.push(`TOKEN_LIST_SOURCES requires CHAIN_ID=${MAINNET_CHAIN_ID} (DexScreener does not index the testnet)`);
  if (priceProvider === "dexscreener" && chainId !== null && chainId !== MAINNET_CHAIN_ID)
    problems.push(`PRICE_PROVIDER=dexscreener requires CHAIN_ID=${MAINNET_CHAIN_ID} (DexScreener does not index the testnet); use PRICE_PROVIDER=mock`);

  // --- Fast test rules (owner decision 2026-11-09): only while nothing is paid out. ---
  const testRulesRaw = str(raw, "TEST_RULES");
  const testRules = testRulesRaw === "1" || testRulesRaw === "true";
  if (testRulesRaw !== null && !testRules && testRulesRaw !== "0" && testRulesRaw !== "false") problems.push("TEST_RULES must be 1/true or 0/false");
  if (testRules && payoutMode !== null && payoutMode !== "dry_run") problems.push("TEST_RULES is only allowed while PAYOUT_MODE=dry_run");

  // --- Mock/production guards (owner rule R4, ARCHITECTURE.md §9) ---
  // Owner decision 2026-11-06 (Phase 4B): a mock PRICE source is allowed together with a real chain while
  // PAYOUT_MODE=testnet, because DexScreener does not index the testnet. Never on mainnet; the chain is never mocked outside dry_run.
  const mockPriceOnTestnet = priceProvider === "mock" && payoutMode === "testnet";
  if (isProduction && chainProvider === "mock") problems.push("CHAIN_PROVIDER=mock is not allowed in production");
  if (isProduction && priceProvider === "mock" && !mockPriceOnTestnet) problems.push("PRICE_PROVIDER=mock is not allowed in production (except with PAYOUT_MODE=testnet)");
  if (payoutMode !== null && payoutMode !== "dry_run" && chainProvider === "mock") problems.push(`PAYOUT_MODE=${payoutMode} cannot be combined with a mock provider`);
  if (payoutMode === "mainnet" && priceProvider === "mock") problems.push("PAYOUT_MODE=mainnet cannot be combined with a mock provider");
  if (payoutMode !== null && payoutMode !== "dry_run" && chainProvider !== "rpc") problems.push(`PAYOUT_MODE=${payoutMode} requires CHAIN_PROVIDER=rpc`);
  if (payoutMode === "testnet" && chainId !== null && chainId !== TESTNET_CHAIN_ID) problems.push(`PAYOUT_MODE=testnet requires CHAIN_ID=${TESTNET_CHAIN_ID}`);
  if (payoutMode === "mainnet" && chainId !== null && chainId !== MAINNET_CHAIN_ID) problems.push(`PAYOUT_MODE=mainnet requires CHAIN_ID=${MAINNET_CHAIN_ID}`);

  if (problems.length > 0) throw new EnvError(problems);

  return {
    nodeEnv,
    isProduction,
    supabaseUrl: supabaseUrl as string,
    supabaseAnonKey: supabaseAnonKey as string,
    supabaseServiceRoleKey: supabaseServiceRoleKey as string,
    appUrl: appUrl as string,
    chainProvider: chainProvider as ChainProvider,
    chainId: chainId as number,
    chainRpcUrl: chainProvider === "rpc" ? chainRpcUrl : null,
    fadeToken: fadeTokenRaw === null ? null : (fadeTokenRaw.toLowerCase() as `0x${string}`),
    dispenserPrivateKey: payoutMode === "dry_run" ? null : (dispenserRaw as `0x${string}`),
    payoutMode: payoutMode as PayoutMode,
    priceProvider: priceProvider as PriceProvider,
    cronSecret: cronSecret as string,
    sessionSecret: sessionSecret as string,
    newsletterProvider: newsletterProvider as NewsletterProvider,
    newsletterApiKey: newsletterProvider === "noop" ? null : newsletterApiKey,
    calloutSources,
    testRules,
    tokenListSources,
  };
}

let cached: Env | null = null;

/** Validated env, computed once per process. Throws `EnvError` if anything is missing or inconsistent. */
export function getEnv(): Env {
  if (cached === null) cached = validateEnv(process.env);
  return cached;
}

/**
 * Pre-launch: a real chain without a configured $FADE token. Nobody can meet the minimum hold, so the desk is closed
 * (`desk_closed`). With a mock chain the token is irrelevant (local QA). Pure.
 */
export function deskClosed(env: Pick<Env, "fadeToken" | "chainProvider">): boolean {
  return env.fadeToken === null && env.chainProvider !== "mock";
}

/** True when an outside call source is switched on (CALLOUT_SOURCES). Pure. */
export function calloutSourceEnabled(env: Pick<Env, "calloutSources">, name: CalloutSourceName): boolean {
  return env.calloutSources.includes(name);
}

/** Test hook: drop the cached value so the next `getEnv()` re-reads `process.env`. */
export function resetEnvCache(): void {
  cached = null;
}
