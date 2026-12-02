// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { console2 } from "forge-std/Script.sol";
import { IERC20 } from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import { IERC20Metadata } from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import { ElysiumScript } from "./ElysiumScript.sol";
import { FademanSafe, ISafe } from "../FademanSafe.sol";
import { FademanDeployer } from "../../src/FademanDeployer.sol";
import { FadeDistributor } from "../../src/FadeDistributor.sol";

/// ELYSIUM EDITION (2026-12-03): copy of the frozen Robinhood script (docs/deployment/SHA256SUMS, G2)
/// with chain ids 99901 / 99801. The contracts in src/ are used unchanged (same bytecode).
/// @title ActivateElysium (P2)
/// @notice The Safe calls `FademanDeployer.deploy($FADE, decimals, roles, caps)` once $FADE exists.
/// Without SAFE_SIGNATURES this script is read-only: it validates the inputs, simulates the call as
/// the Safe on a fork, and prints the calldata and the Safe transaction hash each signer must sign.
/// With SAFE_SIGNATURES it sorts them and sends `execTransaction` from the executor.
///
///   1. Prepare (agent, no key):
///      FACTORY_ADDRESS=<factory> EXPECTED_ADMIN_SAFE=<safe> EXPECTED_CHAIN_ID=99901 \
///      FADE_TOKEN_ADDRESS=<CA> FADE_EXPECTED_DECIMALS=18 FADE_EXPECTED_SYMBOL=FADE \
///      OPERATOR_ADDRESS=<server EOA> DAILY_CAP_TOKENS=5000000 PER_RECIPIENT_CAP_TOKENS=1250000 \
///      forge script script/elysium/ActivateElysium.s.sol --rpc-url $RPC
///   2. Each signer, on their own device:  cast wallet sign --no-hash <safeTxHash> --account <owner>
///   3. Dry run with signatures (agent):   ... SAFE_SIGNATURES=<s1>,<s2> SAFE_NONCE=<n> \
///      forge script script/elysium/ActivateElysium.s.sol --rpc-url $RPC --sender <executor>
///   4. Broadcast (human):  ALLOW_MAINNET_BROADCAST=1 ... same env ... \
///      --account fademan-elysium-deployer --sender <executor> --broadcast
///
/// Caps are given in whole tokens and scaled by the token's decimals. The Safe transaction is a
/// plain CALL (operation 0) without refund parameters. SAFE_NONCE pins the nonce that was signed.
contract ActivateElysium is ElysiumScript {
    struct Inputs {
        FademanDeployer factory;
        address token;
        uint8 expectedDecimals;
        string expectedSymbol;
        FademanDeployer.Roles roles;
        FademanDeployer.Caps caps;
    }

    function run() external {
        _guardChain();
        Inputs memory p;
        p.factory = FademanDeployer(vm.envAddress("FACTORY_ADDRESS"));
        require(address(p.factory).code.length > 0, "no code at FACTORY_ADDRESS");
        address safe = p.factory.admin();
        require(vm.envAddress("EXPECTED_ADMIN_SAFE") == safe, "factory admin != EXPECTED_ADMIN_SAFE");
        p.token = vm.envAddress("FADE_TOKEN_ADDRESS");
        p.expectedDecimals = uint8(vm.envUint("FADE_EXPECTED_DECIMALS"));
        p.expectedSymbol = vm.envOr("FADE_EXPECTED_SYMBOL", string(""));
        p.roles = FademanDeployer.Roles({ operator: vm.envAddress("OPERATOR_ADDRESS"), owner: safe });
        uint256 unit = 10 ** uint256(p.expectedDecimals);
        p.caps = FademanDeployer.Caps({
            daily: vm.envUint("DAILY_CAP_TOKENS") * unit,
            perRecipient: vm.envUint("PER_RECIPIENT_CAP_TOKENS") * unit
        });

        _validate(p);
        bytes memory data = abi.encodeCall(
            FademanDeployer.deploy, (IERC20(p.token), p.expectedDecimals, p.roles, p.caps)
        );
        _simulateAsSafe(p, data);

        uint256 safeNonce = vm.envOr("SAFE_NONCE", ISafe(safe).nonce());
        bytes32 safeTxHash = ISafe(safe)
            .getTransactionHash(address(p.factory), 0, data, 0, 0, 0, 0, address(0), address(0), safeNonce);

        console2.log("--- FADEMAN activation (Safe -> FademanDeployer.deploy) ---");
        _banner();
        console2.log("chainId:            ", block.chainid);
        console2.log("Safe:               ", safe);
        console2.log("Safe nonce:         ", safeNonce);
        console2.log("to (factory):       ", address(p.factory));
        console2.log("operation:           0 (CALL), value 0, no refund params");
        console2.log("token:              ", p.token);
        console2.log("decimals:           ", p.expectedDecimals);
        console2.log("operator:           ", p.roles.operator);
        console2.log("owner (Safe):       ", p.roles.owner);
        console2.log("dailyCap (raw):     ", p.caps.daily);
        console2.log("perRecipient (raw): ", p.caps.perRecipient);
        console2.log("FadeDistributor ->  ", p.factory.predictedDistributor());
        console2.log("calldata:");
        console2.logBytes(data);
        console2.log("safeTxHash (each owner signs this with `cast wallet sign --no-hash`):");
        console2.logBytes32(safeTxHash);

        bytes[] memory sigs = vm.envOr("SAFE_SIGNATURES", ",", new bytes[](0));
        if (sigs.length == 0) {
            console2.log("No SAFE_SIGNATURES: prepare/simulate only, nothing sent.");
            return;
        }
        require(safeNonce == ISafe(safe).nonce(), "SAFE_NONCE != current Safe nonce");
        bytes memory packed = _collectSignatures(safe, safeTxHash, sigs);

        vm.startBroadcast();
        bool ok = ISafe(safe)
            .execTransaction(address(p.factory), 0, data, 0, 0, 0, 0, address(0), payable(address(0)), packed);
        vm.stopBroadcast();
        require(ok, "execTransaction returned false");
        _assertDeployed(p);
        if (_isBroadcast()) {
            console2.log("Activation submitted. Confirm it on the explorer, then run");
            console2.log("VerifyElysiumDeployer.s.sol -- not final before that.");
        } else {
            console2.log("DRY RUN: execTransaction simulated with these signatures; NOT sent.");
        }
    }

    function _validate(Inputs memory p) internal view {
        require(!p.factory.used(), "factory already used: activation already happened");
        require(p.token.code.length > 0, "FADE_TOKEN_ADDRESS has no code");
        require(
            IERC20Metadata(p.token).decimals() == p.expectedDecimals,
            "token decimals != FADE_EXPECTED_DECIMALS"
        );
        if (bytes(p.expectedSymbol).length > 0) {
            require(
                keccak256(bytes(IERC20Metadata(p.token).symbol())) == keccak256(bytes(p.expectedSymbol)),
                "token symbol != FADE_EXPECTED_SYMBOL"
            );
        }
        require(p.roles.operator.code.length == 0, "operator must be a plain EOA");
        if (block.chainid == MAINNET_CHAIN_ID) {
            require(bytes(p.expectedSymbol).length > 0, "mainnet: FADE_EXPECTED_SYMBOL is required");
            FademanSafe.check(p.factory.admin(), 2, true);
            require(!FademanSafe.isExposed(p.roles.operator), "mainnet: operator is a known exposed key");
        }
    }

    /// @dev Runs the exact call as the Safe on the fork, checks the result, then rolls back.
    function _simulateAsSafe(Inputs memory p, bytes memory data) internal {
        uint256 snap = vm.snapshotState();
        vm.prank(p.factory.admin());
        (bool ok, bytes memory ret) = address(p.factory).call(data);
        if (!ok) {
            assembly {
                revert(add(ret, 32), mload(ret))
            }
        }
        _assertDeployed(p);
        vm.revertToState(snap);
        console2.log("Simulation as the Safe: OK (state rolled back).");
    }

    function _assertDeployed(Inputs memory p) internal view {
        FadeDistributor d = FadeDistributor(p.factory.predictedDistributor());
        require(p.factory.used(), "factory not marked used");
        require(address(d).code.length > 0, "distributor not at the predicted address");
        require(address(d.token()) == p.token, "distributor token");
        require(d.owner() == p.roles.owner, "distributor owner");
        require(d.operator() == p.roles.operator, "distributor operator");
        require(d.dailyCap() == p.caps.daily, "dailyCap");
        require(d.perRecipientCap() == p.caps.perRecipient, "perRecipientCap");
        require(!d.paused(), "distributor paused");
    }

    function _collectSignatures(address safe, bytes32 safeTxHash, bytes[] memory sigs)
        internal
        view
        returns (bytes memory packed)
    {
        address[] memory signers;
        (packed, signers) = FademanSafe.sortSignatures(safeTxHash, sigs);
        address[] memory owners = ISafe(safe).getOwners();
        require(signers.length >= ISafe(safe).getThreshold(), "fewer signatures than threshold");
        for (uint256 i; i < signers.length; ++i) {
            bool isOwner;
            for (uint256 j; j < owners.length; ++j) {
                if (owners[j] == signers[i]) isOwner = true;
            }
            require(isOwner, "a signature is not from a Safe owner (wrong hash or nonce?)");
            console2.log("signed by owner:", signers[i]);
        }
    }
}
