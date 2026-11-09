import "server-only";

/**
 * Server-side environment access for FADEMAN (Solana edition; back from Robinhood Chain on 2026-11-09).
 *
 * Rules (CLAUDE.md "Aturan keamanan" #1, ARCHITECTURE.md §9):
 * - This is the ONLY module that reads secret env vars.
 * - No fallback values. Missing or invalid values throw `EnvError` on first access
 *   and in `src/instrumentation.ts` at server start.
 * - Error messages list variable NAMES only, never values.
 *
 * Client-safe NEXT_PUBLIC_* values live in `src/lib/public-env.ts`.
 */

import type { CalloutSourceName, NewsletterProvider, PayoutMode, PriceProvider, SolanaCluster, SolanaProvider, TokenListSourceName } from "@/lib/env-types";
export type { CalloutSourceName, NewsletterProvider, PayoutMode, PriceProvider, SolanaCluster, SolanaProvider, TokenListSourceName };

export interface Env {
  nodeEnv: "development" | "production" | "test";
  isProduction: boolean;
  supabaseUrl: string;
  supabaseAnonKey: string;
  supabaseServiceRoleKey: string;
  appUrl: string;
  /** Target cluster (NEXT_PUBLIC_SOLANA_CLUSTER). */
  solanaCluster: SolanaCluster;
  solanaProvider: SolanaProvider;
  /** Helius RPC URL (carries the API key → secret); null while SOLANA_PROVIDER=mock. */
  heliusRpcUrl: string | null;
  /** $FADE mint, base58; null pre-launch (allowed only while PAYOUT_MODE=dry_run) or with a mock chain. */
  fadeMint: string | null;
  /** Dispenser secret key (base58 or JSON byte array); null while PAYOUT_MODE=dry_run. Never logged. */
  dispenserPrivateKey: string | null;
  payoutMode: PayoutMode;
  priceProvider: PriceProvider;
  cronSecret: string;
  sessionSecret: string;
  newsletterProvider: NewsletterProvider;
  newsletterApiKey: string | null;
  /** Enabled outside call sources (CALLOUT_SOURCES, comma separated); empty = import off. */
  calloutSources: readonly CalloutSourceName[];
  /** pump.fun API base (PUMPFUN_API_BASE); null unless `pumpfun` is enabled. */
  pumpfunApiBase: string | null;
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

const PAYOUT_MODES: readonly PayoutMode[] = ["dry_run", "devnet", "mainnet"];
const SOLANA_PROVIDERS: readonly SolanaProvider[] = ["mock", "helius"];
const SOLANA_CLUSTERS: readonly SolanaCluster[] = ["mainnet-beta", "devnet"];
const PRICE_PROVIDERS: readonly PriceProvider[] = ["mock", "dexscreener"];
const NEWSLETTER_PROVIDERS: readonly NewsletterProvider[] = ["noop", "buttondown", "beehiiv", "mailchimp"];
const CALLOUT_SOURCES: readonly CalloutSourceName[] = ["mock", "helius", "pumpfun"];
const TOKEN_LIST_SOURCES: readonly TokenListSourceName[] = ["dexscreener", "activity"];

const BASE58_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
/** 64-byte secret key: base58 (~87-88 chars) or a JSON byte array. Shape only; payout-solana decodes it. */
const SECRET_KEY_RE = /^(?:[1-9A-HJ-NP-Za-km-z]{80,90}|\[\s*\d{1,3}(?:\s*,\s*\d{1,3}){63}\s*\])$/;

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
  const solanaProvider = oneOf(raw, "SOLANA_PROVIDER", SOLANA_PROVIDERS, problems);
  const solanaCluster = oneOf(raw, "NEXT_PUBLIC_SOLANA_CLUSTER", SOLANA_CLUSTERS, problems);
  const priceProvider = oneOf(raw, "PRICE_PROVIDER", PRICE_PROVIDERS, problems);
  const newsletterProvider = oneOf(raw, "NEWSLETTER_PROVIDER", NEWSLETTER_PROVIDERS, problems);

