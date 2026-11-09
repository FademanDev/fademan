import { describe, expect, it } from "vitest";
import { addressUrl, explorerBaseUrl, tokenUrl, txUrl } from "@/lib/explorer";
import { addr } from "./helpers/solana";

describe("Solscan links", () => {
  it("mainnet has no cluster suffix, devnet does, unknown cluster has no link", () => {
    expect(explorerBaseUrl("mainnet-beta")).toBe("https://solscan.io");
    expect(explorerBaseUrl("devnet")).toBe("https://solscan.io?cluster=devnet");
    expect(explorerBaseUrl(null)).toBeNull();
    expect(txUrl("mainnet-beta", "5sig")).toBe("https://solscan.io/tx/5sig");
    expect(txUrl("devnet", "5sig")).toBe("https://solscan.io/tx/5sig?cluster=devnet");
    expect(addressUrl("mainnet-beta", addr(1))).toBe(`https://solscan.io/account/${addr(1)}`);
    expect(tokenUrl("devnet", addr(2))).toBe(`https://solscan.io/token/${addr(2)}?cluster=devnet`);
    expect(txUrl(undefined, "x")).toBeNull();
  });
});
