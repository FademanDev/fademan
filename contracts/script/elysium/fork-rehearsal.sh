#!/usr/bin/env bash
# ELYSIUM copy (2026-12-03) of script/fork-rehearsal.sh (frozen, Robinhood). LOCAL rehearsal of the
# whole FADEMAN pre-CA flow with the Elysium scripts (script/elysium/*), on an Anvil fork PINNED to a block:
#   T1 Safe -> T2 factory (dry run, then pinned broadcast) -> Verify P1 -> stand-in token ->
#   Activate (prepare, 2 signatures, dry run, broadcast) -> Verify P2 -> payout smoke -> 2nd activation refused.
# Nothing is sent to a real chain: every broadcast goes to the Anvil started here on 127.0.0.1.
#
#   ./script/elysium/fork-rehearsal.sh https://rpc.elysium.kinetiq.xyz [fork-block]
#
# Keys are deterministic test keys (fork only). Anvil's default accounts are NOT used (on 4663 they
# carry an EIP-7702 delegation). The token is MockFade18 (tFADE18), created inside the fork only.
# Ends by running test/fork/ElysiumSafeFork.t.sol with ELYSIUM_FORK_REQUIRED=1 and refusing any skip.
set -euo pipefail
cd "$(dirname "$0")/../.."

FORK_RPC="${1:?usage: $0 <fork-rpc-url> [fork-block]}"
FORK_BLOCK="${2:-$(cast block-number --rpc-url "$FORK_RPC")}"
PORT="${REHEARSAL_PORT:-8549}"
RPC="http://127.0.0.1:$PORT"
export PATH="$HOME/.foundry/bin:$PATH"

key() { cast keccak "fademan-elysium-rehearsal-$1"; }
K0=$(key 0)                              # deployer / executor
K1=$(key 1); K2=$(key 2); K3=$(key 3)    # Safe owners
KOP=$(key operator)                      # distributor operator (server key in production)
A0=$(cast wallet address "$K0"); A1=$(cast wallet address "$K1")
A2=$(cast wallet address "$K2"); A3=$(cast wallet address "$K3"); AOP=$(cast wallet address "$KOP")

# Never carry deploy env from the operator's shell into the rehearsal.
unset DEPLOYER_PRIVATE_KEY ETH_RPC_URL SAFE_SIGNATURES SAFE_NONCE FADE_TOKEN_ADDRESS OPERATOR_ADDRESS \
  ADMIN_SAFE EXPECTED_FACTORY_ADDRESS EXPECTED_DEPLOYER_NONCE FACTORY_ADDRESS DENIED_TOKENS EXPECTED_SAFE_OWNERS

# The fork keeps the real chain id: Foundry logs would look like a real deployment. Scratch dir.
SCRATCH=$(mktemp -d)
export FOUNDRY_BROADCAST="$SCRATCH/broadcast" FOUNDRY_CACHE_PATH="$SCRATCH/cache"

anvil --fork-url "$FORK_RPC" --fork-block-number "$FORK_BLOCK" --port "$PORT" --silent &
ANVIL=$!
trap 'kill $ANVIL 2>/dev/null || true; rm -rf "$SCRATCH"' EXIT
for _ in $(seq 1 60); do cast chain-id --rpc-url "$RPC" >/dev/null 2>&1 && break; sleep 0.5; done
kill -0 $ANVIL 2>/dev/null || { echo "anvil did not start (port $PORT busy?)" >&2; exit 1; }
case "$(cast client --rpc-url "$RPC")" in anvil*) ;; *) echo "$RPC is not Anvil -- abort" >&2; exit 1 ;; esac
CHAIN=$(cast chain-id --rpc-url "$RPC")
[ "$(cast chain-id --rpc-url "$FORK_RPC")" = "$CHAIN" ] || { echo "fork chain id mismatch" >&2; exit 1; }
[ "$CHAIN" = "99901" ] || { echo "not an Elysium mainnet fork (chain $CHAIN)" >&2; exit 1; }
# Safe here: every broadcast below targets the local Anvil only.
export EXPECTED_CHAIN_ID=$CHAIN ALLOW_MAINNET_BROADCAST=1
for a in $A0 $A1 $A2 $A3 $AOP; do
  [ "$(cast codesize "$a" --rpc-url "$RPC")" = "0" ] || { echo "rehearsal account $a has code" >&2; exit 1; }
