// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { console2 } from "forge-std/Script.sol";
import { IERC20Metadata } from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import { FademanScript } from "./FademanScript.sol";
import { FademanSafe } from "./FademanSafe.sol";
import { FademanDeployer } from "../src/FademanDeployer.sol";
import { FadeDistributor } from "../src/FadeDistributor.sol";

/// @title VerifyFademanDeployer
/// @notice Read-only check of a deployed `FademanDeployer` (never broadcast). Reports the status of
/// each address and reverts on any mismatch.
///
///   FACTORY_ADDRESS=<factory> EXPECTED_ADMIN_SAFE=<safe> EXPECTED_CHAIN_ID=4663 \
///   [EXPECTED_DISTRIBUTOR=<addr>] [FADE_TOKEN_ADDRESS=<CA>] [DENIED_TOKENS=<t1>,<t2>] \
///   forge script script/VerifyFademanDeployer.s.sol --rpc-url $RPC
///
/// P1 (before `deploy()`): factory code == this build, `used() == false`, nonce 1, reserved
/// address without code, admin = expected Safe (canonical, 2-of-3 on mainnet).
/// P2 (after): distributor code == this build at the predicted address, token / owner / operator /
/// caps as configured, factory nonce 2.
contract VerifyFademanDeployer is FademanScript {
    function run() external {
        require(!_isBroadcast(), "VerifyFademanDeployer is read-only: run it without --broadcast");
        FademanDeployer f = FademanDeployer(vm.envAddress("FACTORY_ADDRESS"));
        address expectedAdmin = vm.envAddress("EXPECTED_ADMIN_SAFE");
        uint256 expectedChainId = vm.envUint("EXPECTED_CHAIN_ID");
        require(block.chainid == expectedChainId, "RPC chain id != EXPECTED_CHAIN_ID");
        require(address(f).code.length > 0, "no code at FACTORY_ADDRESS");

        address admin = f.admin();
        require(admin == expectedAdmin, "factory admin != EXPECTED_ADMIN_SAFE");
        if (block.chainid == MAINNET_CHAIN_ID || block.chainid == TESTNET_CHAIN_ID) {
            FademanSafe.check(
                admin, block.chainid == MAINNET_CHAIN_ID ? 2 : 1, block.chainid == MAINNET_CHAIN_ID
            );
        }

        // Same bytecode as this build: a local, never-broadcast copy with the same admin (the only
        // immutable; the denylist lives in storage) must have the same runtime codehash.
        FademanDeployer local = new FademanDeployer(admin, new address[](0));
        require(
            address(local).codehash == address(f).codehash,
            "factory runtime code != this build (wrong source or compiler settings?)"
        );
        address[] memory denied = vm.envOr("DENIED_TOKENS", ",", new address[](0));
        for (uint256 i; i < denied.length; ++i) {
            require(f.deniedToken(denied[i]), "a DENIED_TOKENS entry is not denied on-chain");
        }

        address d = f.predictedDistributor();
        require(d == vm.computeCreateAddress(address(f), 1), "distributor prediction formula");
        address expD = vm.envOr("EXPECTED_DISTRIBUTOR", address(0));
        if (expD != address(0)) require(d == expD, "predictedDistributor != EXPECTED_DISTRIBUTOR");

        console2.log("--- FademanDeployer verification (read-only) ---");
        console2.log("chainId:          ", block.chainid);
        console2.log("FademanDeployer:  ", address(f));
        console2.log("admin (Safe):     ", admin);
        console2.log("FadeDistributor:  ", d);

        if (!f.used()) {
            require(vm.getNonce(address(f)) == 1, "factory nonce != 1 while unused");
            require(d.code.length == 0, "reserved distributor address already has code");
            console2.log("Factory:         DEPLOYED (code == this build, used() == false, nonce 1)");
            console2.log("FadeDistributor: RESERVED - NOT DEPLOYED (no code)");
            console2.log("$FADE:           NOT CONFIGURED");
            console2.log("Payouts:         NOT ACTIVE");
            return;
        }

        FadeDistributor dist = FadeDistributor(d);
        require(vm.getNonce(address(f)) == 2, "factory nonce != 2 after deploy");
        require(d.code.length > 0, "used() but the distributor is missing");
        address token = address(dist.token());
        address expectedToken = vm.envOr("FADE_TOKEN_ADDRESS", address(0));
        if (expectedToken != address(0)) require(token == expectedToken, "token != FADE_TOKEN_ADDRESS");
        require(dist.owner() == admin, "distributor owner != admin Safe");

        // Distributor code identical to this build. Runtime embeds only the immutables token and
        // owner, so a local copy with the same two values must match.
        FadeDistributor copy =
            new FadeDistributor(dist.token(), admin, address(0xdead), 1, 1);
        require(address(copy).codehash == d.codehash, "FadeDistributor code != this build");

        console2.log("Factory:         DEPLOYED, USED");
        console2.log("FadeDistributor: DEPLOYED (code == this build)");
        console2.log("token:           ", token);
        console2.log("symbol:          ", IERC20Metadata(token).symbol());
        console2.log("decimals:        ", IERC20Metadata(token).decimals());
        console2.log("operator:        ", dist.operator());
        console2.log("dailyCap (raw):  ", dist.dailyCap());
        console2.log("perRecipient:    ", dist.perRecipientCap());
        console2.log("paused:          ", dist.paused());
        console2.log("pool balance:    ", IERC20Metadata(token).balanceOf(d));
        console2.log("Payouts: activation in the app is a separate go/no-go (Phase J/K, G5)");
    }
}
