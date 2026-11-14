/** Pure helpers for the custom wallet modal and the network check (unit-tested, no wagmi import). */

export interface ConnectorView {
  id: string;
  name: string;
  icon?: string;
  /** wagmi connector type, e.g. "injected" | "walletConnect". */
  type: string;
}

/**
 * Order: EIP-6963 injected wallets (by name), then WalletConnect, then anything else.
 * The generic "injected" connector is hidden when at least one discovered injected wallet exists. Deduped by id.
 */
export function listConnectorsForModal(all: readonly ConnectorView[]): ConnectorView[] {
  const seen = new Set<string>();
  const unique = all.filter((c) => (seen.has(c.id) ? false : (seen.add(c.id), true)));
  const injected = unique.filter((c) => c.type === "injected");
  const discovered = injected.filter((c) => c.id !== "injected");
  const injectedShown = (discovered.length ? discovered : injected).slice().sort((a, b) => a.name.localeCompare(b.name));
  const wc = unique.filter((c) => c.type === "walletConnect");
  const rest = unique.filter((c) => c.type !== "injected" && c.type !== "walletConnect");
  return [...injectedShown, ...wc, ...rest];
}

/** True only when a wallet is connected AND the app has a target chain AND they differ. */
export function isWrongNetwork(connectedChainId: number | undefined, target: number | null): boolean {
  if (connectedChainId === undefined || target === null) return false;
  return connectedChainId !== target;
}

/** Secondary label under a connector row. */
export function connectorHint(c: ConnectorView): string | null {
  if (c.type === "walletConnect") return "Robinhood Wallet / mobile";
  return null;
}