done
cast rpc anvil_setBalance "$A0" 0x56BC75E2D63100000 --rpc-url "$RPC" >/dev/null    # 100 HYPE, fork only
cast rpc anvil_setBalance "$AOP" 0xDE0B6B3A7640000 --rpc-url "$RPC" >/dev/null     # 1 HYPE, fork only
echo "== fork of chain $CHAIN pinned at block $FORK_BLOCK on $RPC"

bc()  { forge script "$@" --rpc-url "$RPC" --private-key "$K0" --broadcast --slow 2>&1; }
dry() { forge script "$@" --rpc-url "$RPC" --sender "$A0" 2>&1; }
addr() { grep -E "$1" | head -1 | grep -oE '0x[0-9a-fA-F]{40}' | head -1; }
need() { echo "$1" | grep -qE "$2" || { echo "$1"; echo "MISSING: $2" >&2; exit 1; }; }

echo "== 1. T1 CreateElysiumSafe (dry run, then broadcast)"
OUT=$(SAFE_OWNERS=$A1,$A2,$A3 SAFE_THRESHOLD=2 SAFE_SALT_NONCE=99901777 dry script/elysium/CreateElysiumSafe.s.sol)
need "$OUT" "MODE: DRY RUN"
PRED_SAFE=$(echo "$OUT" | addr "Predicted Safe:")
OUT=$(SAFE_OWNERS=$A1,$A2,$A3 SAFE_THRESHOLD=2 SAFE_SALT_NONCE=99901777 bc script/elysium/CreateElysiumSafe.s.sol)
need "$OUT" "MODE: BROADCAST"
SAFE=$(echo "$OUT" | addr "Safe: ")
[ "$SAFE" = "$PRED_SAFE" ] || { echo "$OUT"; echo "Safe != prediction" >&2; exit 1; }
echo "   Safe $SAFE"

echo "== 2. T2 DeployElysiumDeployer dry run (no key, --sender only)"
OUT=$(ADMIN_SAFE=$SAFE dry script/elysium/DeployElysiumDeployer.s.sol)
need "$OUT" "MODE: DRY RUN"
FACTORY=$(echo "$OUT" | addr "FademanDeployer: ")
DIST=$(echo "$OUT" | addr "FadeDistributor \(reserved\)")
[ -n "$FACTORY" ] && [ -n "$DIST" ] || { echo "$OUT"; exit 1; }
[ "$FACTORY" = "$(cast compute-address "$A0" --nonce 1 | grep -oE '0x[0-9a-fA-F]{40}')" ] \
  || { echo "factory is not CREATE(deployer, 1)" >&2; exit 1; }
echo "   predicted factory $FACTORY | distributor $DIST"

echo "== 2b. mainnet guard: broadcast without EXPECTED_FACTORY_ADDRESS must fail"
if ADMIN_SAFE=$SAFE bc script/elysium/DeployElysiumDeployer.s.sol >/dev/null 2>&1; then
  echo "FAIL: unpinned mainnet broadcast was not refused" >&2; exit 1
fi
[ "$(cast codesize "$FACTORY" --rpc-url "$RPC")" = "0" ] || { echo "factory created by the refused run" >&2; exit 1; }

echo "== 2c. nonce guard: broadcast pinned to the wrong deployer nonce must fail"
if ADMIN_SAFE=$SAFE EXPECTED_FACTORY_ADDRESS=$FACTORY EXPECTED_DEPLOYER_NONCE=2 bc script/elysium/DeployElysiumDeployer.s.sol >/dev/null 2>&1; then
  echo "FAIL: wrong EXPECTED_DEPLOYER_NONCE was not refused" >&2; exit 1
