// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {SheliumSealBook, SheliumPoolKey} from "../src/SheliumSealBook.sol";
import {SheliumSheet} from "./SheliumSheet.sol";
import {SheliumTestToken, SheliumTestWrapped, SheliumMockPoolManager} from "./SheliumMocks.sol";

/// Random opens, fills (both routes, both sides), cancels, reclaims and time jumps by several traders.
contract SheliumHandler is Test {
    SheliumSealBook public book;
    SheliumTestWrapped public whype;
    SheliumTestToken public usdc;
    SheliumMockPoolManager public pm;
    address[3] public traders;
    address public matcher = address(0xA11CE);
    uint256[] public ids;
    mapping(uint256 => SheliumSealBook.Tranche[]) internal sheets;
    /// Sum of everything refunded or paid out to traders, for the conservation check.
    uint256 public fills;

    constructor(SheliumSealBook b, SheliumTestWrapped w, SheliumTestToken u, SheliumMockPoolManager p) {
        book = b;
        whype = w;
        usdc = u;
        pm = p;
        traders = [address(0xB0B1), address(0xB0B2), address(0xB0B3)];
        for (uint256 i = 0; i < 3; i++) {
            usdc.mint(traders[i], 1e15);
            vm.deal(traders[i], 1e24);
            vm.startPrank(traders[i]);
            whype.deposit{value: 1e23}();
            usdc.approve(address(book), type(uint256).max);
            whype.approve(address(book), type(uint256).max);
            vm.stopPrank();
        }
        usdc.mint(matcher, 1e15);
        vm.deal(matcher, 1e24);
        vm.startPrank(matcher);
        whype.deposit{value: 1e23}();
        usdc.approve(address(book), type(uint256).max);
        whype.approve(address(book), type(uint256).max);
        vm.stopPrank();
    }

    function key() internal view returns (SheliumPoolKey memory) {
        return SheliumPoolKey(address(0), address(usdc), 3000, 60, address(0));
    }

    function open(uint256 who, bool sell, uint256 a, uint256 b, uint256 pad, bool withMatcher) external {
        address t = traders[who % 3];
        uint256 base1 = bound(a, 1e15, 50e18);
        uint256 base2 = bound(b, 1e15, 50e18);
        uint256[2][] memory real = new uint256[2][](2);
        // Limits around the pool price (69 USDC per unit): some fill, some do not.
        real[0] = [base1, sell ? (base1 * 66e6) / 1e18 : (base1 * 72e6) / 1e18];
        real[1] = [base2, sell ? (base2 * 72e6) / 1e18 : (base2 * 66e6) / 1e18];
        SheliumSealBook.Tranche[] memory s = SheliumSheet.make(4, real, keccak256(abi.encode(ids.length, a, b)));
        uint256 escrow = sell ? base1 + base2 + bound(pad, 0, 5e18) : real[0][1] + real[1][1] + bound(pad, 0, 500e6);
        vm.prank(t);
        uint256 id = book.open(sell ? 1 : 0, SheliumSheet.root(s), escrow, uint64(block.timestamp + 2 days), withMatcher ? matcher : address(0));
        ids.push(id);
        for (uint256 i = 0; i < s.length; i++) sheets[id].push(s[i]);
    }

    function fillPool(uint256 k, uint256 slot, bool byMatcher) external {
        if (ids.length == 0) return;
        uint256 id = ids[k % ids.length];
        SheliumSealBook.Tranche[] memory s = sheets[id];
        uint256 i = slot % s.length;
        SheliumSealBook.Order memory o = book.orderOf(id);
        vm.prank(byMatcher ? matcher : o.trader);
        try book.fillFromPool(id, s[i], SheliumSheet.proof(s, i), key()) {
            fills++;
        } catch {}
    }

    function fillMatcher(uint256 k, uint256 slot, uint256 q) external {
        if (ids.length == 0) return;
        uint256 id = ids[k % ids.length];
        SheliumSealBook.Tranche[] memory s = sheets[id];
        uint256 i = slot % s.length;
        uint256 quote = bound(q, 0, s[i].quoteLimit * 2 + 1);
        vm.prank(matcher);
        try book.fillFromMatcher(id, s[i], SheliumSheet.proof(s, i), quote) {
            fills++;
        } catch {}
    }

    function cancel(uint256 k, bool asTrader) external {
        if (ids.length == 0) return;
        uint256 id = ids[k % ids.length];
        vm.prank(asTrader ? book.orderOf(id).trader : matcher);
        try book.cancel(id) {} catch {}
    }

    function reclaim(uint256 k) external {
        if (ids.length == 0) return;
        try book.reclaim(ids[k % ids.length]) {} catch {}
    }

    function warp(uint256 dt) external {
        vm.warp(block.timestamp + bound(dt, 1, 1 days));
    }

    function setPrice(uint256 p) external {
        pm.setPrice(bound(p, 60e6, 80e6));
    }

    function idCount() external view returns (uint256) {
        return ids.length;
    }
}

contract SheliumSealBookInvariantTest is Test {
    SheliumSealBook book;
    SheliumTestWrapped whype;
    SheliumTestToken usdc;
    SheliumMockPoolManager pm;
    SheliumHandler handler;

    function setUp() public {
        vm.warp(1_800_000_000);
        whype = new SheliumTestWrapped();
        usdc = new SheliumTestToken("USD Coin", "USDC", 6);
        pm = new SheliumMockPoolManager(69e6);
        pm.setQuote(address(usdc));
        usdc.mint(address(pm), 1e18);
        vm.deal(address(pm), 1e27);
        book = new SheliumSealBook(address(whype), address(usdc), address(pm), true);
        handler = new SheliumHandler(book, whype, usdc, pm);
        targetContract(address(handler));
    }

    /// The book always holds exactly what it owes to open orders, and never native coin.
    function invariant_heldEqualsOwed() public view {
        (uint256 qh, uint256 qo, uint256 bh, uint256 bo) = book.heldVsOwed();
        assertEq(qh, qo);
        assertEq(bh, bo);
        assertEq(address(book).balance, 0);
    }

    /// Owed totals are the sum of the open orders' escrow; closed orders hold nothing.
    function invariant_owedIsSumOfOpenEscrow() public view {
        uint256 q;
        uint256 b;
        uint256 n = handler.idCount();
        for (uint256 i = 0; i < n; i++) {
            SheliumSealBook.Order memory o = book.orderOf(handler.ids(i));
            if (o.status != 1) assertEq(o.escrow, 0);
            if (o.side == 0) q += o.escrow;
            else b += o.escrow;
            assertLe(o.escrow, o.escrowOpened);
        }
        assertEq(q, book.owedQuote());
        assertEq(b, book.owedBase());
    }

    /// A buy never spent more quote than it escrowed; a sell never delivered more base than it escrowed.
    function invariant_spendWithinEscrow() public view {
        uint256 n = handler.idCount();
        for (uint256 i = 0; i < n; i++) {
            SheliumSealBook.Order memory o = book.orderOf(handler.ids(i));
            if (o.side == 0) assertLe(o.quoteFilled + o.escrow, o.escrowOpened);
            else assertLe(o.baseFilled + o.escrow, o.escrowOpened);
            assertLe(o.fills, 2); // only the two real slots of each sheet can fill
        }
    }
}
