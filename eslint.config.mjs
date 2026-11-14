import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Files that are allowed to touch process.env. Everything else must go through
// src/lib/env.ts (server) or src/lib/public-env.ts (NEXT_PUBLIC_* only).
const ENV_FILES = ["src/lib/env.ts", "src/lib/public-env.ts", "src/instrumentation.ts"];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // vendored third-party assets served statically (draco decoder from three)
    "public/**",
    // throwaway cloud-DB check scripts (gitignored, not part of the app)
    ".tmp-check/**",
    // reference exports of older editions (gitignored)
    ".tmp-solana-ref/**",
    ".tmp-robinhood-ref/**",
    // Foundry project (Solidity + vendored forge-std/OpenZeppelin); not part of the Next.js app
    "contracts/**",
  ]),
  {
    // CLAUDE.md security rule #1: no `process.env.X || "fallback"` anywhere.
    files: ["**/*.{js,mjs,cjs,ts,tsx}"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "LogicalExpression[operator=/^(\\|\\||\\?\\?)$/] > MemberExpression.left[object.type='MemberExpression'][object.object.name='process'][object.property.name='env']",
          message:
            "No hardcoded env fallbacks (process.env.X || ...). Read env through src/lib/env.ts and fail when it is missing.",
        },
      ],
    },
  },
  {
    // Only the env modules may read process.env.
    files: ["src/**/*.{ts,tsx}"],
    ignores: ENV_FILES,
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "MemberExpression[object.name='process'][property.name='env']",
          message:
            "Do not read process.env here. Use getEnv() from src/lib/env.ts (server) or getPublicEnv() from src/lib/public-env.ts.",
        },
        {
          selector:
            "LogicalExpression[operator=/^(\\|\\||\\?\\?)$/] > MemberExpression.left[object.type='MemberExpression'][object.object.name='process'][object.property.name='env']",
          message:
            "No hardcoded env fallbacks (process.env.X || ...). Read env through src/lib/env.ts and fail when it is missing.",
        },
      ],
    },
  },
]);

export default eslintConfig;
