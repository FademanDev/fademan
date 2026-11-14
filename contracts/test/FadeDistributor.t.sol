// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { Test } from "forge-std/Test.sol";
import { IERC20 } from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import { FadeDistributor } from "../src/FadeDistributor.sol";
import { MockFade18 } from "./mocks/MockFade18.sol";
import { FeeOnTransferToken } from "./mocks/FeeOnTransferToken.sol";

contract FadeDistributorTest is Test {
    uint256 internal constant UNIT = 1e18;
    uint256 internal constant DAILY = 5_000_000 * UNIT;
    uint256 internal constant PER = 1_250_000 * UNIT;
    uint32 internal constant TODAY = 20_000; // 2024-10-04, any value works

    MockFade18 internal token;
    FadeDistributor internal d;
    address internal owner = makeAddr("safe");
    address internal operator = makeAddr("operator");
    address internal alice = makeAddr("alice");
    address internal bob = makeAddr("bob");

    event Paid(uint32 indexed day, address indexed to, uint256 amount, address indexed operator);

    function setUp() public {
        vm.warp(uint256(TODAY) * 1 days + 5 minutes); // 00:05 UTC, like the distribute cron
        token = new MockFade18();
        d = new FadeDistributor(IERC20(address(token)), owner, operator, DAILY, PER);
        token.mint(address(d), 100_000_000 * UNIT);
    }

    // ------------------------------------------------------------------ constructor

    function test_Constructor_State() public view {
        assertEq(address(d.token()), address(token));
        assertEq(d.owner(), owner);
        assertEq(d.operator(), operator);
        assertEq(d.dailyCap(), DAILY);
        assertEq(d.perRecipientCap(), PER);
        assertFalse(d.paused());
        assertEq(d.currentDay(), TODAY);
        assertEq(d.remainingToday(), DAILY);
    }

    function test_Constructor_Rejects() public {
        IERC20 t = IERC20(address(token));
        vm.expectRevert(FadeDistributor.ZeroAddress.selector);
        new FadeDistributor(IERC20(address(0)), owner, operator, DAILY, PER);
        vm.expectRevert(FadeDistributor.ZeroAddress.selector);
        new FadeDistributor(t, address(0), operator, DAILY, PER);
        vm.expectRevert(FadeDistributor.ZeroAddress.selector);
        new FadeDistributor(t, owner, address(0), DAILY, PER);
        vm.expectRevert(FadeDistributor.InvalidOperator.selector);
        new FadeDistributor(t, owner, owner, DAILY, PER);
        vm.expectRevert(FadeDistributor.InvalidOperator.selector);
        new FadeDistributor(t, owner, address(token), DAILY, PER);
        vm.expectRevert(FadeDistributor.InvalidCaps.selector);
        new FadeDistributor(t, owner, operator, DAILY, 0);
        vm.expectRevert(FadeDistributor.InvalidCaps.selector);
        new FadeDistributor(t, owner, operator, PER, DAILY);
    }

    // ------------------------------------------------------------------ payout

    function test_Payout_HappyPath() public {
        vm.expectEmit(address(d));
        emit Paid(TODAY - 1, alice, PER, operator);
        vm.prank(operator);
        d.payout(TODAY - 1, alice, PER);

        assertEq(token.balanceOf(alice), PER);
        assertTrue(d.paid(TODAY - 1, alice));
        assertEq(d.spentOn(TODAY), PER);
        assertEq(d.remainingToday(), DAILY - PER);
    }

    function test_Payout_OnlyOperator() public {
        address[3] memory callers = [owner, alice, address(this)];
        for (uint256 i; i < callers.length; ++i) {
            vm.prank(callers[i]);
            vm.expectRevert(FadeDistributor.NotOperator.selector);
            d.payout(TODAY - 1, bob, 1);
        }
    }

    function testFuzz_Payout_NonOperatorRejected(address caller) public {
        vm.assume(caller != operator);
        vm.prank(caller);
        vm.expectRevert(FadeDistributor.NotOperator.selector);
        d.payout(TODAY - 1, bob, 1);
    }

    function test_Payout_SamePairOnlyOnce() public {
        vm.startPrank(operator);
        d.payout(TODAY - 1, alice, 10);
        vm.expectRevert(FadeDistributor.AlreadyPaid.selector);
        d.payout(TODAY - 1, alice, 10);
        // a different day or a different recipient is a different payout
        d.payout(TODAY - 2, alice, 10);
        d.payout(TODAY - 1, bob, 10);
        vm.stopPrank();
        assertEq(token.balanceOf(alice), 20);
    }

    function test_Payout_SamePairOnlyOnce_AcrossExecutionDays() public {
        vm.prank(operator);
        d.payout(TODAY - 1, alice, 10);
        vm.warp(block.timestamp + 1 days);
        vm.prank(operator);
        vm.expectRevert(FadeDistributor.AlreadyPaid.selector);
        d.payout(TODAY - 1, alice, 10);
    }

    function test_Payout_DayWindow() public {
        vm.startPrank(operator);
        vm.expectRevert(FadeDistributor.InvalidDay.selector);
        d.payout(TODAY, alice, 1); // today is not finished
        vm.expectRevert(FadeDistributor.InvalidDay.selector);
        d.payout(TODAY + 1, alice, 1);
        vm.expectRevert(FadeDistributor.InvalidDay.selector);
        d.payout(TODAY - 8, alice, 1); // older than MAX_DAY_LAG
        d.payout(TODAY - 7, alice, 1); // oldest allowed
        vm.stopPrank();
    }

    function test_Payout_InvalidRecipients() public {
        address[5] memory bad = [address(0), address(d), address(token), owner, operator];
        vm.startPrank(operator);
        for (uint256 i; i < bad.length; ++i) {
            vm.expectRevert(FadeDistributor.InvalidRecipient.selector);
            d.payout(TODAY - 1, bad[i], 1);
        }
        vm.stopPrank();
    }

    function test_Payout_AmountLimits() public {
        vm.startPrank(operator);
        vm.expectRevert(FadeDistributor.ZeroAmount.selector);
        d.payout(TODAY - 1, alice, 0);
        vm.expectRevert(FadeDistributor.AboveRecipientCap.selector);
        d.payout(TODAY - 1, alice, PER + 1);
        vm.stopPrank();
    }

    function test_Payout_DailyCapCountsExecutionDay() public {
        // 4 x PER = DAILY. Spread over different `day` arguments: still one budget.
        vm.startPrank(operator);
        d.payout(TODAY - 1, makeAddr("r1"), PER);
        d.payout(TODAY - 2, makeAddr("r2"), PER);
        d.payout(TODAY - 3, makeAddr("r3"), PER);
        d.payout(TODAY - 4, makeAddr("r4"), PER);
        assertEq(d.remainingToday(), 0);
        vm.expectRevert(FadeDistributor.AboveDailyCap.selector);
        d.payout(TODAY - 5, makeAddr("r5"), 1);
        vm.stopPrank();

        // next UTC day: a fresh budget
        vm.warp(block.timestamp + 1 days);
        vm.prank(operator);
        d.payout(TODAY - 5, makeAddr("r5"), 1);
        assertEq(d.spentOn(TODAY + 1), 1);
    }

    function testFuzz_Payout_NeverExceedsDailyCap(uint256[10] memory amounts) public {
        uint256 total;
        for (uint256 i; i < amounts.length; ++i) {
            uint256 a = bound(amounts[i], 1, PER);
            address to = address(uint160(0x1000 + i));
            vm.prank(operator);
            if (total + a > DAILY) {
                vm.expectRevert(FadeDistributor.AboveDailyCap.selector);
                d.payout(TODAY - 1, to, a);
            } else {
                d.payout(TODAY - 1, to, a);
                total += a;
            }
        }
        assertEq(d.spentOn(TODAY), total);
        assertLe(total, DAILY);
    }

    function test_Payout_InsufficientPoolReverts_NoStateChange() public {
        uint256 drain = token.balanceOf(address(d)) - 5; // read BEFORE prank (prank hits the next call)
        vm.prank(owner);
        d.withdraw(IERC20(address(token)), owner, drain);
        vm.prank(operator);
        vm.expectRevert(); // ERC20InsufficientBalance
        d.payout(TODAY - 1, alice, 6);
        assertFalse(d.paid(TODAY - 1, alice));
        assertEq(d.spentOn(TODAY), 0);
    }

    function test_Payout_RejectsFeeOnTransferToken() public {
        FeeOnTransferToken fee = new FeeOnTransferToken();
        FadeDistributor fd = new FadeDistributor(IERC20(address(fee)), owner, operator, DAILY, PER);
        fee.mint(address(fd), 1000 * UNIT);
        vm.prank(operator);
        vm.expectRevert(FadeDistributor.TransferMismatch.selector);
        fd.payout(TODAY - 1, alice, 100 * UNIT);
        assertFalse(fd.paid(TODAY - 1, alice));
    }

    // ------------------------------------------------------------------ pause

    function test_Pause_ByOperatorOrOwner_UnpauseOwnerOnly() public {
        vm.prank(operator);
        d.pause();
        assertTrue(d.paused());

        vm.prank(operator);
        vm.expectRevert(FadeDistributor.IsPaused.selector);
        d.payout(TODAY - 1, alice, 1);

        vm.prank(operator);
        vm.expectRevert(FadeDistributor.NotOwner.selector);
        d.unpause();

        vm.prank(owner);
        d.unpause();
        assertFalse(d.paused());

        vm.prank(owner);
        d.pause();
        assertTrue(d.paused());

        vm.prank(alice);
        vm.expectRevert(FadeDistributor.NotOwnerOrOperator.selector);
        d.pause();
    }

    // ------------------------------------------------------------------ owner admin

    function test_SetOperator() public {
        address next = makeAddr("operator-2");
        vm.prank(operator);
        vm.expectRevert(FadeDistributor.NotOwner.selector);
        d.setOperator(next);

        vm.prank(owner);
        d.setOperator(next);
        assertEq(d.operator(), next);

        vm.prank(operator); // old key is out
        vm.expectRevert(FadeDistributor.NotOperator.selector);
        d.payout(TODAY - 1, alice, 1);
        vm.prank(operator);
        vm.expectRevert(FadeDistributor.NotOwnerOrOperator.selector);
        d.pause();

        vm.prank(next);
        d.payout(TODAY - 1, alice, 1);

        vm.startPrank(owner);
        vm.expectRevert(FadeDistributor.ZeroAddress.selector);
        d.setOperator(address(0));
        vm.expectRevert(FadeDistributor.InvalidOperator.selector);
        d.setOperator(owner);
        vm.expectRevert(FadeDistributor.InvalidOperator.selector);
        d.setOperator(address(d));
        vm.stopPrank();
    }

    function test_SetCaps() public {
        vm.prank(operator);
        vm.expectRevert(FadeDistributor.NotOwner.selector);
        d.setCaps(1, 1);

        vm.startPrank(owner);
        vm.expectRevert(FadeDistributor.InvalidCaps.selector);
        d.setCaps(10, 11);
        vm.expectRevert(FadeDistributor.InvalidCaps.selector);
        d.setCaps(10, 0);
        d.setCaps(100, 40);
        vm.stopPrank();
        assertEq(d.dailyCap(), 100);
        assertEq(d.perRecipientCap(), 40);

        vm.prank(operator);
        vm.expectRevert(FadeDistributor.AboveRecipientCap.selector);
        d.payout(TODAY - 1, alice, 41);
    }

    function test_Withdraw() public {
        uint256 bal = token.balanceOf(address(d));
        vm.prank(operator);
        vm.expectRevert(FadeDistributor.NotOwner.selector);
        d.withdraw(IERC20(address(token)), operator, 1);

        vm.prank(owner);
        d.pause();
        vm.startPrank(owner); // works while paused
        d.withdraw(IERC20(address(token)), owner, bal);
        vm.expectRevert(FadeDistributor.InvalidRecipient.selector);
        d.withdraw(IERC20(address(token)), address(0), 1);
        vm.expectRevert(FadeDistributor.ZeroAmount.selector);
        d.withdraw(IERC20(address(token)), owner, 0);
        vm.stopPrank();
        assertEq(token.balanceOf(owner), bal);
        assertEq(token.balanceOf(address(d)), 0);

        // a token sent by mistake can be rescued too
        MockFade18 other = new MockFade18();
        other.mint(address(d), 7);
        vm.prank(owner);
        d.withdraw(IERC20(address(other)), alice, 7);
        assertEq(other.balanceOf(alice), 7);
    }

    function test_NoEthAccepted() public {
        vm.deal(alice, 1 ether);
        vm.prank(alice);
        (bool ok,) = address(d).call{ value: 1 }("");
        assertFalse(ok);
    }
}
