// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { Script, console2 } from "forge-std/Script.sol";
import { VmSafe } from "forge-std/Vm.sol";

/// @notice Base of every FADEMAN factory script on ELYSIUM (Kinetiq L2, gas HYPE; copy of the frozen
/// script/FademanScript.sol with chain ids 99901 / 99801): tells a dry run from a real broadcast, and locks
/// mainnet (playbook §9.4).
abstract contract ElysiumScript is Script {
    uint256 internal constant MAINNET_CHAIN_ID = 99901;
    uint256 internal constant TESTNET_CHAIN_ID = 99801;
    uint256 internal constant ANVIL_CHAIN_ID = 31337;

    /// @dev True only under `forge script --broadcast` (or `--resume`).
    function _isBroadcast() internal view returns (bool) {
        return vm.isContext(VmSafe.ForgeContext.ScriptBroadcast)
            || vm.isContext(VmSafe.ForgeContext.ScriptResume);
    }

    function _banner() internal view {
        if (_isBroadcast()) {
            console2.log("MODE: BROADCAST -- final only after confirmation + the Verify script");
        } else {
            console2.log("MODE: DRY RUN -- simulation only, NOTHING was sent to any chain");
        }
    }

    /// @dev Supported chains only; EXPECTED_CHAIN_ID must match the RPC. On mainnet (also a local
    /// fork of it, which keeps chain id 99901): EXPECTED_CHAIN_ID=99901 is mandatory, no private key
    /// in env (keystore/Ledger only), and a broadcast needs ALLOW_MAINNET_BROADCAST=1, set by a
    /// human -- never by an AI agent, except inside the local fork rehearsal.
    function _guardChain() internal view {
        uint256 expected = vm.envOr("EXPECTED_CHAIN_ID", uint256(0));
        if (expected != 0) require(expected == block.chainid, "EXPECTED_CHAIN_ID != RPC chain id");
        require(
            block.chainid == MAINNET_CHAIN_ID || block.chainid == TESTNET_CHAIN_ID
                || block.chainid == ANVIL_CHAIN_ID,
            "unsupported chain"
        );
        if (block.chainid == MAINNET_CHAIN_ID) {
            require(expected == MAINNET_CHAIN_ID, "mainnet: set EXPECTED_CHAIN_ID=99901");
            require(
                vm.envOr("DEPLOYER_PRIVATE_KEY", uint256(0)) == 0,
                "mainnet: use --account/--ledger, not DEPLOYER_PRIVATE_KEY"
            );
            if (_isBroadcast()) {
                require(
                    vm.envOr("ALLOW_MAINNET_BROADCAST", uint256(0)) == 1,
                    "mainnet broadcast requires ALLOW_MAINNET_BROADCAST=1 (human only)"
                );
            }
        }
    }

    /// @dev The account the script runs as. Without --sender/--account/--private-key, forge uses
    /// its default sender and every predicted address would be wrong.
    function _sender() internal view returns (address s) {
        s = tx.origin;
        require(s != DEFAULT_SENDER, "pass --sender <addr> (with --account/--ledger to broadcast)");
    }
}
