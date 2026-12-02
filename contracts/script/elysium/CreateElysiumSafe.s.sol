// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { console2 } from "forge-std/Script.sol";
import { ElysiumScript } from "./ElysiumScript.sol";
import { FademanSafe, ISafe, ISafeProxyFactory } from "../FademanSafe.sol";

/// ELYSIUM EDITION (2026-12-03): copy of the frozen Robinhood script (docs/deployment/SHA256SUMS, G2)
/// with chain ids 99901 / 99801. The contracts in src/ are used unchanged (same bytecode).
/// @title CreateElysiumSafe (T1)
/// @notice Creates the FADEMAN Safe (v1.4.1, SafeL2) through the canonical SafeProxyFactory. The
/// Safe{Wallet} UI does not list Elysium, so this is the CLI path. The canonical v1.4.1
/// contracts ARE on 99901 (codehash == FademanSafe constants, checked 2026-12-03); NOT on 99801.
///
///   Dry run (agent, no key):
///     SAFE_OWNERS=<o1>,<o2>,<o3> SAFE_THRESHOLD=2 SAFE_SALT_NONCE=<n> EXPECTED_CHAIN_ID=99901 \
///     forge script script/elysium/CreateElysiumSafe.s.sol --rpc-url $RPC --sender <deployer>
///   Broadcast (human only):
///     ALLOW_MAINNET_BROADCAST=1 ... same env ... forge script script/elysium/CreateElysiumSafe.s.sol \
///     --rpc-url $RPC --account fademan-elysium-deployer --sender <deployer> --broadcast
///
/// The Safe address is deterministic (CREATE2 over owners, threshold and SAFE_SALT_NONCE) and is
/// checked after creation. Mainnet: threshold >= 2, owners plain EOAs, no exposed owner.
contract CreateElysiumSafe is ElysiumScript {
    function run() external returns (address safe) {
        _guardChain();
        address payer = _sender();
        address[] memory owners = vm.envAddress("SAFE_OWNERS", ",");
        uint256 threshold = vm.envUint("SAFE_THRESHOLD");
        uint256 saltNonce = vm.envUint("SAFE_SALT_NONCE");

        require(threshold >= 1 && threshold <= owners.length, "invalid SAFE_THRESHOLD");
        for (uint256 i; i < owners.length; ++i) {
            // Plain EOAs only: no contract and no EIP-7702 delegation (checked on every chain; a delegated
            // EOA runs third-party code that Safe accepts as an EIP-1271 signer).
            require(
                owners[i] != address(0) && owners[i].code.length == 0,
                "owner must be a plain EOA (no code, no EIP-7702 delegation)"
            );
            require(owners[i] != payer, "the deployer must not be a Safe owner");
            for (uint256 j; j < i; ++j) {
                require(owners[i] != owners[j], "duplicate owner");
            }
        }
        if (block.chainid == MAINNET_CHAIN_ID) {
            require(threshold >= 2, "mainnet: threshold must be >= 2");
            require(!FademanSafe.isExposed(payer), "mainnet: deployer is a known exposed key");
            // Playbook §3.1: tx #0 = this Safe, tx #1 = the factory at CREATE(deployer, 1).
            require(vm.getNonce(payer) == 0, "mainnet: deployer must be a fresh wallet (nonce 0)");
            require(payer.code.length == 0, "mainnet: deployer has code (EIP-7702?)");
            for (uint256 i; i < owners.length; ++i) {
                require(!FademanSafe.isExposed(owners[i]), "mainnet: owner is a known exposed key");
            }
        }
        require(
            FademanSafe.SAFE_L2_SINGLETON.codehash == FademanSafe.SAFE_L2_SINGLETON_CODEHASH,
            "SafeL2 singleton missing or not canonical on this chain"
        );
        require(
            FademanSafe.SAFE_PROXY_FACTORY.codehash == FademanSafe.SAFE_PROXY_FACTORY_CODEHASH,
            "SafeProxyFactory missing or not canonical on this chain"
        );
        require(
            FademanSafe.SAFE_FALLBACK_HANDLER.codehash
                == FademanSafe.SAFE_FALLBACK_HANDLER_CODEHASH,
            "fallback handler missing or not canonical on this chain"
        );

        bytes memory initializer = abi.encodeCall(
            ISafe.setup,
            (
                owners,
                threshold,
                address(0),
                "",
                FademanSafe.SAFE_FALLBACK_HANDLER,
                address(0),
                0,
                payable(address(0))
            )
        );
        address predicted = _predict(initializer, saltNonce);
        require(predicted.code.length == 0, "a Safe already exists at the predicted address");
        console2.log("Predicted Safe:", predicted);
        console2.log("deployer nonce before:", vm.getNonce(payer));

        vm.startBroadcast();
        safe = ISafeProxyFactory(FademanSafe.SAFE_PROXY_FACTORY)
            .createProxyWithNonce(FademanSafe.SAFE_L2_SINGLETON, initializer, saltNonce);
        vm.stopBroadcast();

        require(safe == predicted, "Safe address != prediction");
        (address[] memory got, uint256 th) =
            FademanSafe.check(safe, threshold, block.chainid == MAINNET_CHAIN_ID);
        require(th == threshold && got.length == owners.length, "Safe setup mismatch");

        console2.log("--- FADEMAN Safe (T1) ---");
        _banner();
        console2.log("chainId:   ", block.chainid);
        console2.log("deployer:  ", payer);
        console2.log("Safe:      ", safe);
        console2.log("threshold: ", th);
        for (uint256 i; i < got.length; ++i) {
            console2.log("owner:     ", got[i]);
        }
    }

    function _predict(bytes memory initializer, uint256 saltNonce) internal pure returns (address) {
        bytes32 salt = keccak256(abi.encodePacked(keccak256(initializer), saltNonce));
        bytes memory deploymentData = abi.encodePacked(
            ISafeProxyFactory(FademanSafe.SAFE_PROXY_FACTORY).proxyCreationCode(),
            uint256(uint160(FademanSafe.SAFE_L2_SINGLETON))
        );
        return vm.computeCreate2Address(
            salt, keccak256(deploymentData), FademanSafe.SAFE_PROXY_FACTORY
        );
    }
}
