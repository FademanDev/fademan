import type { NextConfig } from "next";

// Baseline security headers (owner rule R3). A full Content-Security-Policy is deliberately NOT set yet:
// react-three-fiber needs nonce/hash tuning first, and the wallet layer needs connect-src for the chain's public RPC (and the
// WalletConnect relay if that connector is enabled) plus img-src data: for EIP-6963 wallet icons. TODO(decision): CSP (docs/DEPLOY-CHECKLIST.md).
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
];

const nextConfig: NextConfig = {
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
