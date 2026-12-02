import { describe, expect, it } from "vitest";
import { addressUrl, explorerBaseUrl, txUrl } from "@/lib/explorer";

const HASH = "0x" + "ab".repeat(32);
const A = "0xd8da6bf26964af9d7eed9e03e53415d37aa96045";
describe("explorer URLs from the chain table (chain/chains.ts)", () => {
  it("mainnet: Kinetiq explorer (home /explorer, /address/, /transaction/)", () => {
    expect(explorerBaseUrl(99901)).toBe("https://elysium.kinetiq.xyz/explorer");
    expect(addressUrl(99901, A)).toBe("https://elysium.kinetiq.xyz/address/0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045");
    expect(txUrl(99901, HASH)).toBe(`https://elysium.kinetiq.xyz/transaction/${HASH}`);
  });
  it("testnet: Conduit Blockscout (/address/, /tx/); unknown chain → null", () => {
    expect(explorerBaseUrl(99801)).toBe("https://explorer-elysium-testnet.t.conduit.xyz");
    expect(txUrl(99801, HASH)).toBe(`https://explorer-elysium-testnet.t.conduit.xyz/tx/${HASH}`);
    expect(addressUrl(99801, A)).toBe("https://explorer-elysium-testnet.t.conduit.xyz/address/0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045");
    expect(txUrl(1, HASH)).toBeNull();
    expect(txUrl(null, HASH)).toBeNull();
    expect(explorerBaseUrl(4663)).toBeNull();
    expect(addressUrl(99801, "nope")).toBeNull();
  });
});