fi
[ "$(cast codesize "$FACTORY" --rpc-url "$RPC")" = "0" ] || { echo "factory created by the refused run" >&2; exit 1; }

echo "== 3. T2 broadcast (factory address and deployer nonce pinned)"
OUT=$(ADMIN_SAFE=$SAFE EXPECTED_FACTORY_ADDRESS=$FACTORY EXPECTED_DEPLOYER_NONCE=1 bc script/elysium/DeployElysiumDeployer.s.sol)
need "$OUT" "MODE: BROADCAST"

echo "== 4. Verify P1 (read-only): wrong owner list must fail, the right one must pass"
if FACTORY_ADDRESS=$FACTORY EXPECTED_ADMIN_SAFE=$SAFE EXPECTED_DISTRIBUTOR=$DIST EXPECTED_SAFE_OWNERS=$A1,$A2,$AOP \
  forge script script/elysium/VerifyElysiumDeployer.s.sol --rpc-url "$RPC" >/dev/null 2>&1; then
  echo "FAIL: Verify accepted a wrong owner list" >&2; exit 1
fi
[ "$(cast compute-address "$FACTORY" --nonce 1 | grep -oE '0x[0-9a-fA-F]{40}')" = "$DIST" ] || { echo "independent CREATE(factory,1) != reserved" >&2; exit 1; }
OUT=$(FACTORY_ADDRESS=$FACTORY EXPECTED_ADMIN_SAFE=$SAFE EXPECTED_DISTRIBUTOR=$DIST EXPECTED_SAFE_OWNERS=$A1,$A2,$A3 \
  forge script script/elysium/VerifyElysiumDeployer.s.sol --rpc-url "$RPC" 2>&1)
need "$OUT" "FadeDistributor: RESERVED - NOT DEPLOYED"
echo "$OUT" | grep -E "Factory:|FadeDistributor:|FADE:|Payouts:"
[ "$(cast codesize "$DIST" --rpc-url "$RPC")" = "0" ]

echo "== 5. Stand-in token (tFADE18, fork only)"
BYTECODE=$(forge inspect test/mocks/MockFade18.sol:MockFade18 bytecode)
TOKEN=$(cast send --rpc-url "$RPC" --private-key "$K0" --create "$BYTECODE" --json | jq -r '.contractAddress')
[ "$(cast call "$TOKEN" "symbol()(string)" --rpc-url "$RPC")" = '"tFADE18"' ] || { echo "bad token" >&2; exit 1; }
echo "   token $TOKEN"

ACT_ENV=(FACTORY_ADDRESS=$FACTORY EXPECTED_ADMIN_SAFE=$SAFE FADE_TOKEN_ADDRESS=$TOKEN
  FADE_EXPECTED_DECIMALS=18 FADE_EXPECTED_SYMBOL=tFADE18 OPERATOR_ADDRESS=$AOP
  DAILY_CAP_TOKENS=5000000 PER_RECIPIENT_CAP_TOKENS=1250000)

echo "== 6. Activate: prepare (simulated as the Safe, nothing sent)"
OUT=$(env "${ACT_ENV[@]}" forge script script/elysium/ActivateElysium.s.sol --rpc-url "$RPC" 2>&1)
need "$OUT" "Simulation as the Safe: OK"
need "$OUT" "No SAFE_SIGNATURES"
HASH=$(echo "$OUT" | grep -A1 "safeTxHash" | grep -oE '0x[0-9a-f]{64}' | head -1)
SNONCE=$(echo "$OUT" | grep "Safe nonce:" | grep -oE '[0-9]+$')
echo "   safeTxHash $HASH (Safe nonce $SNONCE)"

echo "== 7. Two owner signatures (3 and 1, deliberately unordered)"
S3=$(cast wallet sign --no-hash "$HASH" --private-key "$K3")
S1=$(cast wallet sign --no-hash "$HASH" --private-key "$K1")

