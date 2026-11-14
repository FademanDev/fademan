// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { console2 } from "forge-std/Script.sol";
import { FademanScript } from "./FademanScript.sol";
import { FademanSafe } from "./FademanSafe.sol";
import { FademanDeployer } from "../src/FademanDeployer.sol";

/// @title DeployFademanDeployer (T2)
/// @notice Deploys the one-time `FademanDeployer` factory (reservation, status P1). It does NOT
/// deploy `FadeDistributor` and needs no token: that comes later from the Safe through `deploy()`
/// (script/ActivateFademan.s.sol).
///
///   Dry run (agent, no key) -> note "FademanDeployer" and "FadeDistributor (reserved)":
///     ADMIN_SAFE=<safe> EXPECTED_CHAIN_ID=4663 [DENIED_TOKENS=<t1>,<t2>] \
///     forge script script/DeployFademanDeployer.s.sol --rpc-url $RPC --sender <deployer>
///   Broadcast (human only; factory address pinned from the dry run):
///     ALLOW_MAINNET_BROADCAST=1 ADMIN_SAFE=<safe> EXPECTED_CHAIN_ID=4663 \
///     EXPECTED_FACTORY_ADDRESS=<from dry run> [DENIED_TOKENS=...] \
///     forge script script/DeployFademanDeployer.s.sol --rpc-url $RPC \
///     --account fademan-mainnet-deployer --sender <deployer> --broadcast
///
/// Env: ADMIN_SAFE (required), EXPECTED_FACTORY_ADDRESS (required on mainnet broadcast),
/// DENIED_TOKENS (optional; FADE_TEST_TOKEN is always denied by the contract),
/// SAFE_MIN_THRESHOLD (testnet/Anvil only, default 2).
contract DeployFademanDeployer is FademanScript {
    uint256 internal constant MAINNET_MIN_THRESHOLD = 2;

    function run() external returns (FademanDeployer factory) {
        _guardChain();
        address deployer = _sender();
        address admin = vm.envAddress("ADMIN_SAFE");
        address expectedFactory = vm.envOr("EXPECTED_FACTORY_ADDRESS", address(0));
        address[] memory denied = vm.envOr("DENIED_TOKENS", ",", new address[](0));
        uint256 minThreshold = vm.envOr("SAFE_MIN_THRESHOLD", MAINNET_MIN_THRESHOLD);

        _validateAdmin(admin, deployer, minThreshold);
        if (block.chainid == MAINNET_CHAIN_ID && _isBroadcast()) {
            require(expectedFactory != address(0), "mainnet broadcast: set EXPECTED_FACTORY_ADDRESS");
        }

        uint256 nonce = vm.getNonce(deployer);
        address predictedFactory = vm.computeCreateAddress(deployer, nonce);
        if (expectedFactory != address(0)) {
            require(
                predictedFactory == expectedFactory,
                "deployer nonce moved: factory would not land on EXPECTED_FACTORY_ADDRESS"
            );
        }
        address predictedDistributor = vm.computeCreateAddress(predictedFactory, 1);
        require(predictedFactory.code.length == 0, "predicted factory address already has code");
        require(predictedDistributor.code.length == 0, "reserved address already has code");

        vm.startBroadcast();
        factory = new FademanDeployer(admin, denied);
        vm.stopBroadcast();

        require(address(factory) == predictedFactory, "factory address != prediction");
        require(factory.admin() == admin, "factory admin != ADMIN_SAFE");
        require(!factory.used(), "factory already used");
        require(vm.getNonce(address(factory)) == 1, "factory nonce != 1");
        require(factory.predictedDistributor() == predictedDistributor, "distributor prediction");
        require(predictedDistributor.code.length == 0, "reserved address has code after deploy");
        for (uint256 i; i < denied.length; ++i) {
            require(factory.deniedToken(denied[i]), "denylist not stored");
        }

        console2.log("--- FademanDeployer (reservation, P1) ---");
        _banner();
        console2.log("chainId:                     ", block.chainid);
        console2.log("deployer:                    ", deployer);
        console2.log("deployer nonce used:         ", nonce);
        console2.log("FademanDeployer:             ", address(factory));
        console2.log("admin (Safe):                ", admin);
        console2.log("FadeDistributor (reserved):  ", predictedDistributor);
        console2.log("denied tokens (extra):       ", denied.length);
        console2.log("FadeDistributor: NOT DEPLOYED. $FADE: NOT CONFIGURED. Payouts: NOT ACTIVE.");
        console2.log("Reserved only after the broadcast is confirmed AND VerifyFademanDeployer passes.");
    }

    function _validateAdmin(address admin, address deployer, uint256 minThreshold) internal view {
        require(admin != address(0), "ADMIN_SAFE is required");
        require(admin != deployer, "admin must be the Safe, not the deployer");
        require(admin.code.length > 0, "ADMIN_SAFE has no code (an EOA cannot be admin)");
        if (block.chainid == MAINNET_CHAIN_ID) {
            require(!FademanSafe.isExposed(deployer), "mainnet: deployer is a known exposed key");
            FademanSafe.check(admin, MAINNET_MIN_THRESHOLD, true);
        } else if (block.chainid == TESTNET_CHAIN_ID) {
            FademanSafe.check(admin, minThreshold, false);
        }
    }
}
