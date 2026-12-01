// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test, console2} from "forge-std/Test.sol";
import {SheliumSealBook, SheliumPoolKey} from "../src/SheliumSealBook.sol";
import {SheliumSheet} from "./SheliumSheet.sol";

interface IForkErc20 {
    function balanceOf(address) external view returns (uint256);
    function approve(address, uint256) external returns (bool);
}

interface IForkWhype {
    function deposit() external payable;
}

interface IForkQuoter {
    struct QuoteExactSingleParams {
        SheliumPoolKey poolKey;
        bool zeroForOne;
        uint128 exactAmount;
        bytes hookData;
    }

    function quoteExactOutputSingle(QuoteExactSingleParams memory p) external returns (uint256 amountIn, uint256 gasEstimate);
    function quoteExactInputSingle(QuoteExactSingleParams memory p) external returns (uint256 amountOut, uint256 gasEstimate);
}

/// Fork of Elysium (chain 99901) with the real Uniswap v4 PoolManager, USDC and WHYPE, and the HYPE/USDC 0.30% pool without
/// hooks (pool id 0xb3032695…65cc, the deepest HYPE/USDC pool on 1 Dec 2026).
/// Run: FORK_RPC=https://rpc.elysium.kinetiq.xyz forge test --match-contract Fork --evm-version cancun
/// Skipped (passes trivially) when FORK_RPC is not set.
contract SheliumForkTest is Test {
    address constant POOL_MANAGER = 0xE2e105d3F7209A9DA11f83cCf3E7398a753823F1;
    address constant QUOTER = 0x379F556c5a748BD7Cc9baF0F7A344094Ac1814f5;
    address constant USDC = 0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65;
    address constant WHYPE = 0xbA876237B0F021A6c6D852d6c26E107997cC5E81;

    SheliumSealBook book;
    // Fresh addresses: some well-known test keys carry EIP-7702 code on Elysium.
    address trader = address(uint160(uint256(keccak256("shelium-fork-trader"))));
    address matcher = address(uint160(uint256(keccak256("shelium-fork-matcher"))));
    bool live;

    function setUp() public {
        string memory url = vm.envOr("FORK_RPC", string(""));
        if (bytes(url).length == 0) return;
        vm.createSelectFork(url);
        live = true;
        book = new SheliumSealBook(WHYPE, USDC, POOL_MANAGER, true);
        deal(USDC, trader, 50_000e6);
        vm.deal(trader, 100 ether);
        vm.startPrank(trader);
        IForkWhype(WHYPE).deposit{value: 20 ether}();
        IForkErc20(USDC).approve(address(book), type(uint256).max);
        IForkErc20(WHYPE).approve(address(book), type(uint256).max);
        vm.stopPrank();
    }

    function key() internal pure returns (SheliumPoolKey memory) {
        return SheliumPoolKey(address(0), USDC, 3000, 60, address(0));
    }

    function quoteBuy(uint256 base) internal returns (uint256) {
        (uint256 amountIn,) = IForkQuoter(QUOTER).quoteExactOutputSingle(IForkQuoter.QuoteExactSingleParams(key(), false, uint128(base), ""));
        return amountIn;
    }

    function quoteSell(uint256 base) internal returns (uint256) {
        (uint256 out,) = IForkQuoter(QUOTER).quoteExactInputSingle(IForkQuoter.QuoteExactSingleParams(key(), true, uint128(base), ""));
        return out;
    }

    function test_forkBuyOnRealPoolMatchesQuote() public {
        if (!live) return;
        uint256 base = 0.5 ether;
        uint256 quoted = quoteBuy(base);
        uint256[2][] memory real = new uint256[2][](1);
        real[0] = [base, (quoted * 101) / 100];
        SheliumSealBook.Tranche[] memory s = SheliumSheet.make(4, real, keccak256("fork-buy"));
        vm.prank(trader);
        uint256 id = book.open(0, SheliumSheet.root(s), 500e6, uint64(block.timestamp + 1 days), address(0));
        uint256 w0 = IForkErc20(WHYPE).balanceOf(trader);
        bytes32[] memory p = SheliumSheet.proof(s, 0);
        uint256 g = gasleft();
        vm.prank(trader);
        book.fillFromPool(id, s[0], p, key());
        console2.log("fillFromPool buy gas", g - gasleft());
        assertEq(IForkErc20(WHYPE).balanceOf(trader) - w0, base, "exact base delivered");
        SheliumSealBook.Order memory o = book.orderOf(id);
        assertEq(o.quoteFilled, quoted, "paid what the quoter said");
        assertEq(o.escrow, 500e6 - quoted);
        console2.log("0.5 HYPE cost (USDC units)", quoted);
        (uint256 qh, uint256 qo, uint256 bh, uint256 bo) = book.heldVsOwed();
        assertEq(qh, qo);
        assertEq(bh, bo);
        assertEq(address(book).balance, 0);
    }

    function test_forkBuyLimitBelowMarketRefused() public {
        if (!live) return;
        uint256 base = 0.5 ether;
        uint256 quoted = quoteBuy(base);
        uint256[2][] memory real = new uint256[2][](1);
        real[0] = [base, (quoted * 95) / 100];
        SheliumSealBook.Tranche[] memory s = SheliumSheet.make(2, real, keccak256("fork-low"));
        vm.prank(trader);
        uint256 id = book.open(0, SheliumSheet.root(s), 500e6, uint64(block.timestamp + 1 days), address(0));
        bytes32[] memory p = SheliumSheet.proof(s, 0);
        vm.prank(trader);
        vm.expectRevert(abi.encodeWithSelector(SheliumSealBook.Refused.selector, uint256(1 << 8)));
        book.fillFromPool(id, s[0], p, key());
    }

    function test_forkSellOnRealPool() public {
        if (!live) return;
        uint256 base = 1 ether;
        uint256 quoted = quoteSell(base);
        uint256[2][] memory real = new uint256[2][](1);
        real[0] = [base, (quoted * 99) / 100];
        SheliumSealBook.Tranche[] memory s = SheliumSheet.make(2, real, keccak256("fork-sell"));
        vm.prank(trader);
        uint256 id = book.open(1, SheliumSheet.root(s), base, uint64(block.timestamp + 1 days), address(0));
        uint256 u0 = IForkErc20(USDC).balanceOf(trader);
        bytes32[] memory p = SheliumSheet.proof(s, 0);
        vm.prank(trader);
        book.fillFromPool(id, s[0], p, key());
        assertEq(IForkErc20(USDC).balanceOf(trader) - u0, quoted, "received what the quoter said");
        assertEq(book.orderOf(id).escrow, 0);
        assertEq(address(book).balance, 0);
    }

    function test_forkDeployGas() public {
        if (!live) return;
        uint256 g = gasleft();
        new SheliumSealBook(WHYPE, USDC, POOL_MANAGER, true);
        console2.log("deploy gas (approx, in-EVM)", g - gasleft());
    }
}
