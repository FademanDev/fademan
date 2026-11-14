import { describe, expect, it } from "vitest";
import { EnvError, validateEnv, type RawEnv, deskClosed, calloutSourceEnabled } from "@/lib/env";

const base: RawEnv = {
  NODE_ENV: "development",
  NEXT_PUBLIC_SUPABASE_URL: "http://localhost:54321",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon",
  SUPABASE_SERVICE_ROLE_KEY: "service",
  NEXT_PUBLIC_APP_URL: "http://localhost:3000",
  CHAIN_PROVIDER: "mock",
  CHAIN_ID: "46630",
  NEXT_PUBLIC_CHAIN_ID: "46630",
  CHAIN_RPC_URL: "",
  NEXT_PUBLIC_FADE_TOKEN: "",
  DISPENSER_PRIVATE_KEY: "",
  PAYOUT_MODE: "dry_run",
  NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID: "",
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
const TOKEN = "0xD8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
const KEY = "0x" + "ab".repeat(32);
const rpc = { CHAIN_PROVIDER: "rpc", CHAIN_RPC_URL: "https://rpc.testnet.chain.robinhood.com", NEXT_PUBLIC_FADE_TOKEN: TOKEN };
const price = { PRICE_PROVIDER: "dexscreener" };
// DexScreener does not index the testnet (2026-11-14 rule), so a testnet payout setup prices with the mock (4B exception).
const testnet = { ...base, ...rpc, PAYOUT_MODE: "testnet", DISPENSER_PRIVATE_KEY: KEY, PRICE_PROVIDER: "mock" };
const mainnetIds = { CHAIN_ID: "4663", NEXT_PUBLIC_CHAIN_ID: "4663", CHAIN_RPC_URL: "https://rpc.mainnet.chain.robinhood.com" };

describe("validateEnv (Robinhood Chain)", () => {
  it("accepts the Phase 4A mock/dry_run setup in development", () => {
    const env = validateEnv(base);
    expect(env).toMatchObject({ isProduction: false, chainProvider: "mock", chainId: 46630, chainRpcUrl: null, fadeToken: null, dispenserPrivateKey: null, priceProvider: "mock", payoutMode: "dry_run", newsletterApiKey: null });
  });
  it("lists every missing variable by NAME only, never values", () => {
    const problems = problemsOf({});
    expect(problems.length).toBeGreaterThanOrEqual(10);
    expect(problems.join("\n")).not.toContain("service");
    expect(problems).toContain("SUPABASE_SERVICE_ROLE_KEY is required");
    expect(problems).toContain("CHAIN_PROVIDER is required (one of: mock, rpc)");
    expect(problems).toContain("CHAIN_ID is required (46630 testnet | 4663 mainnet)");
    expect(problems).toContain("NEXT_PUBLIC_CHAIN_ID is required and must equal CHAIN_ID");
  });
  it("R4: mock providers are refused when NODE_ENV or VERCEL_ENV is production", () => {
    expect(problemsOf({ ...base, NODE_ENV: "production" })).toEqual(expect.arrayContaining(["CHAIN_PROVIDER=mock is not allowed in production", "PRICE_PROVIDER=mock is not allowed in production (except with PAYOUT_MODE=testnet)"]));
    expect(problemsOf({ ...base, VERCEL_ENV: "production" })).toContain("CHAIN_PROVIDER=mock is not allowed in production");
    expect(validateEnv({ ...base, NODE_ENV: "production", ...rpc, ...price, ...mainnetIds }).isProduction).toBe(true);
  });
  it("Phase 4B exception: mock PRICE with a real chain is allowed only while PAYOUT_MODE=testnet (also in production); never the chain, never on mainnet", () => {
    const testnetMockPrice = { ...base, ...rpc, PAYOUT_MODE: "testnet", DISPENSER_PRIVATE_KEY: KEY, PRICE_PROVIDER: "mock" };
    expect(problemsOf(testnetMockPrice)).toEqual([]);
    expect(problemsOf({ ...testnetMockPrice, VERCEL_ENV: "production" })).toEqual([]);
    expect(problemsOf({ ...testnetMockPrice, CHAIN_PROVIDER: "mock" })).toEqual(expect.arrayContaining(["PAYOUT_MODE=testnet cannot be combined with a mock provider", "PAYOUT_MODE=testnet requires CHAIN_PROVIDER=rpc"]));
    expect(problemsOf({ ...testnetMockPrice, PAYOUT_MODE: "mainnet", CHAIN_ID: "4663", NEXT_PUBLIC_CHAIN_ID: "4663", CHAIN_RPC_URL: "https://rpc.mainnet.chain.robinhood.com" })).toContain("PAYOUT_MODE=mainnet cannot be combined with a mock provider");
    expect(problemsOf({ ...base, ...rpc, VERCEL_ENV: "production", PRICE_PROVIDER: "mock" })).toContain("PRICE_PROVIDER=mock is not allowed in production (except with PAYOUT_MODE=testnet)");
  });
  it("R4: PAYOUT_MODE other than dry_run cannot combine with any mock provider and requires rpc", () => {
    const bad = { ...base, PAYOUT_MODE: "testnet", DISPENSER_PRIVATE_KEY: KEY, ...price };
    expect(problemsOf(bad)).toEqual(expect.arrayContaining(["PAYOUT_MODE=testnet cannot be combined with a mock provider", "PAYOUT_MODE=testnet requires CHAIN_PROVIDER=rpc"]));
    expect(problemsOf({ ...base, PAYOUT_MODE: "mainnet", CHAIN_ID: "4663", NEXT_PUBLIC_CHAIN_ID: "4663", DISPENSER_PRIVATE_KEY: KEY, ...rpc })).toContain("PAYOUT_MODE=mainnet cannot be combined with a mock provider");
  });
  it("payout mode and chain id must agree (testnet=46630, mainnet=4663)", () => {
    expect(problemsOf({ ...testnet, CHAIN_ID: "4663", NEXT_PUBLIC_CHAIN_ID: "4663" })).toContain("PAYOUT_MODE=testnet requires CHAIN_ID=46630");
    expect(problemsOf({ ...testnet, PAYOUT_MODE: "mainnet" })).toContain("PAYOUT_MODE=mainnet requires CHAIN_ID=4663");
    expect(problemsOf(testnet)).toEqual([]);
    expect(problemsOf({ ...testnet, ...price, PAYOUT_MODE: "mainnet", ...mainnetIds })).toEqual([]);
  });
  it("NEXT_PUBLIC_CHAIN_ID must equal CHAIN_ID; CHAIN_ID must be numeric", () => {
    expect(problemsOf({ ...base, NEXT_PUBLIC_CHAIN_ID: "4663" })).toContain("NEXT_PUBLIC_CHAIN_ID must equal CHAIN_ID");
    expect(problemsOf({ ...base, CHAIN_ID: "robinhood", NEXT_PUBLIC_CHAIN_ID: "robinhood" })).toContain("CHAIN_ID must be a positive integer");
    // mock accepts any positive id [ASUMSI]; rpc only the two Robinhood ids
    expect(problemsOf({ ...base, CHAIN_ID: "1", NEXT_PUBLIC_CHAIN_ID: "1" })).toEqual([]);
    expect(problemsOf({ ...base, ...rpc, CHAIN_ID: "1", NEXT_PUBLIC_CHAIN_ID: "1" })).toContain("CHAIN_ID must be 4663 (mainnet) or 46630 (testnet) when CHAIN_PROVIDER=rpc");
  });
  it("rpc needs an RPC URL and a token address", () => {
    expect(problemsOf({ ...base, ...rpc, CHAIN_RPC_URL: "" })).toContain("CHAIN_RPC_URL must be an http(s) URL when CHAIN_PROVIDER=rpc");
    // Pre-launch (2026-11-08): rpc + dry_run without a token is valid, also on mainnet in production.
    expect(problemsOf({ ...base, ...rpc, NEXT_PUBLIC_FADE_TOKEN: "" })).toEqual([]);
    expect(problemsOf({ ...base, ...rpc, ...price, NEXT_PUBLIC_FADE_TOKEN: "", VERCEL_ENV: "production", CHAIN_ID: "4663", NEXT_PUBLIC_CHAIN_ID: "4663", CHAIN_RPC_URL: "https://rpc.mainnet.chain.robinhood.com" })).toEqual([]);
    // deskClosed(): real chain without a token closes the desk; a mock chain never does.
    expect(deskClosed(validateEnv({ ...base, ...rpc, NEXT_PUBLIC_FADE_TOKEN: "" }))).toBe(true);
    expect(deskClosed(validateEnv({ ...base, ...rpc }))).toBe(false);
    expect(deskClosed(validateEnv({ ...base }))).toBe(false);
    expect(validateEnv({ ...base, ...rpc, NEXT_PUBLIC_FADE_TOKEN: "" }).fadeToken).toBeNull();
    // Any payout mode transfers the token, so it is required there.
    expect(problemsOf({ ...testnet, NEXT_PUBLIC_FADE_TOKEN: "" })).toContain("NEXT_PUBLIC_FADE_TOKEN is required when PAYOUT_MODE is not dry_run");
    expect(problemsOf({ ...testnet, NEXT_PUBLIC_FADE_TOKEN: "", PAYOUT_MODE: "mainnet", CHAIN_ID: "4663", NEXT_PUBLIC_CHAIN_ID: "4663", CHAIN_RPC_URL: "https://rpc.mainnet.chain.robinhood.com" })).toContain("NEXT_PUBLIC_FADE_TOKEN is required when PAYOUT_MODE is not dry_run");
  });
  it("token address: base58 refused, mixed case stored lowercase", () => {
    expect(problemsOf({ ...base, NEXT_PUBLIC_FADE_TOKEN: "So11111111111111111111111111111111111111112" })).toContain("NEXT_PUBLIC_FADE_TOKEN must be a 0x address (40 hex)");
    expect(validateEnv({ ...base, NEXT_PUBLIC_FADE_TOKEN: TOKEN }).fadeToken).toBe(TOKEN.toLowerCase());
  });
  it("dispenser key: required outside dry_run, format checked, value never echoed", () => {
    expect(problemsOf({ ...testnet, DISPENSER_PRIVATE_KEY: "" })).toContain("DISPENSER_PRIVATE_KEY is required when PAYOUT_MODE is not dry_run");
    const problems = problemsOf({ ...testnet, DISPENSER_PRIVATE_KEY: "abc-not-a-key" });
    expect(problems).toContain("DISPENSER_PRIVATE_KEY must be 0x + 64 hex");
    expect(problems.join("\n")).not.toContain("abc-not-a-key");
    expect(validateEnv(base).dispenserPrivateKey).toBeNull();
    expect(validateEnv(testnet).dispenserPrivateKey).toBe(KEY);
  });
  it("conditional requirements: newsletter key", () => {
    expect(problemsOf({ ...base, NEWSLETTER_PROVIDER: "buttondown" })).toContain("NEWSLETTER_API_KEY is required when NEWSLETTER_PROVIDER is not noop");
  });
  it("rejects bad enums, short secrets, and non-URLs", () => {
    expect(problemsOf({ ...base, PAYOUT_MODE: "devnet" })).toContain("PAYOUT_MODE must be one of: dry_run, testnet, mainnet");
    expect(problemsOf({ ...base, PRICE_PROVIDER: "solana-tracker" })).toContain("PRICE_PROVIDER must be one of: mock, dexscreener");
    expect(problemsOf({ ...base, CRON_SECRET: "short" })).toContain("CRON_SECRET must be at least 16 characters");
    expect(problemsOf({ ...base, SESSION_SECRET: "short" })).toContain("SESSION_SECRET must be at least 32 characters");
    expect(problemsOf({ ...base, NEXT_PUBLIC_APP_URL: "fademan.example" })).toContain("NEXT_PUBLIC_APP_URL must be an http(s) URL");
  });
});

describe("CALLOUT_SOURCES (buy import, 2026-11-14)", () => {
  const mainnetRpc = { ...rpc, ...price, CHAIN_ID: "4663", NEXT_PUBLIC_CHAIN_ID: "4663", CHAIN_RPC_URL: "https://rpc.mainnet.chain.robinhood.com" };
  it("empty or missing = import off", () => {
    expect(validateEnv(base).calloutSources).toEqual([]);
    expect(validateEnv({ ...base, CALLOUT_SOURCES: "" }).calloutSources).toEqual([]);
  });
  it("rpc needs a real chain reader on the mainnet (the quote-token table is mainnet only)", () => {
    const env = validateEnv({ ...base, ...mainnetRpc, CALLOUT_SOURCES: "rpc" });
    expect(calloutSourceEnabled(env, "rpc")).toBe(true);
    expect(calloutSourceEnabled(env, "mock")).toBe(false);
    expect(problemsOf({ ...base, CALLOUT_SOURCES: "rpc" })).toEqual(["CALLOUT_SOURCES=rpc requires CHAIN_PROVIDER=rpc", "CALLOUT_SOURCES=rpc requires CHAIN_ID=4663"]);
    expect(problemsOf({ ...base, ...rpc, CALLOUT_SOURCES: "rpc" })).toEqual(["CALLOUT_SOURCES=rpc requires CHAIN_ID=4663"]);
  });
  it("unknown entries are refused (Solana and Axiom names included); mock is refused in production; duplicates collapse", () => {
    for (const old of ["pumpfun", "helius", "axiom"]) expect(problemsOf({ ...base, CALLOUT_SOURCES: old })).toContain("CALLOUT_SOURCES entries must be one of: mock, rpc");
    expect(validateEnv({ ...base, CALLOUT_SOURCES: "mock, mock" }).calloutSources).toEqual(["mock"]);
    const prod = { ...base, ...mainnetRpc, VERCEL_ENV: "production" };
    expect(problemsOf({ ...prod, CALLOUT_SOURCES: "mock" })).toContain("CALLOUT_SOURCES=mock is not allowed in production");
    expect(problemsOf({ ...prod, CALLOUT_SOURCES: "rpc" })).toEqual([]);
  });
});

describe("TOKEN_LIST_SOURCES and PRICE_PROVIDER need the mainnet (DexScreener does not index the testnet)", () => {
  const mainnet = { CHAIN_ID: "4663", NEXT_PUBLIC_CHAIN_ID: "4663" };
  it("empty = off; known entries collapse duplicates", () => {
    expect(validateEnv(base).tokenListSources).toEqual([]);
    expect(validateEnv({ ...base, ...mainnet, TOKEN_LIST_SOURCES: "dexscreener, activity, dexscreener" }).tokenListSources).toEqual(["dexscreener", "activity"]);
  });
  it("refuses unknown entries and any list on the testnet", () => {
    expect(problemsOf({ ...base, ...mainnet, TOKEN_LIST_SOURCES: "jupiter" })).toEqual(["TOKEN_LIST_SOURCES entries must be one of: dexscreener, activity"]);
    expect(problemsOf({ ...base, TOKEN_LIST_SOURCES: "activity" })).toEqual(["TOKEN_LIST_SOURCES requires CHAIN_ID=4663 (DexScreener does not index the testnet)"]);
  });
  it("dexscreener prices are refused off the mainnet", () => {
    expect(problemsOf({ ...base, PRICE_PROVIDER: "dexscreener" })).toEqual(["PRICE_PROVIDER=dexscreener requires CHAIN_ID=4663 (DexScreener does not index the testnet); use PRICE_PROVIDER=mock"]);
    expect(problemsOf({ ...base, ...mainnet, PRICE_PROVIDER: "dexscreener" })).toEqual([]);
  });
});

describe("TEST_RULES (staging only)", () => {
  it("off by default; 1/true switch it on; anything else is refused", () => {
    expect(validateEnv(base).testRules).toBe(false);
    expect(validateEnv({ ...base, TEST_RULES: "1" }).testRules).toBe(true);
    expect(validateEnv({ ...base, TEST_RULES: "true" }).testRules).toBe(true);
    expect(validateEnv({ ...base, TEST_RULES: "0" }).testRules).toBe(false);
    expect(problemsOf({ ...base, TEST_RULES: "yes" })).toEqual(["TEST_RULES must be 1/true or 0/false"]);
  });
  it("only while nothing is paid out", () => {
    const paying = { ...base, ...rpc, PAYOUT_MODE: "testnet", NEXT_PUBLIC_FADE_TOKEN: "0x" + "ab".repeat(20), DISPENSER_PRIVATE_KEY: "0x" + "11".repeat(32) };
    expect(problemsOf(paying)).toEqual([]);
    expect(problemsOf({ ...paying, TEST_RULES: "1" })).toEqual(["TEST_RULES is only allowed while PAYOUT_MODE=dry_run"]);
  });
});
