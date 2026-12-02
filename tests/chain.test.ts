import { afterEach, describe, expect, it } from "vitest";
import { parseUnits } from "viem";
import { MAINNET_CHAIN_ID, SUPPORTED_CHAINS, TESTNET_CHAIN_ID, chainFor, isSupportedChainId } from "@/lib/chain/chains";
import { meetsMinimumHold, minimumHoldRaw } from "@/lib/chain/hold";
import { mockChainReader, resetMockChain, setMockBalance, setMockDecimals } from "@/lib/chain/mock";
import { MIN_HOLD_FADE } from "@/lib/rules";

const A = "0xD8dA6BF26964aF9D7eEd9e03E53415D37aA96045" as const;
const T = "0x0000000000000000000000000000000000000001" as const;

describe("Elysium chain definitions (ADR-25, defineChain: viem has no Kinetiq Elysium)", () => {
  it("ids, gas token and explorer URLs", () => {
    expect(TESTNET_CHAIN_ID).toBe(99801);
    expect(MAINNET_CHAIN_ID).toBe(99901);
    expect(SUPPORTED_CHAINS[99901].name).toBe("Elysium");
    expect(SUPPORTED_CHAINS[99901].nativeCurrency).toEqual({ name: "HYPE", symbol: "HYPE", decimals: 18 });
    expect(SUPPORTED_CHAINS[99801].nativeCurrency.symbol).toBe("HYPE");
    expect(SUPPORTED_CHAINS[99901].rpcUrls.default.http).toEqual(["https://rpc.elysium.kinetiq.xyz"]);
    expect(SUPPORTED_CHAINS[99801].rpcUrls.default.http).toEqual(["https://testnet-rpc.elysium.kinetiq.xyz"]);
    expect(SUPPORTED_CHAINS[99901].blockExplorers?.default.url).toBe("https://elysium.kinetiq.xyz/explorer");
    expect(SUPPORTED_CHAINS[99901].contracts?.multicall3?.address).toBe("0xca11bde05977b3631167028862be2a173976ca11");
    expect(SUPPORTED_CHAINS[99801].testnet).toBe(true);
    expect(isSupportedChainId(99801)).toBe(true);
    expect(isSupportedChainId(1338)).toBe(false); // viem's `elysiumTestnet` is an unrelated chain
    expect(isSupportedChainId(4663)).toBe(false); // Robinhood Chain is no longer a target
    expect(isSupportedChainId(1)).toBe(false);
    expect(isSupportedChainId(null)).toBe(false);
    expect(chainFor(99901).id).toBe(99901);
    expect(() => chainFor(1)).toThrow(/unsupported chain id 1/);
  });
});

describe("minimum hold (R1) in raw units", () => {
  it("scales MIN_HOLD_FADE by the token decimals", () => {
    expect(minimumHoldRaw(18)).toBe(parseUnits(String(MIN_HOLD_FADE), 18));
    expect(meetsMinimumHold(parseUnits("10000", 18), 18)).toBe(true);
    expect(meetsMinimumHold(parseUnits("9999.999999", 18), 18)).toBe(false);
    expect(meetsMinimumHold(parseUnits("10000", 6), 6)).toBe(true);
    expect(meetsMinimumHold(parseUnits("10000", 6), 18)).toBe(false);
  });
});

describe("mock chain reader", () => {
  afterEach(() => resetMockChain());
  it("defaults to 10× the minimum with 18 decimals", async () => {
    expect(await mockChainReader.getTokenDecimals(T)).toBe(18);
    expect(await mockChainReader.getTokenBalanceRaw(A, T)).toBe(parseUnits(String(MIN_HOLD_FADE * 10), 18));
    expect(meetsMinimumHold(await mockChainReader.getTokenBalanceRaw(A, T), 18)).toBe(true);
  });
  it("overrides are case-insensitive and respect the decimals in force", async () => {
    setMockBalance(A, 9_999);
    expect(meetsMinimumHold(await mockChainReader.getTokenBalanceRaw(A.toLowerCase() as typeof A, T), 18)).toBe(false);
    setMockBalance(A, null);
    expect(meetsMinimumHold(await mockChainReader.getTokenBalanceRaw(A, T), 18)).toBe(true);
    setMockDecimals(6);
    expect(await mockChainReader.getTokenDecimals(T)).toBe(6);
    expect(await mockChainReader.getTokenBalanceRaw(A, T)).toBe(parseUnits(String(MIN_HOLD_FADE * 10), 6));
  });
});
