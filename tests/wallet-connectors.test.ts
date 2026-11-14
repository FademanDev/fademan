import { describe, expect, it } from "vitest";
import { connectorHint, isWrongNetwork, listConnectorsForModal, type ConnectorView } from "@/lib/wallet/connectors";

const generic: ConnectorView = { id: "injected", name: "Injected", type: "injected" };
const mm: ConnectorView = { id: "io.metamask", name: "MetaMask", type: "injected", icon: "data:," };
const phantom: ConnectorView = { id: "app.phantom", name: "Phantom", type: "injected", icon: "data:," };
const wc: ConnectorView = { id: "walletConnect", name: "WalletConnect", type: "walletConnect" };

describe("listConnectorsForModal", () => {
  it("discovered EIP-6963 wallets first (by name), WalletConnect last, generic injected hidden", () => {
    expect(listConnectorsForModal([generic, wc, phantom, mm]).map((c) => c.id)).toEqual(["io.metamask", "app.phantom", "walletConnect"]);
  });
  it("keeps the generic injected connector when nothing was discovered; dedupes by id", () => {
    expect(listConnectorsForModal([generic, generic, wc]).map((c) => c.id)).toEqual(["injected", "walletConnect"]);
    expect(listConnectorsForModal([])).toEqual([]);
  });
  it("hints", () => {
    expect(connectorHint(wc)).toBe("Robinhood Wallet / mobile");
    expect(connectorHint(mm)).toBeNull();
  });
});

describe("isWrongNetwork", () => {
  it("only when connected, targeted and different", () => {
    expect(isWrongNetwork(46630, 46630)).toBe(false);
    expect(isWrongNetwork(4663, 46630)).toBe(true);
    expect(isWrongNetwork(1, 46630)).toBe(true);
    expect(isWrongNetwork(undefined, 46630)).toBe(false);
    expect(isWrongNetwork(46630, null)).toBe(false);
  });
});