  const heliusRpcUrl = str(raw, "HELIUS_RPC_URL");
  if (solanaProvider === "helius" && (!heliusRpcUrl || !isUrl(heliusRpcUrl))) problems.push("HELIUS_RPC_URL must be an http(s) URL when SOLANA_PROVIDER=helius");

  const fadeMint = str(raw, "NEXT_PUBLIC_FADE_MINT");
  if (fadeMint !== null && !BASE58_RE.test(fadeMint)) problems.push("NEXT_PUBLIC_FADE_MINT must be a base58 address");
  // Pre-launch mode (2026-11-08, kept for Solana): the mint may be empty while PAYOUT_MODE=dry_run, even on a real
  // cluster. The desk is closed (`deskClosed()`), holdsMinimum → false. Any payout mode needs the mint.
  if (fadeMint === null && payoutMode !== null && payoutMode !== "dry_run") problems.push("NEXT_PUBLIC_FADE_MINT is required when PAYOUT_MODE is not dry_run");

  const dispenserRaw = str(raw, "SOLANA_DISPENSER_PRIVATE_KEY");
  if (payoutMode !== null && payoutMode !== "dry_run") {
    if (!dispenserRaw) problems.push("SOLANA_DISPENSER_PRIVATE_KEY is required when PAYOUT_MODE is not dry_run");
    else if (!SECRET_KEY_RE.test(dispenserRaw)) problems.push("SOLANA_DISPENSER_PRIVATE_KEY must be a 64-byte secret key (base58 or JSON array)");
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
  if (calloutSources.includes("helius") && solanaProvider !== "helius") problems.push("CALLOUT_SOURCES=helius requires SOLANA_PROVIDER=helius");
  const pumpfunApiBase = str(raw, "PUMPFUN_API_BASE");
  if (calloutSources.includes("pumpfun") && (!pumpfunApiBase || !isUrl(pumpfunApiBase)))
    problems.push("PUMPFUN_API_BASE must be an http(s) URL when CALLOUT_SOURCES includes pumpfun");

  // --- Automatic Call Desk token list (docs/PLAN-AUTO-TOKEN-LIST.md v0.4). Empty = off. ---
  const tokenListSources: TokenListSourceName[] = [];
  const tokenListRaw = str(raw, "TOKEN_LIST_SOURCES");
  if (tokenListRaw !== null) {
    for (const part of tokenListRaw.split(",").map((p) => p.trim()).filter(Boolean)) {
      if (part === "jupiter") problems.push("TOKEN_LIST_SOURCES=jupiter is not built yet (optional in the plan); use dexscreener, activity");
      else if (!(TOKEN_LIST_SOURCES as readonly string[]).includes(part)) problems.push(`TOKEN_LIST_SOURCES entries must be one of: ${TOKEN_LIST_SOURCES.join(", ")}`);
      else if (!tokenListSources.includes(part as TokenListSourceName)) tokenListSources.push(part as TokenListSourceName);
    }
  }
  // Market data for every source comes from DexScreener, which does not index devnet.
  if (tokenListSources.length > 0 && solanaCluster !== null && solanaCluster !== "mainnet-beta")
    problems.push("TOKEN_LIST_SOURCES requires NEXT_PUBLIC_SOLANA_CLUSTER=mainnet-beta (DexScreener does not index devnet)");

  // --- Fast test rules (owner decision 2026-11-09): only while nothing is paid out. ---
  const testRulesRaw = str(raw, "TEST_RULES");
  const testRules = testRulesRaw === "1" || testRulesRaw === "true";
  if (testRulesRaw !== null && !testRules && testRulesRaw !== "0" && testRulesRaw !== "false") problems.push("TEST_RULES must be 1/true or 0/false");
  if (testRules && payoutMode !== null && payoutMode !== "dry_run") problems.push("TEST_RULES is only allowed while PAYOUT_MODE=dry_run");

  // --- Mock/production guards (owner rule R4, ARCHITECTURE.md §9) ---
  // A mock PRICE source is allowed in production only with PAYOUT_MODE=devnet (DexScreener does not index devnet),
  // mirroring the 4B testnet exception. The chain is never mocked in production.
  const mockPriceOnDevnet = priceProvider === "mock" && payoutMode === "devnet";
  if (isProduction && solanaProvider === "mock") problems.push("SOLANA_PROVIDER=mock is not allowed in production");
  if (isProduction && priceProvider === "mock" && !mockPriceOnDevnet) problems.push("PRICE_PROVIDER=mock is not allowed in production (except with PAYOUT_MODE=devnet)");
  if (payoutMode !== null && payoutMode !== "dry_run" && solanaProvider !== "helius") problems.push(`PAYOUT_MODE=${payoutMode} requires SOLANA_PROVIDER=helius`);
  if (payoutMode === "mainnet" && priceProvider === "mock") problems.push("PAYOUT_MODE=mainnet cannot be combined with a mock provider");
  if (payoutMode === "devnet" && solanaCluster !== null && solanaCluster !== "devnet") problems.push("PAYOUT_MODE=devnet requires NEXT_PUBLIC_SOLANA_CLUSTER=devnet");
  if (payoutMode === "mainnet" && solanaCluster !== null && solanaCluster !== "mainnet-beta") problems.push("PAYOUT_MODE=mainnet requires NEXT_PUBLIC_SOLANA_CLUSTER=mainnet-beta");
  if (priceProvider === "dexscreener" && solanaCluster === "devnet") problems.push("PRICE_PROVIDER=dexscreener does not index devnet; use PRICE_PROVIDER=mock on devnet");
  if (payoutMode === "mainnet" && heliusRpcUrl && /devnet/i.test(heliusRpcUrl)) problems.push("PAYOUT_MODE=mainnet cannot use a devnet HELIUS_RPC_URL");
  if (payoutMode === "devnet" && heliusRpcUrl && /mainnet/i.test(heliusRpcUrl)) problems.push("PAYOUT_MODE=devnet cannot use a mainnet HELIUS_RPC_URL");

  if (problems.length > 0) throw new EnvError(problems);

  return {
    nodeEnv,
    isProduction,
    supabaseUrl: supabaseUrl as string,
    supabaseAnonKey: supabaseAnonKey as string,
    supabaseServiceRoleKey: supabaseServiceRoleKey as string,
    appUrl: appUrl as string,
    solanaCluster: solanaCluster as SolanaCluster,
    solanaProvider: solanaProvider as SolanaProvider,
    heliusRpcUrl: solanaProvider === "helius" ? heliusRpcUrl : null,
    fadeMint,
    dispenserPrivateKey: payoutMode === "dry_run" ? null : dispenserRaw,
    payoutMode: payoutMode as PayoutMode,
    priceProvider: priceProvider as PriceProvider,
    cronSecret: cronSecret as string,
    sessionSecret: sessionSecret as string,
    newsletterProvider: newsletterProvider as NewsletterProvider,
    newsletterApiKey: newsletterProvider === "noop" ? null : newsletterApiKey,
    calloutSources,
    pumpfunApiBase: calloutSources.includes("pumpfun") ? pumpfunApiBase : null,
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
 * Pre-launch: a real cluster without a configured $FADE mint. Nobody can meet the minimum hold, so the desk is closed
 * (`desk_closed`). With a mock chain the mint is irrelevant (local QA). Pure.
 */
export function deskClosed(env: Pick<Env, "fadeMint" | "solanaProvider">): boolean {
  return env.fadeMint === null && env.solanaProvider !== "mock";
}

/** True when an outside call source is switched on (CALLOUT_SOURCES). Pure. */
export function calloutSourceEnabled(env: Pick<Env, "calloutSources">, name: CalloutSourceName): boolean {
  return env.calloutSources.includes(name);
}

/** Test hook: drop the cached value so the next `getEnv()` re-reads `process.env`. */
export function resetEnvCache(): void {
  cached = null;
}
