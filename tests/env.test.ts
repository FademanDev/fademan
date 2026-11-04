import { describe, expect, it } from "vitest";
import { EnvError, validateEnv, type RawEnv } from "@/lib/env";

const base: RawEnv = {
  NODE_ENV: "development",
  NEXT_PUBLIC_SUPABASE_URL: "http://localhost:54321",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon",
  SUPABASE_SERVICE_ROLE_KEY: "service",
  NEXT_PUBLIC_APP_URL: "http://localhost:3000",
  NEXT_PUBLIC_FADE_MINT: "",
  SOLANA_PROVIDER: "mock",
  HELIUS_RPC_URL: "",
  SOLANA_DISPENSER_PRIVATE_KEY: "",
  PAYOUT_MODE: "dry_run",
  PRICE_PROVIDER: "mock",
  PRICE_API_KEY: "",
  CRON_SECRET: "cron-secret-0123456789",
  SESSION_SECRET: "session-secret-0123456789-0123456789",
  NEWSLETTER_PROVIDER: "noop",
  NEWSLETTER_API_KEY: "",
};
const problemsOf = (raw: RawEnv): readonly string[] => {
  try {
    validateEnv(raw);
    return [];
  } catch (e) {
    if (e instanceof EnvError) return e.problems;
    throw e;
  }
};
const MINT = "So11111111111111111111111111111111111111112";
const helius = { SOLANA_PROVIDER: "helius", HELIUS_RPC_URL: "https://mainnet.helius-rpc.com/?api-key=x", NEXT_PUBLIC_FADE_MINT: MINT };
const price = { PRICE_PROVIDER: "solana-tracker", PRICE_API_KEY: "k" };

describe("validateEnv", () => {
  it("accepts the Phase 1-3 mock/dry_run setup in development", () => {
    const env = validateEnv(base);
    expect(env).toMatchObject({ isProduction: false, solanaProvider: "mock", priceProvider: "mock", payoutMode: "dry_run", fadeMint: null, heliusRpcUrl: null, priceApiKey: null, newsletterApiKey: null, dispenserPrivateKey: null });
  });
  it("lists every missing variable by NAME only, never values", () => {
    const problems = problemsOf({});
    expect(problems.length).toBeGreaterThanOrEqual(10);
    expect(problems.join("\n")).not.toContain("service");
    expect(problems).toContain("SUPABASE_SERVICE_ROLE_KEY is required");
    expect(new EnvError(["x"]).message).toContain("x");
  });
  it("R4: mock providers are refused when NODE_ENV or VERCEL_ENV is production", () => {
    expect(problemsOf({ ...base, NODE_ENV: "production" })).toEqual(
      expect.arrayContaining(["SOLANA_PROVIDER=mock is not allowed in production", "PRICE_PROVIDER=mock is not allowed in production"]),
    );
    expect(problemsOf({ ...base, VERCEL_ENV: "production" })).toContain("SOLANA_PROVIDER=mock is not allowed in production");
    expect(validateEnv({ ...base, NODE_ENV: "production", ...helius, ...price }).isProduction).toBe(true);
  });
  it("R4: PAYOUT_MODE other than dry_run cannot combine with any mock provider and requires helius", () => {
    const devnet = { ...base, PAYOUT_MODE: "devnet", SOLANA_DISPENSER_PRIVATE_KEY: "key", ...price };
    expect(problemsOf(devnet)).toEqual(expect.arrayContaining(["PAYOUT_MODE=devnet cannot be combined with a mock provider", "PAYOUT_MODE=devnet requires SOLANA_PROVIDER=helius"]));
    expect(problemsOf({ ...base, PAYOUT_MODE: "mainnet", SOLANA_DISPENSER_PRIVATE_KEY: "key", ...helius })).toContain("PAYOUT_MODE=mainnet cannot be combined with a mock provider");
    expect(problemsOf({ ...devnet, ...helius, HELIUS_RPC_URL: "https://devnet.helius-rpc.com/?api-key=x" })).toEqual([]);
  });
  it("R4: network/RPC mismatch is refused both ways", () => {
    const common = { ...base, SOLANA_DISPENSER_PRIVATE_KEY: "key", ...price, ...helius };
    expect(problemsOf({ ...common, PAYOUT_MODE: "mainnet", HELIUS_RPC_URL: "https://devnet.helius-rpc.com/?api-key=x" })).toContain("PAYOUT_MODE=mainnet cannot use a devnet HELIUS_RPC_URL");
    expect(problemsOf({ ...common, PAYOUT_MODE: "devnet", HELIUS_RPC_URL: "https://mainnet.helius-rpc.com/?api-key=x" })).toContain("PAYOUT_MODE=devnet cannot use a mainnet HELIUS_RPC_URL");
  });
  it("conditional requirements: dispenser key, helius url, price key, newsletter key, mint", () => {
    expect(problemsOf({ ...base, PAYOUT_MODE: "devnet", ...helius, ...price })).toContain("SOLANA_DISPENSER_PRIVATE_KEY is required when PAYOUT_MODE is not dry_run");
    expect(problemsOf({ ...base, SOLANA_PROVIDER: "helius", NEXT_PUBLIC_FADE_MINT: MINT })).toContain("HELIUS_RPC_URL must be an http(s) URL when SOLANA_PROVIDER=helius");
    expect(problemsOf({ ...base, PRICE_PROVIDER: "solana-tracker" })).toContain("PRICE_API_KEY is required when PRICE_PROVIDER is not mock");
    expect(problemsOf({ ...base, NEWSLETTER_PROVIDER: "buttondown" })).toContain("NEWSLETTER_API_KEY is required when NEWSLETTER_PROVIDER is not noop");
    expect(problemsOf({ ...base, ...helius, NEXT_PUBLIC_FADE_MINT: "" })).toContain("NEXT_PUBLIC_FADE_MINT is required when SOLANA_PROVIDER is not mock");
    expect(problemsOf({ ...base, NEXT_PUBLIC_FADE_MINT: "0xdead" })).toContain("NEXT_PUBLIC_FADE_MINT must be a base58 address");
  });
  it("rejects bad enums, short secrets, and non-URLs", () => {
    expect(problemsOf({ ...base, PAYOUT_MODE: "simulate" })).toContain("PAYOUT_MODE must be one of: dry_run, devnet, mainnet");
    expect(problemsOf({ ...base, CRON_SECRET: "short" })).toContain("CRON_SECRET must be at least 16 characters");
    expect(problemsOf({ ...base, SESSION_SECRET: "short" })).toContain("SESSION_SECRET must be at least 32 characters");
    expect(problemsOf({ ...base, NEXT_PUBLIC_APP_URL: "fademan.example" })).toContain("NEXT_PUBLIC_APP_URL must be an http(s) URL");
  });
});
