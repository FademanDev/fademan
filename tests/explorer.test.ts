import { describe, expect, it } from "vitest";
import { addressUrl, explorerBaseUrl, txUrl } from "@/lib/explorer";

const HASH = "0x" + "ab".repeat(32);
describe("explorer URLs from viem chain table", () => {
  it("testnet and mainnet Blockscout; unknown chain → null", () => {
    expect(explorerBaseUrl(46630)).toBe("https://explorer.testnet.chain.robinhood.com");
    expect(txUrl(46630, HASH)).toBe(`https://explorer.testnet.chain.robinhood.com/tx/${HASH}`);
    expect(txUrl(4663, HASH)).toMatch(/^https:\/\/.*\/tx\/0xab/);
    expect(txUrl(1, HASH)).toBeNull();
    expect(txUrl(null, HASH)).toBeNull();
    expect(addressUrl(46630, "0xd8da6bf26964af9d7eed9e03e53415d37aa96045")).toBe("https://explorer.testnet.chain.robinhood.com/address/0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045");
    expect(addressUrl(46630, "nope")).toBeNull();
  });
});
