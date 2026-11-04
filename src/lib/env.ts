import "server-only";

/**
 * Server-side environment access for FADEMAN.
 *
 * Rules (CLAUDE.md "Aturan keamanan" #1, ARCHITECTURE.md §9):
 * - This is the ONLY module that reads secret env vars.
 * - No fallback values. Missing or invalid values throw `EnvError` on first access
 *   and in `src/instrumentation.ts` at server start.
 * - Error messages list variable NAMES only, never values.
 *
 * Client-safe NEXT_PUBLIC_* values live in `src/lib/public-env.ts`.
 */

import type { NewsletterProvider, PayoutMode, PriceProvider, SolanaProvider } from "@/lib/env-types";
export type { NewsletterProvider, PayoutMode, PriceProvider, SolanaProvider };

export interface Env {
  nodeEnv: "development" | "production" | "test";
  isProduction: boolean;
  supabaseUrl: string;
  supabaseAnonKey: string;
  supabaseServiceRoleKey: string;
  appUrl: string;
  /** base58 mint, or null while T2 is undecided (allowed only with SOLANA_PROVIDER=mock). */
  fadeMint: string | null;
  solanaProvider: SolanaProvider;
  heliusRpcUrl: string | null;
  dispenserPrivateKey: string | null;
  payoutMode: PayoutMode;
  priceProvider: PriceProvider;
  priceApiKey: string | null;
  cronSecret: string;
  sessionSecret: string;
  newsletterProvider: NewsletterProvider;
  newsletterApiKey: string | null;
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
const PRICE_PROVIDERS: readonly PriceProvider[] = ["mock", "solana-tracker"];
const NEWSLETTER_PROVIDERS: readonly NewsletterProvider[] = ["noop", "buttondown", "beehiiv", "mailchimp"];

const BASE58_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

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

function oneOf<T extends string>(
  raw: RawEnv,
  name: string,
  allowed: readonly T[],
  problems: string[],
): T | null {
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
  const nodeEnv: Env["nodeEnv"] =
    nodeEnvRaw === "production" || nodeEnvRaw === "test" ? nodeEnvRaw : "development";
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
  const priceProvider = oneOf(raw, "PRICE_PROVIDER", PRICE_PROVIDERS, problems);
  const newsletterProvider = oneOf(raw, "NEWSLETTER_PROVIDER", NEWSLETTER_PROVIDERS, problems);

  const fadeMint = str(raw, "NEXT_PUBLIC_FADE_MINT");
  if (fadeMint !== null && !BASE58_RE.test(fadeMint)) problems.push("NEXT_PUBLIC_FADE_MINT must be a base58 address");
  // [ASUMSI] T2 undecided: mint may be empty only while the Solana provider is mocked.
  if (fadeMint === null && solanaProvider !== "mock") problems.push("NEXT_PUBLIC_FADE_MINT is required when SOLANA_PROVIDER is not mock");

  const heliusRpcUrl = str(raw, "HELIUS_RPC_URL");
  if (solanaProvider === "helius" && (!heliusRpcUrl || !isUrl(heliusRpcUrl)))
    problems.push("HELIUS_RPC_URL must be an http(s) URL when SOLANA_PROVIDER=helius");

  const dispenserPrivateKey = str(raw, "SOLANA_DISPENSER_PRIVATE_KEY");
  if (payoutMode !== null && payoutMode !== "dry_run" && !dispenserPrivateKey)
    problems.push("SOLANA_DISPENSER_PRIVATE_KEY is required when PAYOUT_MODE is not dry_run");

  const priceApiKey = str(raw, "PRICE_API_KEY");
  if (priceProvider !== null && priceProvider !== "mock" && !priceApiKey)
    problems.push("PRICE_API_KEY is required when PRICE_PROVIDER is not mock");

  const cronSecret = str(raw, "CRON_SECRET");
  if (!cronSecret || cronSecret.length < 16) problems.push("CRON_SECRET must be at least 16 characters");

  const sessionSecret = str(raw, "SESSION_SECRET");
  if (!sessionSecret || sessionSecret.length < 32) problems.push("SESSION_SECRET must be at least 32 characters");

  const newsletterApiKey = str(raw, "NEWSLETTER_API_KEY");
  if (newsletterProvider !== null && newsletterProvider !== "noop" && !newsletterApiKey)
    problems.push("NEWSLETTER_API_KEY is required when NEWSLETTER_PROVIDER is not noop");

  // --- Mock/production guards (owner rule R4, ARCHITECTURE.md §9) ---
  const anyMock = solanaProvider === "mock" || priceProvider === "mock";
  if (isProduction && solanaProvider === "mock") problems.push("SOLANA_PROVIDER=mock is not allowed in production");
  if (isProduction && priceProvider === "mock") problems.push("PRICE_PROVIDER=mock is not allowed in production");
  if (payoutMode !== null && payoutMode !== "dry_run" && anyMock)
    problems.push(`PAYOUT_MODE=${payoutMode} cannot be combined with a mock provider`);
  if (payoutMode !== null && payoutMode !== "dry_run" && solanaProvider !== "helius")
    problems.push(`PAYOUT_MODE=${payoutMode} requires SOLANA_PROVIDER=helius`);
  if (payoutMode === "mainnet" && heliusRpcUrl && /devnet/i.test(heliusRpcUrl))
    problems.push("PAYOUT_MODE=mainnet cannot use a devnet HELIUS_RPC_URL");
  if (payoutMode === "devnet" && heliusRpcUrl && /mainnet/i.test(heliusRpcUrl))
    problems.push("PAYOUT_MODE=devnet cannot use a mainnet HELIUS_RPC_URL");

  if (problems.length > 0) throw new EnvError(problems);

  return {
    nodeEnv,
    isProduction,
    supabaseUrl: supabaseUrl as string,
    supabaseAnonKey: supabaseAnonKey as string,
    supabaseServiceRoleKey: supabaseServiceRoleKey as string,
    appUrl: appUrl as string,
    fadeMint,
    solanaProvider: solanaProvider as SolanaProvider,
    heliusRpcUrl: solanaProvider === "helius" ? heliusRpcUrl : null,
    dispenserPrivateKey: payoutMode === "dry_run" ? null : dispenserPrivateKey,
    payoutMode: payoutMode as PayoutMode,
    priceProvider: priceProvider as PriceProvider,
    priceApiKey: priceProvider === "mock" ? null : priceApiKey,
    cronSecret: cronSecret as string,
    sessionSecret: sessionSecret as string,
    newsletterProvider: newsletterProvider as NewsletterProvider,
    newsletterApiKey: newsletterProvider === "noop" ? null : newsletterApiKey,
  };
}

let cached: Env | null = null;

/** Validated env, computed once per process. Throws `EnvError` if anything is missing or inconsistent. */
export function getEnv(): Env {
  if (cached === null) cached = validateEnv(process.env);
  return cached;
}

/** Test hook: drop the cached value so the next `getEnv()` re-reads `process.env`. */
export function resetEnvCache(): void {
  cached = null;
}
