# FADEMAN contracts (Foundry)

On-chain part of FADEMAN on Robinhood Chain (mainnet 4663, testnet 46630). This is the only Solidity in the repo. The Next.js app does not import it: `contracts/**` is excluded from ESLint, `tsc` and the Next build.

| Contract | Role |
|---|---|
| `src/FadeDistributor.sol` | Holds the daily airdrop pool. The server key (`operator`) can only `payout(day, to, amount)`. Each `(day, recipient)` is paid at most once. There are daily and per-payout caps. The Safe (`owner`) can pause, rotate the operator, change the caps, and withdraw. |
| `src/FademanDeployer.sol` | One-time factory. It reserves the distributor address at `CREATE(factory, 1)` before $FADE exists. Later the Safe calls `deploy(token, decimals, roles, caps)` once. |

Plan, decisions and gates: [`docs/deployment/DEPLOYMENT_PLAN.md`](../docs/deployment/DEPLOYMENT_PLAN.md). Playbook: [`ROBINHOOD_PRE_CA_MAINNET_DEPLOYMENT.md`](../ROBINHOOD_PRE_CA_MAINNET_DEPLOYMENT.md).

## Setup

Foundry lives at `~/.foundry/bin` (add it to `PATH`, or call it by full path). The libraries are **copied, not git-installed**:

```bash
cd contracts
rsync -a --exclude .git --exclude .github \
  ../../fullstack-cognita/contracts/lib/forge-std ../../fullstack-cognita/contracts/lib/openzeppelin-contracts lib/
grep '"version"' lib/openzeppelin-contracts/package.json lib/forge-std/package.json   # 5.7.0 / 1.16.2
```

`lib/`, `out/` and `cache/` are git-ignored.

## Checks

```bash
forge build --sizes
forge test                                   # unit + fuzz (fork tests skip without FORK_RPC_URL)
FOUNDRY_PROFILE=ci forge test                # fuzz 10,000 runs
FORK_RPC_URL=https://rpc.mainnet.chain.robinhood.com forge test --match-path 'test/fork/*'
forge coverage --no-match-path 'test/fork/*' --report summary
./script/fork-rehearsal.sh https://rpc.mainnet.chain.robinhood.com   # whole flow on a LOCAL Anvil fork
shasum -a 256 -c ../docs/deployment/SHA256SUMS                       # sources unchanged since G2
```

## Scripts

| Script | Phase | Broadcast |
|---|---|---|
| `CreateFademanSafe.s.sol` | T1: Safe 2-of-3 (deployer nonce 0) | human |
| `DeployFademanDeployer.s.sol` | T2: factory (deployer nonce 1, address pinned with `EXPECTED_FACTORY_ADDRESS`) | human |
| `VerifyFademanDeployer.s.sol` | P1/P2 status, read-only | never |
| `ActivateFademan.s.sol` | P2: prepare → signatures → `execTransaction` | human |

Mainnet guards apply on chain 4663, including a local fork of it:
- `EXPECTED_CHAIN_ID=4663` is required.
- No `DEPLOYER_PRIVATE_KEY` in env; use `--account` or `--ledger`.
- A broadcast needs `ALLOW_MAINNET_BROADCAST=1`, which only a human sets.
- Owners must be plain EOAs, never an exposed key (`FademanSafe.isExposed`), and threshold must be ≥ 2.

An AI agent only runs dry runs, the fork rehearsal, and Verify.
