// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {SheliumSealBook, SheliumPoolKey} from "../src/SheliumSealBook.sol";
import {SheliumTrancheMath} from "../src/SheliumTrancheMath.sol";
import {SheliumSheet} from "./SheliumSheet.sol";
import {
    SheliumTestToken,
    SheliumTestWrapped,
    SheliumMockPoolManager,
    SheliumFeeToken,
    SheliumFalseToken,
    SheliumNoReturnToken,
    SheliumReentrantToken
} from "./SheliumMocks.sol";

contract SheliumSealBookTest is Test {
    SheliumSealBook book;
    SheliumTestWrapped whype;
    SheliumTestToken usdc;
    SheliumMockPoolManager pm;

    address trader = makeAddr("trader");
    address matcher = makeAddr("matcher");
    address stranger = makeAddr("stranger");

    uint256 constant PRICE = 69e6; // 69 USDC per 1 WHYPE
    bytes32 constant SEED = keccak256("shelium-test");
    uint256 constant R_NO_ORDER = 1 << 0;
    uint256 constant R_NOT_OPEN = 1 << 1;
    uint256 constant R_EXPIRED = 1 << 2;
    uint256 constant R_NOT_ALLOWED = 1 << 3;
    uint256 constant R_INDEX = 1 << 4;
    uint256 constant R_FILLED = 1 << 5;
    uint256 constant R_PADDING = 1 << 6;
    uint256 constant R_PROOF = 1 << 7;
    uint256 constant R_PRICE = 1 << 8;
    uint256 constant R_ESCROW = 1 << 9;
    uint256 constant R_NO_MATCHER = 1 << 10;
    uint256 constant R_POOL_OFF = 1 << 11;
    uint256 constant R_POOL_KEY = 1 << 12;

    function setUp() public {
        vm.warp(1_800_000_000);
        whype = new SheliumTestWrapped();
        usdc = new SheliumTestToken("USD Coin", "USDC", 6);
        pm = new SheliumMockPoolManager(PRICE);
        pm.setQuote(address(usdc));
        book = new SheliumSealBook(address(whype), address(usdc), address(pm), true);

        usdc.mint(trader, 1_000_000e6);
        usdc.mint(address(pm), 1_000_000e6);
        usdc.mint(matcher, 1_000_000e6);
        vm.deal(address(pm), 10_000 ether);
        vm.deal(matcher, 10_000 ether);
        vm.prank(matcher);
        whype.deposit{value: 5_000 ether}();
        vm.deal(trader, 1_000 ether);
        vm.prank(trader);
        whype.deposit{value: 500 ether}();

        vm.startPrank(trader);
        usdc.approve(address(book), type(uint256).max);
        whype.approve(address(book), type(uint256).max);
        vm.stopPrank();
        vm.startPrank(matcher);
        usdc.approve(address(book), type(uint256).max);
        whype.approve(address(book), type(uint256).max);
        vm.stopPrank();
    }

    // ------------------------------------------------------------ helpers

    function nativeKey() internal view returns (SheliumPoolKey memory) {
        return SheliumPoolKey(address(0), address(usdc), 3000, 60, address(0));
    }

    /// 100 units target as 10 + 20 + 30 + 40 with a 70 USDC/unit limit, padded to 8 slots.
    function buySheet() internal pure returns (SheliumSealBook.Tranche[] memory) {
        uint256[2][] memory real = new uint256[2][](4);
        real[0] = [uint256(10e18), 700e6];
        real[1] = [uint256(20e18), 1400e6];
        real[2] = [uint256(30e18), 2100e6];
        real[3] = [uint256(40e18), 2800e6];
        return SheliumSheet.make(8, real, SEED);
    }

    function sellSheet() internal pure returns (SheliumSealBook.Tranche[] memory) {
        uint256[2][] memory real = new uint256[2][](2);
        real[0] = [uint256(5e18), 340e6]; // at least 68 USDC/unit
        real[1] = [uint256(5e18), 340e6];
        return SheliumSheet.make(4, real, SEED);
    }

    function openBuy(address m, uint256 escrow) internal returns (uint256 id, SheliumSealBook.Tranche[] memory s) {
        s = buySheet();
        vm.prank(trader);
        id = book.open(0, SheliumSheet.root(s), escrow, uint64(block.timestamp + 1 days), m);
    }

    function openSell(address m) internal returns (uint256 id, SheliumSealBook.Tranche[] memory s) {
        s = sellSheet();
        vm.prank(trader);
        id = book.open(1, SheliumSheet.root(s), 10e18, uint64(block.timestamp + 1 days), m);
    }

    function poolFill(address who, uint256 id, SheliumSealBook.Tranche[] memory s, uint256 i) internal {
        bytes32[] memory p = SheliumSheet.proof(s, i);
        vm.prank(who);
        book.fillFromPool(id, s[i], p, nativeKey());
    }

    function assertSolvent() internal view {
        (uint256 qh, uint256 qo, uint256 bh, uint256 bo) = book.heldVsOwed();
        assertEq(qh, qo, "quote held == owed");
        assertEq(bh, bo, "base held == owed");
        assertEq(address(book).balance, 0, "no native at rest");
    }

    // ------------------------------------------------------------ open

    function test_openPullsEscrowAndPublishesOnlyRoot() public {
        uint256 before = usdc.balanceOf(trader);
        (uint256 id, SheliumSealBook.Tranche[] memory s) = openBuy(matcher, 8000e6);
        assertEq(id, 1);
        assertEq(usdc.balanceOf(trader), before - 8000e6);
        SheliumSealBook.Order memory o = book.orderOf(id);
        assertEq(o.trader, trader);
        assertEq(o.matcher, matcher);
        assertEq(o.root, SheliumSheet.root(s));
        assertEq(o.escrow, 8000e6);
        assertEq(o.status, 1);
        assertEq(book.owedQuote(), 8000e6);
        assertSolvent();
    }

    function test_openRefusesBadInput() public {
        vm.startPrank(trader);
        vm.expectRevert(SheliumSealBook.BadSide.selector);
        book.open(2, bytes32(uint256(1)), 1, uint64(block.timestamp + 1), address(0));
        vm.expectRevert(SheliumSealBook.BadRoot.selector);
        book.open(0, bytes32(0), 1, uint64(block.timestamp + 1), address(0));
        vm.expectRevert(SheliumSealBook.BadEscrow.selector);
        book.open(0, bytes32(uint256(1)), 0, uint64(block.timestamp + 1), address(0));
        vm.expectRevert(SheliumSealBook.BadExpiry.selector);
        book.open(0, bytes32(uint256(1)), 1, uint64(block.timestamp), address(0));
        vm.expectRevert(SheliumSealBook.BadExpiry.selector);
        book.open(0, bytes32(uint256(1)), 1, uint64(block.timestamp + 91 days), address(0));
        vm.stopPrank();
    }

    // ------------------------------------------------------------ pool route

    function test_poolBuyFillsExactBaseUnderLimit() public {
        (uint256 id, SheliumSealBook.Tranche[] memory s) = openBuy(address(0), 8000e6);
        uint256 w0 = whype.balanceOf(trader);
        poolFill(trader, id, s, 2); // 30 units, limit 2100 USDC; pool asks 30 * 69 = 2070
        assertEq(whype.balanceOf(trader) - w0, 30e18);
        SheliumSealBook.Order memory o = book.orderOf(id);
        assertEq(o.escrow, 8000e6 - 2070e6);
        assertEq(o.baseFilled, 30e18);
        assertEq(o.quoteFilled, 2070e6);
        assertEq(o.fills, 1);
        assertTrue(book.isFilled(id, 2));
        assertFalse(book.isFilled(id, 1));
        assertSolvent();
    }

    function test_poolBuyEmitsCheckableFill() public {
        (uint256 id, SheliumSealBook.Tranche[] memory s) = openBuy(address(0), 8000e6);
        bytes32 lf = SheliumTrancheMath.leaf(0, 10e18, 700e6, s[0].salt);
        vm.expectEmit(true, true, true, true);
        emit SheliumSealBook.Filled(id, 0, trader, 1, 10e18, 690e6, 700e6, s[0].salt, lf, 8000e6 - 690e6);
        poolFill(trader, id, s, 0);
    }

    function test_poolBuyAboveLimitRefused() public {
        (uint256 id, SheliumSealBook.Tranche[] memory s) = openBuy(address(0), 8000e6);
        pm.setSkew(31e6); // 2070 + 31 = 2101 > 2100
        bytes32[] memory p = SheliumSheet.proof(s, 2);
        vm.prank(trader);
        vm.expectRevert(abi.encodeWithSelector(SheliumSealBook.Refused.selector, R_PRICE));
        book.fillFromPool(id, s[2], p, nativeKey());
        pm.setSkew(30e6); // exactly the limit passes
        poolFill(trader, id, s, 2);
        assertEq(book.orderOf(id).quoteFilled, 2100e6);
    }

    function test_poolBuyCappedByEscrow() public {
        // Escrow smaller than the tranche limit: the escrow is the cap.
        (uint256 id, SheliumSealBook.Tranche[] memory s) = openBuy(address(0), 1000e6);
        bytes32[] memory p = SheliumSheet.proof(s, 1); // 20 units cost 1380 > 1000 escrow
        vm.prank(trader);
        vm.expectRevert(abi.encodeWithSelector(SheliumSealBook.Refused.selector, R_PRICE));
        book.fillFromPool(id, s[1], p, nativeKey());
    }

    function test_sameSlotTwiceRefused() public {
        (uint256 id, SheliumSealBook.Tranche[] memory s) = openBuy(address(0), 8000e6);
        poolFill(trader, id, s, 0);
        bytes32[] memory p = SheliumSheet.proof(s, 0);
        vm.prank(trader);
        vm.expectRevert(abi.encodeWithSelector(SheliumSealBook.Refused.selector, R_FILLED));
        book.fillFromPool(id, s[0], p, nativeKey());
    }

    function test_paddingSlotNeverFills() public {
        (uint256 id, SheliumSealBook.Tranche[] memory s) = openBuy(address(0), 8000e6);
        bytes32[] memory p = SheliumSheet.proof(s, 6);
        vm.prank(trader);
        vm.expectRevert(abi.encodeWithSelector(SheliumSealBook.Refused.selector, R_PADDING));
        book.fillFromPool(id, s[6], p, nativeKey());
    }

    function test_tamperedSlotRefused() public {
        (uint256 id, SheliumSealBook.Tranche[] memory s) = openBuy(matcher, 8000e6);
        bytes32[] memory p = SheliumSheet.proof(s, 0);
        SheliumSealBook.Tranche memory t = s[0];
        t.quoteLimit = 10_000e6; // matcher tries to raise the limit
        vm.prank(matcher);
        vm.expectRevert(abi.encodeWithSelector(SheliumSealBook.Refused.selector, R_PROOF));
        book.fillFromPool(id, t, p, nativeKey());
        t = s[0];
        t.index = 1; // or move the slot
        vm.prank(matcher);
        vm.expectRevert(abi.encodeWithSelector(SheliumSealBook.Refused.selector, R_PROOF));
        book.fillFromPool(id, t, p, nativeKey());
        t = s[0];
        t.index = 64;
        vm.prank(matcher);
        vm.expectRevert(abi.encodeWithSelector(SheliumSealBook.Refused.selector, R_INDEX));
        book.fillFromPool(id, t, p, nativeKey());
    }

    function test_strangerCannotFillMatcherCan() public {
        (uint256 id, SheliumSealBook.Tranche[] memory s) = openBuy(matcher, 8000e6);
        bytes32[] memory p = SheliumSheet.proof(s, 0);
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(SheliumSealBook.Refused.selector, R_NOT_ALLOWED));
        book.fillFromPool(id, s[0], p, nativeKey());
        uint256 w0 = whype.balanceOf(trader);
        poolFill(matcher, id, s, 0);
        // Output goes to the trader, never to the matcher.
        assertEq(whype.balanceOf(trader) - w0, 10e18);
        assertEq(whype.balanceOf(matcher), 5_000 ether);
    }

    function test_poolSellReceivesAtLeastLimit() public {
        (uint256 id, SheliumSealBook.Tranche[] memory s) = openSell(address(0));
        uint256 u0 = usdc.balanceOf(trader);
        poolFill(trader, id, s, 0); // 5 units * 69 = 345 >= 340
        assertEq(usdc.balanceOf(trader) - u0, 345e6);
        assertEq(book.orderOf(id).escrow, 5e18);
        assertSolvent();
        pm.setSkew(6e6); // 339 < 340
        bytes32[] memory p = SheliumSheet.proof(s, 1);
        vm.prank(trader);
        vm.expectRevert(abi.encodeWithSelector(SheliumSealBook.Refused.selector, R_PRICE));
        book.fillFromPool(id, s[1], p, nativeKey());
    }

    function test_poolSellWithErc20BaseKey() public {
        (uint256 id, SheliumSealBook.Tranche[] memory s) = openSell(address(0));
        (address c0, address c1) = address(whype) < address(usdc) ? (address(whype), address(usdc)) : (address(usdc), address(whype));
        SheliumPoolKey memory k = SheliumPoolKey(c0, c1, 500, 10, address(0));
        whype.mint(address(pm), 0);
        uint256 u0 = usdc.balanceOf(trader);
        bytes32[] memory p = SheliumSheet.proof(s, 0);
        vm.prank(trader);
        book.fillFromPool(id, s[0], p, k);
        assertEq(usdc.balanceOf(trader) - u0, 345e6);
        assertSolvent();
    }

    function test_badPoolKeysRefused() public {
        (uint256 id, SheliumSealBook.Tranche[] memory s) = openBuy(address(0), 8000e6);
        bytes32[] memory p = SheliumSheet.proof(s, 0);
        SheliumPoolKey memory k = nativeKey();
        k.hooks = address(0xBEEF);
        vm.prank(trader);
        vm.expectRevert(abi.encodeWithSelector(SheliumSealBook.Refused.selector, R_POOL_KEY));
        book.fillFromPool(id, s[0], p, k);
        k = SheliumPoolKey(address(0), address(0x1234), 3000, 60, address(0));
        vm.prank(trader);
        vm.expectRevert(abi.encodeWithSelector(SheliumSealBook.Refused.selector, R_POOL_KEY));
        book.fillFromPool(id, s[0], p, k);
        assertEq(book.checkPoolKey(nativeKey()), 0);
    }

    function test_poolRouteOffWithoutManager() public {
        SheliumSealBook b2 = new SheliumSealBook(address(whype), address(usdc), address(0), true);
        assertEq(b2.checkPoolKey(nativeKey()), b2.R_POOL_OFF());
    }

    function test_hostilePoolShortDeliveryReverts() public {
        (uint256 id, SheliumSealBook.Tranche[] memory s) = openBuy(address(0), 8000e6);
        pm.setShort(true);
        bytes32[] memory p = SheliumSheet.proof(s, 0);
        vm.prank(trader);
        vm.expectRevert(SheliumSealBook.PoolDelta.selector);
        book.fillFromPool(id, s[0], p, nativeKey());
    }

    // ------------------------------------------------------------ matcher route

    function test_matcherBuyFill() public {
        (uint256 id, SheliumSealBook.Tranche[] memory s) = openBuy(matcher, 8000e6);
        bytes32[] memory p = SheliumSheet.proof(s, 1);
        uint256 w0 = whype.balanceOf(trader);
        uint256 m0 = usdc.balanceOf(matcher);
        vm.prank(matcher);
        book.fillFromMatcher(id, s[1], p, 1390e6);
        assertEq(whype.balanceOf(trader) - w0, 20e18);
        assertEq(usdc.balanceOf(matcher) - m0, 1390e6);
        assertEq(book.orderOf(id).escrow, 8000e6 - 1390e6);
        assertSolvent();
    }

    function test_matcherBuyAboveLimitOrEscrowRefused() public {
        (uint256 id, SheliumSealBook.Tranche[] memory s) = openBuy(matcher, 1000e6);
        bytes32[] memory p = SheliumSheet.proof(s, 1);
        vm.prank(matcher);
        vm.expectRevert(abi.encodeWithSelector(SheliumSealBook.Refused.selector, R_PRICE | R_ESCROW));
        book.fillFromMatcher(id, s[1], p, 1401e6);
        vm.prank(matcher);
        vm.expectRevert(abi.encodeWithSelector(SheliumSealBook.Refused.selector, R_ESCROW));
        book.fillFromMatcher(id, s[1], p, 1300e6);
    }

    function test_matcherRouteNeedsTheMatcher() public {
        (uint256 id, SheliumSealBook.Tranche[] memory s) = openBuy(address(0), 8000e6);
        bytes32[] memory p = SheliumSheet.proof(s, 0);
        vm.prank(trader);
        vm.expectRevert(abi.encodeWithSelector(SheliumSealBook.Refused.selector, R_NO_MATCHER));
        book.fillFromMatcher(id, s[0], p, 600e6);
        (uint256 id2, SheliumSealBook.Tranche[] memory s2) = openBuy(matcher, 8000e6);
        bytes32[] memory p2 = SheliumSheet.proof(s2, 0);
        vm.prank(trader);
        vm.expectRevert(abi.encodeWithSelector(SheliumSealBook.Refused.selector, R_NOT_ALLOWED));
        book.fillFromMatcher(id2, s2[0], p2, 600e6);
    }

    function test_matcherSellFill() public {
        (uint256 id, SheliumSealBook.Tranche[] memory s) = openSell(matcher);
        bytes32[] memory p = SheliumSheet.proof(s, 0);
        vm.prank(matcher);
        vm.expectRevert(abi.encodeWithSelector(SheliumSealBook.Refused.selector, R_PRICE));
        book.fillFromMatcher(id, s[0], p, 339e6);
        uint256 u0 = usdc.balanceOf(trader);
        uint256 w0 = whype.balanceOf(matcher);
        vm.prank(matcher);
        book.fillFromMatcher(id, s[0], p, 350e6);
        assertEq(usdc.balanceOf(trader) - u0, 350e6);
        assertEq(whype.balanceOf(matcher) - w0, 5e18);
        assertSolvent();
    }

    // ------------------------------------------------------------ cancel, expiry, matcher

    function test_onlyTraderCancels() public {
        (uint256 id, SheliumSealBook.Tranche[] memory s) = openBuy(matcher, 8000e6);
        poolFill(trader, id, s, 0);
        vm.prank(matcher);
        vm.expectRevert(SheliumSealBook.NotTrader.selector);
        book.cancel(id);
        vm.prank(stranger);
        vm.expectRevert(SheliumSealBook.NotTrader.selector);
        book.cancel(id);
        uint256 u0 = usdc.balanceOf(trader);
        vm.prank(trader);
        book.cancel(id);
        assertEq(usdc.balanceOf(trader) - u0, 8000e6 - 690e6);
        assertEq(book.orderOf(id).status, 2);
        assertSolvent();
        bytes32[] memory p = SheliumSheet.proof(s, 1);
        vm.prank(trader);
        vm.expectRevert(abi.encodeWithSelector(SheliumSealBook.Refused.selector, R_NOT_OPEN));
        book.fillFromPool(id, s[1], p, nativeKey());
        vm.prank(trader);
        vm.expectRevert(SheliumSealBook.NotOpen.selector);
        book.cancel(id);
    }

    function test_expiryStopsFillsAndReclaimPaysTrader() public {
        (uint256 id, SheliumSealBook.Tranche[] memory s) = openBuy(matcher, 8000e6);
        vm.prank(stranger);
        vm.expectRevert(SheliumSealBook.NotExpired.selector);
        book.reclaim(id);
        vm.warp(block.timestamp + 1 days + 1);
        bytes32[] memory p = SheliumSheet.proof(s, 0);
        vm.prank(trader);
        vm.expectRevert(abi.encodeWithSelector(SheliumSealBook.Refused.selector, R_EXPIRED));
        book.fillFromPool(id, s[0], p, nativeKey());
        uint256 u0 = usdc.balanceOf(trader);
        uint256 st0 = usdc.balanceOf(stranger);
        vm.prank(stranger);
        book.reclaim(id);
        assertEq(usdc.balanceOf(trader) - u0, 8000e6);
        assertEq(usdc.balanceOf(stranger), st0);
        assertEq(book.orderOf(id).status, 3);
        assertSolvent();
    }

    function test_setMatcherTraderOnly() public {
        (uint256 id, SheliumSealBook.Tranche[] memory s) = openBuy(matcher, 8000e6);
        vm.prank(matcher);
        vm.expectRevert(SheliumSealBook.NotTrader.selector);
        book.setMatcher(id, stranger);
        vm.prank(trader);
        book.setMatcher(id, address(0));
        bytes32[] memory p = SheliumSheet.proof(s, 0);
        vm.prank(matcher);
        vm.expectRevert(abi.encodeWithSelector(SheliumSealBook.Refused.selector, R_NOT_ALLOWED));
        book.fillFromPool(id, s[0], p, nativeKey());
    }

    function test_reasonConstantsMatchContract() public view {
        assertEq(book.R_NO_ORDER(), R_NO_ORDER);
        assertEq(book.R_PROOF(), R_PROOF);
        assertEq(book.R_PRICE(), R_PRICE);
        assertEq(book.R_POOL_KEY(), R_POOL_KEY);
        assertEq(book.R_POOL_OFF(), R_POOL_OFF);
    }

    function test_checkFillMatchesRevertReasons() public {
        (uint256 id, SheliumSealBook.Tranche[] memory s) = openBuy(matcher, 8000e6);
        bytes32[] memory p = SheliumSheet.proof(s, 0);
        assertEq(book.checkFill(id, s[0], p, matcher, 2, 700e6), 0);
        assertEq(book.checkFill(id, s[0], p, stranger, 1, 0), R_NOT_ALLOWED);
        assertEq(book.checkFill(99, s[0], p, trader, 1, 0), R_NO_ORDER);
        assertTrue(book.verifyTranche(id, s[0], p));
        assertFalse(book.verifyTranche(id, s[1], p));
    }

    // ------------------------------------------------------------ hostile tokens and calls

    function test_feeOnTransferQuoteRefused() public {
        SheliumFeeToken fee = new SheliumFeeToken();
        SheliumSealBook b2 = new SheliumSealBook(address(whype), address(fee), address(pm), true);
        fee.mint(trader, 1000e18);
        vm.startPrank(trader);
        fee.approve(address(b2), type(uint256).max);
        vm.expectRevert(SheliumSealBook.FeeOnTransfer.selector);
        b2.open(0, bytes32(uint256(1)), 100e18, uint64(block.timestamp + 1 days), address(0));
        vm.stopPrank();
    }

    function test_feeOnTransferMatcherDeliveryRefused() public {
        SheliumFeeToken fee = new SheliumFeeToken();
        SheliumSealBook b2 = new SheliumSealBook(address(fee), address(usdc), address(0), false);
        SheliumSealBook.Tranche[] memory s = buySheet();
        vm.prank(trader);
        usdc.approve(address(b2), type(uint256).max);
        vm.prank(trader);
        uint256 id = b2.open(0, SheliumSheet.root(s), 8000e6, uint64(block.timestamp + 1 days), matcher);
        fee.mint(matcher, 100e18);
        vm.prank(matcher);
        fee.approve(address(b2), type(uint256).max);
        bytes32[] memory p = SheliumSheet.proof(s, 0);
        vm.prank(matcher);
        vm.expectRevert(SheliumSealBook.FeeOnTransfer.selector);
        b2.fillFromMatcher(id, s[0], p, 600e6);
    }

    function test_falseReturningTokenRefused() public {
        SheliumFalseToken f = new SheliumFalseToken();
        SheliumSealBook b2 = new SheliumSealBook(address(whype), address(f), address(0), true);
        vm.prank(trader);
        vm.expectRevert(SheliumSealBook.TransferFailed.selector);
        b2.open(0, bytes32(uint256(1)), 1, uint64(block.timestamp + 1 days), address(0));
    }

    function test_noReturnTokenWorks() public {
        SheliumNoReturnToken nr = new SheliumNoReturnToken();
        SheliumSealBook b2 = new SheliumSealBook(address(whype), address(nr), address(0), true);
        nr.mint(trader, 100);
        vm.startPrank(trader);
        nr.approve(address(b2), 100);
        uint256 id = b2.open(0, bytes32(uint256(1)), 100, uint64(block.timestamp + 1 days), address(0));
        b2.cancel(id);
        vm.stopPrank();
        assertEq(nr.balanceOf(trader), 100);
    }

    function test_reentrancyBlocked() public {
        SheliumReentrantToken re = new SheliumReentrantToken();
        SheliumSealBook b2 = new SheliumSealBook(address(whype), address(re), address(0), true);
        re.mint(trader, 1000);
        vm.startPrank(trader);
        re.approve(address(b2), type(uint256).max);
        uint256 id = b2.open(0, bytes32(uint256(1)), 100, uint64(block.timestamp + 1 days), address(0));
        vm.stopPrank();
        // During the refund transfer the token calls cancel() again: refused, so only one refund happens.
        re.arm(address(b2), abi.encodeCall(SheliumSealBook.cancel, (id)));
        vm.prank(trader);
        b2.cancel(id);
        assertFalse(re.lastOk());
        assertEq(re.balanceOf(trader), 1000);
        assertEq(re.balanceOf(address(b2)), 0);
    }

    function test_callbackAndNativeOnlyFromPool() public {
        vm.prank(stranger);
        vm.expectRevert(SheliumSealBook.OnlyPoolManager.selector);
        book.unlockCallback("");
        vm.prank(address(pm));
        vm.expectRevert(SheliumSealBook.OnlyPoolManager.selector);
        book.unlockCallback("");
        vm.deal(stranger, 1 ether);
        vm.prank(stranger);
        (bool ok,) = address(book).call{value: 1}("");
        assertFalse(ok);
    }

    // ------------------------------------------------------------ parity with the browser code

    /// Pins the root of a fixed sheet; src/lib/seal/merkle.test.ts asserts the same value.
    function test_merkleParityVector() public pure {
        uint256[2][] memory real = new uint256[2][](2);
        real[0] = [uint256(1e18), 70e6];
        real[1] = [uint256(2e18), 140e6];
        SheliumSealBook.Tranche[] memory s = SheliumSheet.make(4, real, keccak256("shelium-parity"));
        assertEq(SheliumSheet.root(s), 0x8f92d0b8af447ec35a58310d63e3a4b2a128195664f7b5ca459ebb543f1ff227);
    }

    // ------------------------------------------------------------ fuzz

    function testFuzz_poolBuyPriceRule(uint96 baseRaw, uint64 priceRaw, uint64 limitRaw) public {
        uint256 base = bound(uint256(baseRaw), 1e12, 1000e18);
        uint256 price = bound(uint256(priceRaw), 1, 500e6);
        uint256 limit = bound(uint256(limitRaw), 1, 600_000e6);
        pm.setPrice(price);
        uint256[2][] memory real = new uint256[2][](1);
        real[0] = [base, limit];
        SheliumSealBook.Tranche[] memory s = SheliumSheet.make(2, real, SEED);
        vm.prank(trader);
        uint256 id = book.open(0, SheliumSheet.root(s), 600_000e6, uint64(block.timestamp + 1 days), address(0));
        uint256 cost = (base * price + 1e18 - 1) / 1e18;
        bytes32[] memory p = SheliumSheet.proof(s, 0);
        uint256 w0 = whype.balanceOf(trader);
        vm.prank(trader);
        if (cost > limit) {
            vm.expectRevert(abi.encodeWithSelector(SheliumSealBook.Refused.selector, R_PRICE));
            book.fillFromPool(id, s[0], p, nativeKey());
        } else {
            book.fillFromPool(id, s[0], p, nativeKey());
            assertEq(whype.balanceOf(trader) - w0, base);
            assertEq(book.orderOf(id).escrow, 600_000e6 - cost);
        }
        assertSolvent();
    }

    function testFuzz_merkleProofsVerify(uint8 depthRaw, uint8 atRaw, bytes32 seed) public pure {
        uint256 depth = bound(uint256(depthRaw), 1, 6);
        uint256 n = 1 << depth;
        uint256 at = bound(uint256(atRaw), 0, n - 1);
        uint256[2][] memory real = new uint256[2][](n);
        for (uint256 i = 0; i < n; i++) real[i] = [uint256(i + 1), uint256(i * 7 + 3)];
        SheliumSealBook.Tranche[] memory s = SheliumSheet.make(n, real, seed);
        bytes32 root = SheliumSheet.root(s);
        bytes32[] memory p = SheliumSheet.proof(s, at);
        assertEq(SheliumTrancheMath.rootOfMemory(SheliumTrancheMath.leaf(s[at].index, s[at].baseAmount, s[at].quoteLimit, s[at].salt), p), root);
        // Any other limit for the same slot does not verify.
        assertTrue(SheliumTrancheMath.rootOfMemory(SheliumTrancheMath.leaf(s[at].index, s[at].baseAmount, s[at].quoteLimit + 1, s[at].salt), p) != root);
    }
}
