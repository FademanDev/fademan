import { describe, expect, it } from "vitest";
import { EnvError, validateEnv, type RawEnv, deskClosed, calloutSourceEnabled } from "@/lib/env";
import { addr } from "./helpers/solana";

const base: RawEnv = {
  NODE_ENV: "development",
  NEXT_PUBLIC_SUPABASE_URL: "http://localhost:54321",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon",
  SUPABASE_SERVICE_ROLE_KEY: "service",
  NEXT_PUBLIC_APP_URL: "http://localhost:3000",
  SOLANA_PROVIDER: "mock",
  NEXT_PUBLIC_SOLANA_CLUSTER: "devnet",
  HELIUS_RPC_URL: "",
  NEXT_PUBLIC_FADE_MINT: "",
  SOLANA_DISPENSER_PRIVATE_KEY: "",
  PAYOUT_MODE: "dry_run",
  PRICE_PROVIDER: "mock",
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
const MINT = addr(31);
const SECRET = "3".repeat(88);
const helius = { SOLANA_PROVIDER: "helius", HELIUS_RPC_URL: "https://devnet.helius-rpc.example/?api-key=x" };
const mainnetHelius = { SOLANA_PROVIDER: "helius", HELIUS_RPC_URL: "https://mainnet.helius-rpc.example/?api-key=x", NEXT_PUBLIC_SOLANA_CLUSTER: "mainnet-beta" };
const dex = { PRICE_PROVIDER: "dexscreener" };
const prod = { VERCEL_ENV: "production" };

describe("validateEnv (Solana)", () => {
  it("accepts the local mock/dry_run setup", () => {
    const env = validateEnv(base);
    expect(env).toMatchObject({ isProduction: false, solanaProvider: "mock", solanaCluster: "devnet", heliusRpcUrl: null, fadeMint: null, dispenserPrivateKey: null, payoutMode: "dry_run", testRules: false, calloutSources: [], tokenListSources: [] });
  });
  it("lists every missing variable by NAME only", () => {
    const problems = problemsOf({});
    expect(problems).toEqual(expect.arrayContaining([
      "NEXT_PUBLIC_SUPABASE_URL must be an http(s) URL",
      "PAYOUT_MODE is required (one of: dry_run, devnet, mainnet)",
      "SOLANA_PROVIDER is required (one of: mock, helius)",
      "NEXT_PUBLIC_SOLANA_CLUSTER is required (one of: mainnet-beta, devnet)",
      "CRON_SECRET must be at least 16 characters",
    ]));
    expect(problemsOf({ ...base, SESSION_SECRET: "short-secret-value" }).join("\n")).not.toContain("short-secret-value");
  });
  it("pre-launch: a real cluster without a mint is valid in dry_run and the desk is closed", () => {
    const env = validateEnv({ ...base, ...mainnetHelius, ...dex, ...prod });
    expect(env.fadeMint).toBeNull();
    expect(deskClosed(env)).toBe(true);
    expect(deskClosed(validateEnv({ ...base, ...mainnetHelius, ...dex, ...prod, NEXT_PUBLIC_FADE_MINT: MINT }))).toBe(false);
    expect(deskClosed(validateEnv(base))).toBe(false); // mock chain: QA with the desk open
  });
  it("the mint must be base58 and is kept exactly (case-sensitive)", () => {
    expect(validateEnv({ ...base, NEXT_PUBLIC_FADE_MINT: MINT }).fadeMint).toBe(MINT);
    expect(problemsOf({ ...base, NEXT_PUBLIC_FADE_MINT: "0xD8dA6BF26964aF9D7eEd9e03E53415D37aA96045" })).toContain("NEXT_PUBLIC_FADE_MINT must be a base58 address");
  });
  it("payouts need helius, a mint, a 64-byte key, and the matching cluster", () => {
    const devnet = { ...base, ...helius, PAYOUT_MODE: "devnet", NEXT_PUBLIC_FADE_MINT: MINT, SOLANA_DISPENSER_PRIVATE_KEY: SECRET };
    expect(problemsOf(devnet)).toEqual([]);
    expect(validateEnv(devnet).dispenserPrivateKey).toBe(SECRET);
    expect(problemsOf({ ...devnet, SOLANA_DISPENSER_PRIVATE_KEY: "" })).toContain("SOLANA_DISPENSER_PRIVATE_KEY is required when PAYOUT_MODE is not dry_run");
    expect(problemsOf({ ...devnet, SOLANA_DISPENSER_PRIVATE_KEY: "0x" + "ab".repeat(32) })).toContain("SOLANA_DISPENSER_PRIVATE_KEY must be a 64-byte secret key (base58 or JSON array)");
    expect(problemsOf({ ...devnet, SOLANA_DISPENSER_PRIVATE_KEY: `[${Array.from({ length: 64 }, () => 1).join(",")}]` })).toEqual([]);
    expect(problemsOf({ ...devnet, NEXT_PUBLIC_FADE_MINT: "" })).toContain("NEXT_PUBLIC_FADE_MINT is required when PAYOUT_MODE is not dry_run");
    expect(problemsOf({ ...devnet, SOLANA_PROVIDER: "mock" })).toContain("PAYOUT_MODE=devnet requires SOLANA_PROVIDER=helius");
    expect(problemsOf({ ...devnet, NEXT_PUBLIC_SOLANA_CLUSTER: "mainnet-beta", PRICE_PROVIDER: "dexscreener" })).toContain("PAYOUT_MODE=devnet requires NEXT_PUBLIC_SOLANA_CLUSTER=devnet");
    const mainnet = { ...base, ...mainnetHelius, ...dex, PAYOUT_MODE: "mainnet", NEXT_PUBLIC_FADE_MINT: MINT, SOLANA_DISPENSER_PRIVATE_KEY: SECRET };
    expect(problemsOf(mainnet)).toEqual([]);
    expect(problemsOf({ ...mainnet, HELIUS_RPC_URL: "https://devnet.helius-rpc.example/" })).toContain("PAYOUT_MODE=mainnet cannot use a devnet HELIUS_RPC_URL");
    expect(problemsOf({ ...mainnet, PRICE_PROVIDER: "mock" })).toContain("PAYOUT_MODE=mainnet cannot be combined with a mock provider");
  });
  it("production refuses mocks, except a mock price on devnet payouts", () => {
    expect(problemsOf({ ...base, ...prod })).toEqual(expect.arrayContaining(["SOLANA_PROVIDER=mock is not allowed in production", "PRICE_PROVIDER=mock is not allowed in production (except with PAYOUT_MODE=devnet)"]));
    const devnetProd = { ...base, ...helius, ...prod, PAYOUT_MODE: "devnet", NEXT_PUBLIC_FADE_MINT: MINT, SOLANA_DISPENSER_PRIVATE_KEY: SECRET };
    expect(problemsOf(devnetProd)).toEqual([]);
  });
  it("DexScreener does not index devnet", () => {
    expect(problemsOf({ ...base, ...dex })).toContain("PRICE_PROVIDER=dexscreener does not index devnet; use PRICE_PROVIDER=mock on devnet");
  });
  it("NEXT_PUBLIC_APP_URL must be a URL", () => {
    expect(problemsOf({ ...base, NEXT_PUBLIC_APP_URL: "fademan.example" })).toContain("NEXT_PUBLIC_APP_URL must be an http(s) URL");
  });
});

describe("CALLOUT_SOURCES", () => {
  it("empty = off; helius needs the Helius provider; pumpfun needs its base URL; mock refused in production", () => {
    expect(validateEnv(base).calloutSources).toEqual([]);
    expect(problemsOf({ ...base, CALLOUT_SOURCES: "helius" })).toContain("CALLOUT_SOURCES=helius requires SOLANA_PROVIDER=helius");
    const env = validateEnv({ ...base, ...helius, CALLOUT_SOURCES: "helius, mock, helius" });
    expect(env.calloutSources).toEqual(["helius", "mock"]);
    expect(calloutSourceEnabled(env, "helius")).toBe(true);
    expect(problemsOf({ ...base, CALLOUT_SOURCES: "pumpfun" })).toContain("PUMPFUN_API_BASE must be an http(s) URL when CALLOUT_SOURCES includes pumpfun");
    expect(validateEnv({ ...base, CALLOUT_SOURCES: "pumpfun", PUMPFUN_API_BASE: "https://pump.example" }).pumpfunApiBase).toBe("https://pump.example");
    expect(validateEnv({ ...base, PUMPFUN_API_BASE: "https://pump.example" }).pumpfunApiBase).toBeNull();
    expect(problemsOf({ ...base, CALLOUT_SOURCES: "axiom" })).toContain("CALLOUT_SOURCES entries must be one of: mock, helius, pumpfun");
    expect(problemsOf({ ...base, ...mainnetHelius, ...dex, ...prod, CALLOUT_SOURCES: "mock" })).toContain("CALLOUT_SOURCES=mock is not allowed in production");
  });
});

describe("TEST_RULES", () => {
  it("allowed only while PAYOUT_MODE=dry_run (staging on a real cluster included)", () => {
    expect(validateEnv({ ...base, TEST_RULES: "1" }).testRules).toBe(true);
    expect(validateEnv({ ...base, ...mainnetHelius, ...dex, ...prod, NEXT_PUBLIC_FADE_MINT: MINT, TEST_RULES: "true" }).testRules).toBe(true);
    expect(validateEnv({ ...base, TEST_RULES: "0" }).testRules).toBe(false);
    expect(problemsOf({ ...base, TEST_RULES: "yes" })).toContain("TEST_RULES must be 1/true or 0/false");
    const devnet = { ...base, ...helius, PAYOUT_MODE: "devnet", NEXT_PUBLIC_FADE_MINT: MINT, SOLANA_DISPENSER_PRIVATE_KEY: SECRET };
    expect(problemsOf({ ...devnet, TEST_RULES: "1" })).toContain("TEST_RULES is only allowed while PAYOUT_MODE=dry_run");
  });
});

describe("TOKEN_LIST_SOURCES", () => {
  it("empty = off; dexscreener/activity on mainnet-beta, deduplicated", () => {
    expect(validateEnv({ ...base, TOKEN_LIST_SOURCES: " " }).tokenListSources).toEqual([]);
    const env = validateEnv({ ...base, ...mainnetHelius, ...dex, TOKEN_LIST_SOURCES: "dexscreener, activity,dexscreener" });
    expect(env.tokenListSources).toEqual(["dexscreener", "activity"]);
  });
  it("rejects unknown entries, the unbuilt jupiter source, and devnet", () => {
    expect(problemsOf({ ...base, ...mainnetHelius, ...dex, TOKEN_LIST_SOURCES: "birdeye" })).toContain("TOKEN_LIST_SOURCES entries must be one of: dexscreener, activity");
    expect(problemsOf({ ...base, ...mainnetHelius, ...dex, TOKEN_LIST_SOURCES: "jupiter" })).toContain("TOKEN_LIST_SOURCES=jupiter is not built yet (optional in the plan); use dexscreener, activity");
    expect(problemsOf({ ...base, TOKEN_LIST_SOURCES: "activity" })).toContain("TOKEN_LIST_SOURCES requires NEXT_PUBLIC_SOLANA_CLUSTER=mainnet-beta (DexScreener does not index devnet)");
  });
});
