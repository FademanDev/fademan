// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { Test } from "forge-std/Test.sol";
import { IERC20 } from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import { FademanDeployer } from "../src/FademanDeployer.sol";
import { FadeDistributor } from "../src/FadeDistributor.sol";
import { MockFade18 } from "./mocks/MockFade18.sol";
import { NotAToken, ContractAdmin, OnlySupply } from "./mocks/Odd.sol";

contract FademanDeployerTest is Test {
    uint256 internal constant DAILY = 5_000_000e18;
    uint256 internal constant PER = 1_250_000e18;

    ContractAdmin internal admin;
    FademanDeployer internal f;
    MockFade18 internal token;
    address internal operator = makeAddr("operator");
    address internal deployer = makeAddr("deployer");
    address internal stagingToken = makeAddr("staging-token");

    event FademanDeployed(
        address indexed distributor,
        address indexed token,
        uint8 decimals,
        address operator,
        address owner,
        uint256 dailyCap,
        uint256 perRecipientCap
    );

    function setUp() public {
        admin = new ContractAdmin();
        address[] memory denied = new address[](1);
        denied[0] = stagingToken;
        vm.prank(deployer);
        f = new FademanDeployer(address(admin), denied);
        token = new MockFade18();
    }

    function _roles() internal view returns (FademanDeployer.Roles memory) {
        return FademanDeployer.Roles({ operator: operator, owner: address(admin) });
    }

    function _caps() internal pure returns (FademanDeployer.Caps memory) {
        return FademanDeployer.Caps({ daily: DAILY, perRecipient: PER });
    }

    function _deploy(address t, uint8 dec, FademanDeployer.Roles memory r, FademanDeployer.Caps memory c)
        internal
        returns (bytes memory)
    {
        return admin.call(address(f), abi.encodeCall(FademanDeployer.deploy, (IERC20(t), dec, r, c)));
    }

    function _expectDeployRevert(bytes4 sel, address t, uint8 dec, FademanDeployer.Roles memory r, FademanDeployer.Caps memory c)
        internal
    {
        vm.expectRevert(sel);
        _deploy(t, dec, r, c);
        assertFalse(f.used());
        assertEq(vm.getNonce(address(f)), 1, "a failed attempt must not consume the nonce");
    }

    // ------------------------------------------------------------------ reservation

    function test_Prediction_IsCreateNonce1() public view {
        assertEq(f.predictedDistributor(), vm.computeCreateAddress(address(f), 1));
        assertEq(vm.getNonce(address(f)), 1);
        assertEq(f.predictedDistributor().code.length, 0);
        assertEq(f.admin(), address(admin));
        assertFalse(f.used());
        assertTrue(f.deniedToken(stagingToken));
    }

    function test_FactoryAddress_IsCreateOfDeployer() public {
        address d2 = makeAddr("fresh-deployer");
        address expected = vm.computeCreateAddress(d2, vm.getNonce(d2));
        vm.prank(d2);
        FademanDeployer g = new FademanDeployer(address(admin), new address[](0));
        assertEq(address(g), expected);
    }

    function test_Constructor_RejectsBadAdmin() public {
        vm.expectRevert(FademanDeployer.ZeroAddress.selector);
        new FademanDeployer(address(0), new address[](0));
        vm.expectRevert(FademanDeployer.AdminNotContract.selector);
        new FademanDeployer(makeAddr("eoa"), new address[](0));

        // EOA with an EIP-7702 delegation designator (0xef0100 || impl): still an EOA, refused.
        address delegated = makeAddr("delegated-eoa");
        vm.etch(delegated, abi.encodePacked(hex"ef0100", address(token)));
        assertEq(delegated.code.length, 23);
        vm.expectRevert(FademanDeployer.AdminNotContract.selector);
        new FademanDeployer(delegated, new address[](0));
    }

    // ------------------------------------------------------------------ activation

    function test_Deploy_LandsOnReservedAddress() public {
        address predicted = f.predictedDistributor();
        vm.expectEmit(address(f));
        emit FademanDeployed(predicted, address(token), 18, operator, address(admin), DAILY, PER);
        bytes memory ret = _deploy(address(token), 18, _roles(), _caps());

        address got = abi.decode(ret, (address));
        assertEq(got, predicted);
        assertTrue(f.used());
        assertEq(vm.getNonce(address(f)), 2);

        FadeDistributor d = FadeDistributor(predicted);
        assertEq(address(d.token()), address(token));
        assertEq(d.owner(), address(admin));
        assertEq(d.operator(), operator);
        assertEq(d.dailyCap(), DAILY);
        assertEq(d.perRecipientCap(), PER);
        assertFalse(d.paused());
    }

    function test_Deploy_OnlyOnce() public {
        _deploy(address(token), 18, _roles(), _caps());
        vm.expectRevert(FademanDeployer.AlreadyUsed.selector);
        _deploy(address(token), 18, _roles(), _caps());
        assertEq(vm.getNonce(address(f)), 2);
    }

    function testFuzz_Deploy_NonAdminRejected(address caller) public {
        vm.assume(caller != address(admin));
        // `vm.prank(f)` makes Foundry bump the factory's own nonce (the pranked sender's nonce), a
        // test artefact: on chain the factory has no code path that sends a call. `deploy()` still
        // reverts NotAdmin for it (seen in the CI-profile counterexample, 2026-11-15).
        vm.assume(caller != address(f));
        vm.prank(caller);
        vm.expectRevert(FademanDeployer.NotAdmin.selector);
        f.deploy(IERC20(address(token)), 18, _roles(), _caps());
        assertEq(vm.getNonce(address(f)), 1);
    }

    function test_FailedAttempt_KeepsReservation_ThenRetrySucceeds() public {
        address predicted = f.predictedDistributor();
        _expectDeployRevert(FademanDeployer.DecimalsMismatch.selector, address(token), 6, _roles(), _caps());
        _deploy(address(token), 18, _roles(), _caps());
        assertGt(predicted.code.length, 0);
    }

    function test_Token_Rejections() public {
        FademanDeployer.Roles memory r = _roles();
        FademanDeployer.Caps memory c = _caps();
        _expectDeployRevert(FademanDeployer.ZeroAddress.selector, address(0), 18, r, c);

        // the Phase 4B testnet token is refused even if code shows up at that address on mainnet
        vm.etch(f.FADE_TEST_TOKEN(), address(token).code);
        _expectDeployRevert(FademanDeployer.TokenNotAllowed.selector, f.FADE_TEST_TOKEN(), 18, r, c);

        vm.etch(stagingToken, address(token).code);
        _expectDeployRevert(FademanDeployer.TokenNotAllowed.selector, stagingToken, 18, r, c);
        _expectDeployRevert(FademanDeployer.TokenNotAllowed.selector, address(f), 18, r, c);
        _expectDeployRevert(FademanDeployer.TokenNotAllowed.selector, address(admin), 18, r, c);
        _expectDeployRevert(FademanDeployer.TokenNotAllowed.selector, f.predictedDistributor(), 18, r, c);
        _expectDeployRevert(FademanDeployer.TokenHasNoCode.selector, makeAddr("no-code"), 18, r, c);
        _expectDeployRevert(FademanDeployer.InvalidToken.selector, address(new NotAToken()), 18, r, c);
        _expectDeployRevert(FademanDeployer.InvalidToken.selector, address(new OnlySupply()), 18, r, c);
        _expectDeployRevert(FademanDeployer.DecimalsMismatch.selector, address(token), 9, r, c);
    }

    function test_Role_Rejections() public {
        FademanDeployer.Caps memory c = _caps();
        address t = address(token);
        _expectDeployRevert(
            FademanDeployer.ZeroAddress.selector, t, 18, FademanDeployer.Roles(address(0), address(admin)), c
        );
        _expectDeployRevert(
            FademanDeployer.OwnerNotAdmin.selector, t, 18, FademanDeployer.Roles(operator, makeAddr("x")), c
        );
        _expectDeployRevert(
            FademanDeployer.RoleConflict.selector, t, 18, FademanDeployer.Roles(address(admin), address(admin)), c
        );
        _expectDeployRevert(FademanDeployer.InvalidRole.selector, t, 18, FademanDeployer.Roles(t, address(admin)), c);
        _expectDeployRevert(
            FademanDeployer.InvalidRole.selector, t, 18, FademanDeployer.Roles(address(f), address(admin)), c
        );
        _expectDeployRevert(
            FademanDeployer.InvalidRole.selector,
            t,
            18,
            FademanDeployer.Roles(f.predictedDistributor(), address(admin)),
            c
        );
    }

    function test_Caps_Rejections() public {
        FademanDeployer.Roles memory r = _roles();
        address t = address(token);
        _expectDeployRevert(FademanDeployer.InvalidCaps.selector, t, 18, r, FademanDeployer.Caps(DAILY, 0));
        _expectDeployRevert(FademanDeployer.InvalidCaps.selector, t, 18, r, FademanDeployer.Caps(PER, DAILY));
    }

    function test_NoEthAccepted() public {
        (bool ok,) = address(f).call{ value: 0 }("");
        assertFalse(ok);
    }
}
