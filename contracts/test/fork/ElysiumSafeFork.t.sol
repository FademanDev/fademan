// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { Test } from "forge-std/Test.sol";
import { IERC20 } from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import { FademanDeployer } from "../../src/FademanDeployer.sol";
import { FadeDistributor } from "../../src/FadeDistributor.sol";
import { FademanSafe, ISafe, ISafeProxyFactory } from "../../script/FademanSafe.sol";
import { MockFade18 } from "../mocks/MockFade18.sol";

/// @notice ELYSIUM copy (2026-12-03) of test/fork/FademanDeployerSafeFork.t.sol: the factory flow with
/// the REAL canonical Safe v1.4.1 on a LOCAL fork of Elysium mainnet 99901, pinned to a block. Nothing
/// is sent to any chain: Safe, factory and token exist only in the fork's memory.
///
///   ELYSIUM_FORK_RPC_URL=https://rpc.elysium.kinetiq.xyz ELYSIUM_FORK_BLOCK=<n> ELYSIUM_FORK_REQUIRED=1 \
///     forge test --match-path test/fork/ElysiumSafeFork.t.sol -vv
///
/// With ELYSIUM_FORK_REQUIRED=1 a missing RPC makes every test FAIL (never a silent skip). Without
/// it (plain `forge test`) the suite skips and logs that the Safe flow was NOT validated.
contract ElysiumSafeForkTest is Test {
    bool internal ready;
    ISafe internal safe;
    FademanDeployer internal f;
    MockFade18 internal token;

    address internal o1;
    address internal o2;
    address internal o3;
    uint256 internal k1;
    uint256 internal k2;
    uint256 internal k3;
    address internal deployer = makeAddr("fork-deployer");
    address internal executor = makeAddr("fork-executor");
    address internal operator = makeAddr("fork-operator");

    function setUp() public {
        string memory rpc = vm.envOr("ELYSIUM_FORK_RPC_URL", string(""));
        if (bytes(rpc).length == 0) {
            require(vm.envOr("ELYSIUM_FORK_REQUIRED", uint256(0)) == 0, "ELYSIUM_FORK_REQUIRED=1 but ELYSIUM_FORK_RPC_URL is empty");
            return;
        }
        uint256 pin = vm.envOr("ELYSIUM_FORK_BLOCK", uint256(0));
        if (pin == 0) vm.createSelectFork(rpc);
        else vm.createSelectFork(rpc, pin);
        require(block.chainid == 99901 || block.chainid == 99801, "fork is not Elysium (99901/99801)");

        (o1, k1) = makeAddrAndKey("fademan-fork-owner-1");
        (o2, k2) = makeAddrAndKey("fademan-fork-owner-2");
        (o3, k3) = makeAddrAndKey("fademan-fork-owner-3");
        address[] memory owners = new address[](3);
        owners[0] = o1;
        owners[1] = o2;
        owners[2] = o3;
        bytes memory init = abi.encodeCall(
            ISafe.setup,
            (owners, 2, address(0), "", FademanSafe.SAFE_FALLBACK_HANDLER, address(0), 0, payable(address(0)))
        );
        safe = ISafe(
            ISafeProxyFactory(FademanSafe.SAFE_PROXY_FACTORY)
                .createProxyWithNonce(FademanSafe.SAFE_L2_SINGLETON, init, uint256(keccak256("fademan-fork-safe")))
        );
        vm.prank(deployer);
        f = new FademanDeployer(address(safe), new address[](0));
        token = new MockFade18();
        ready = true;
    }

    function _skipIfNoFork() internal {
        if (!ready) {
            emit log("SKIPPED: set ELYSIUM_FORK_RPC_URL -- factory + real Safe on Elysium NOT validated");
            vm.skip(true);
        }
    }

    function _data(uint8 dec) internal view returns (bytes memory) {
        return abi.encodeCall(
            FademanDeployer.deploy,
            (
                IERC20(address(token)),
                dec,
                FademanDeployer.Roles(operator, address(safe)),
                FademanDeployer.Caps(5_000_000e18, 1_250_000e18)
            )
        );
    }

    function _hash(address to, bytes memory data) internal view returns (bytes32) {
        return safe.getTransactionHash(to, 0, data, 0, 0, 0, 0, address(0), address(0), safe.nonce());
    }

    function _sig(uint256 key, bytes32 h) internal pure returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, h);
        return abi.encodePacked(r, s, v);
    }

    function _packed(address to, bytes memory data, uint256 a, uint256 b) internal view returns (bytes memory p) {
        bytes32 h = _hash(to, data);
        bytes[] memory sigs = new bytes[](2);
        sigs[0] = _sig(a, h);
        sigs[1] = _sig(b, h);
        (p,) = FademanSafe.sortSignatures(h, sigs);
    }

    function _exec(address to, bytes memory data, uint256 a, uint256 b) internal returns (bool) {
        bytes memory p = _packed(to, data, a, b);
        vm.prank(executor);
        return safe.execTransaction(to, 0, data, 0, 0, 0, 0, address(0), payable(address(0)), p);
    }

    function checkExt(address s, uint256 min, bool strict) external view {
        FademanSafe.check(s, min, strict);
    }

    function test_Fork_SafeIsCanonicalAndPassesStrictCheck() public {
        _skipIfNoFork();
        assertEq(block.chainid, 99901); // canonical Safe v1.4.1 exists on 99901 only (not on 99801, 2026-12-03)
        assertEq(FademanSafe.SAFE_L2_SINGLETON.codehash, FademanSafe.SAFE_L2_SINGLETON_CODEHASH);
        assertEq(FademanSafe.SAFE_PROXY_FACTORY.codehash, FademanSafe.SAFE_PROXY_FACTORY_CODEHASH);
        assertEq(FademanSafe.SAFE_FALLBACK_HANDLER.codehash, FademanSafe.SAFE_FALLBACK_HANDLER_CODEHASH);
        assertEq(address(safe).codehash, FademanSafe.SAFE_PROXY_RUNTIME_CODEHASH);
        (address[] memory owners, uint256 th) = FademanSafe.check(address(safe), 2, true);
        assertEq(owners.length, 3);
        assertEq(th, 2);
    }

    function test_Fork_ReservationThenActivation_ThenSafeAdministers() public {
        _skipIfNoFork();
        address p = f.predictedDistributor();
        assertEq(p, vm.computeCreateAddress(address(f), 1));
        assertEq(p.code.length, 0);

        assertTrue(_exec(address(f), _data(18), k1, k3), "activation");
        assertTrue(f.used());
        assertEq(vm.getNonce(address(f)), 2);
        FadeDistributor d = FadeDistributor(p);
        assertEq(address(d.token()), address(token));
        assertEq(d.owner(), address(safe));
        assertEq(d.operator(), operator);

        // pool in, one real payout, then the Safe rotates the operator and withdraws the rest
        token.mint(p, 10_000_000e18);
        uint32 yesterday = d.currentDay() - 1;
        address winner = makeAddr("winner");
        vm.prank(operator);
        d.payout(yesterday, winner, 1_250_000e18);
        assertEq(token.balanceOf(winner), 1_250_000e18);

        address op2 = makeAddr("fork-operator-2");
        assertTrue(_exec(p, abi.encodeCall(FadeDistributor.setOperator, (op2)), k2, k3));
        assertEq(d.operator(), op2);

        uint256 rest = token.balanceOf(p);
        assertTrue(_exec(p, abi.encodeCall(FadeDistributor.withdraw, (IERC20(address(token)), address(safe), rest)), k1, k2));
        assertEq(token.balanceOf(address(safe)), rest);
    }

    function test_Fork_OneSignatureIsNotEnough() public {
        _skipIfNoFork();
        bytes memory data = _data(18);
        bytes memory one = _sig(k1, _hash(address(f), data));
        vm.prank(executor);
        vm.expectRevert(bytes("GS020"));
        safe.execTransaction(address(f), 0, data, 0, 0, 0, 0, address(0), payable(address(0)), one);
        assertFalse(f.used());
    }

    function test_Fork_NonOwnerSignatureRejected() public {
        _skipIfNoFork();
        (, uint256 outsider) = makeAddrAndKey("fademan-fork-outsider");
        bytes memory data = _data(18);
        bytes memory p = _packed(address(f), data, k1, outsider);
        vm.prank(executor);
        vm.expectRevert(bytes("GS026"));
        safe.execTransaction(address(f), 0, data, 0, 0, 0, 0, address(0), payable(address(0)), p);
        assertFalse(f.used());
    }

    function test_Fork_NobodyButTheSafeCanDeploy() public {
        _skipIfNoFork();
        address[4] memory callers = [o1, o2, deployer, executor];
        for (uint256 i; i < 4; ++i) {
            vm.prank(callers[i]);
            vm.expectRevert(FademanDeployer.NotAdmin.selector);
            f.deploy(
                IERC20(address(token)),
                18,
                FademanDeployer.Roles(operator, address(safe)),
                FademanDeployer.Caps(5_000_000e18, 1_250_000e18)
            );
        }
        assertEq(vm.getNonce(address(f)), 1);
    }

    function test_Fork_FailedSafeTxKeepsReservation_ThenRetry() public {
        _skipIfNoFork();
        bytes memory bad = _data(6); // wrong decimals: inner revert -> GS013, Safe nonce untouched
        bytes memory p = _packed(address(f), bad, k1, k2);
        uint256 nonceBefore = safe.nonce();
        vm.prank(executor);
        vm.expectRevert(bytes("GS013"));
        safe.execTransaction(address(f), 0, bad, 0, 0, 0, 0, address(0), payable(address(0)), p);
        assertEq(safe.nonce(), nonceBefore);
        assertFalse(f.used());
        assertEq(vm.getNonce(address(f)), 1);

        address predicted = f.predictedDistributor();
        assertTrue(_exec(address(f), _data(18), k2, k3));
        assertGt(predicted.code.length, 0);
    }

    function test_Fork_SecondActivationRejected() public {
        _skipIfNoFork();
        assertTrue(_exec(address(f), _data(18), k1, k2));
        bytes memory again = _data(18);
        bytes memory p = _packed(address(f), again, k1, k2);
        vm.prank(executor);
        vm.expectRevert(bytes("GS013"));
        safe.execTransaction(address(f), 0, again, 0, 0, 0, 0, address(0), payable(address(0)), p);
        assertEq(vm.getNonce(address(f)), 2);
    }

    function test_Fork_ScriptCheck_RejectsModuleAndGuard() public {
        _skipIfNoFork();
        this.checkExt(address(safe), 2, true);
        vm.store(address(safe), bytes32(FademanSafe.GUARD_SLOT), bytes32(uint256(uint160(makeAddr("guard")))));
        vm.expectRevert(bytes("safe: a transaction guard is set"));
        this.checkExt(address(safe), 2, true);
        vm.store(address(safe), bytes32(FademanSafe.GUARD_SLOT), bytes32(0));

        bytes memory data = abi.encodeCall(ISafe.enableModule, (makeAddr("module")));
        assertTrue(_exec(address(safe), data, k1, k2));
        vm.expectRevert(bytes("safe: a module is enabled (it bypasses the threshold)"));
        this.checkExt(address(safe), 2, true);
    }

    function test_Fork_ScriptCheck_RejectsOwnerWithCode() public {
        _skipIfNoFork();
        // An owner carrying an EIP-7702 designator (code 0xef0100 || impl) is refused in strict
        // (mainnet) mode; the real delegation path is exercised by the Cognita/Assize 7702 suites.
        vm.etch(o2, abi.encodePacked(hex"ef0100", address(token)));
        vm.expectRevert(bytes("safe: an owner has code (contract or EIP-7702 delegation)"));
        this.checkExt(address(safe), 2, true);
        this.checkExt(address(safe), 2, false);
    }

    function test_Fork_FactoryRejectsDelegatedEoaAdmin() public {
        _skipIfNoFork();
        // On 4663 the public Anvil account #0 carries a real 7702 delegation; on 99901 it had no
        // code (2026-12-03), so the delegated-admin case is checked with a 7702 designator instead.
        address anvil0 = 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266;
        if (anvil0.code.length == 23) {
            vm.expectRevert(FademanDeployer.AdminNotContract.selector);
            new FademanDeployer(anvil0, new address[](0));
        } else {
            address delegated = makeAddr("fork-7702-eoa");
            vm.etch(delegated, abi.encodePacked(hex"ef0100", address(token)));
            vm.expectRevert(FademanDeployer.AdminNotContract.selector);
            new FademanDeployer(delegated, new address[](0));
        }
    }
}