echo "== 8. Dry run with signatures, then broadcast"
OUT=$(env "${ACT_ENV[@]}" SAFE_SIGNATURES="$S3,$S1" SAFE_NONCE=$SNONCE \
  forge script script/elysium/ActivateElysium.s.sol --rpc-url "$RPC" --sender "$A0" 2>&1)
need "$OUT" "DRY RUN: execTransaction simulated"
[ "$(cast codesize "$DIST" --rpc-url "$RPC")" = "0" ] || { echo "dry run deployed something" >&2; exit 1; }
OUT=$(export "${ACT_ENV[@]}" SAFE_SIGNATURES="$S3,$S1" SAFE_NONCE=$SNONCE; bc script/elysium/ActivateElysium.s.sol)
need "$OUT" "Activation submitted"
echo "$OUT" | grep "signed by owner"

echo "== 9. Verify P2 (read-only)"
OUT=$(FACTORY_ADDRESS=$FACTORY EXPECTED_ADMIN_SAFE=$SAFE EXPECTED_DISTRIBUTOR=$DIST FADE_TOKEN_ADDRESS=$TOKEN EXPECTED_SAFE_OWNERS=$A1,$A2,$A3 \
  forge script script/elysium/VerifyElysiumDeployer.s.sol --rpc-url "$RPC" 2>&1)
need "$OUT" "FadeDistributor: DEPLOYED \(code == this build\)"
echo "$OUT" | grep -E "Factory:|FadeDistributor:|token:|operator:|dailyCap|perRecipient|paused:"

echo "== 10. Payout smoke (fork only): fund pool, pay yesterday's #1, double pay refused"
cast send "$TOKEN" "mint(address,uint256)" "$DIST" 15000000000000000000000000 --rpc-url "$RPC" --private-key "$K0" >/dev/null
DAY=$(( $(cast call "$DIST" "currentDay()(uint32)" --rpc-url "$RPC" | awk '{print $1}') - 1 ))
WIN=$(cast wallet address "$(key winner)")
cast send "$DIST" "payout(uint32,address,uint256)" "$DAY" "$WIN" 1250000000000000000000000 \
  --rpc-url "$RPC" --private-key "$KOP" >/dev/null
[ "$(cast call "$TOKEN" "balanceOf(address)(uint256)" "$WIN" --rpc-url "$RPC" | awk '{print $1}')" = "1250000000000000000000000" ] \
  || { echo "payout amount wrong" >&2; exit 1; }
if cast send "$DIST" "payout(uint32,address,uint256)" "$DAY" "$WIN" 1 --rpc-url "$RPC" --private-key "$KOP" >/dev/null 2>&1; then
  echo "FAIL: second payout for the same (day, recipient) went through" >&2; exit 1
fi
echo "   paid $WIN for day $DAY; repeat refused"

echo "== 11. Second activation must fail"
if env "${ACT_ENV[@]}" forge script script/elysium/ActivateElysium.s.sol --rpc-url "$RPC" >/dev/null 2>&1; then
  echo "FAIL: second activation was not refused" >&2; exit 1
fi
echo "   refused (factory already used)"
echo "== 12. Fork test suite against the same pinned block (a skip counts as a failure)"
OUT=$(ELYSIUM_FORK_RPC_URL="$FORK_RPC" ELYSIUM_FORK_BLOCK="$FORK_BLOCK" ELYSIUM_FORK_REQUIRED=1 \
  forge test --match-path test/fork/ElysiumSafeFork.t.sol 2>&1)
SUITE=$(echo "$OUT" | grep -E "Suite result" | tail -1)
echo "   $SUITE"
echo "$SUITE" | grep -qE "ok\. [1-9][0-9]* passed; 0 failed; 0 skipped" || { echo "$OUT"; echo "fork suite not fully executed" >&2; exit 1; }
echo "== LOCAL REHEARSAL PASSED (Elysium $CHAIN, block $FORK_BLOCK). Nothing was sent to a real chain."
