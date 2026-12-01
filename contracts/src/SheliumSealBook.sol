// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {SheliumTrancheMath} from "./SheliumTrancheMath.sol";

interface ISheliumERC20 {
    function balanceOf(address) external view returns (uint256);
}

interface ISheliumWrappedNative {
    function deposit() external payable;
    function withdraw(uint256) external;
}

/// @dev The parts of the Uniswap v4 PoolManager this book calls. Types match v4-core (Currency/IHooks are addresses here).
struct SheliumPoolKey {
    address currency0;
    address currency1;
    uint24 fee;
    int24 tickSpacing;
    address hooks;
}

struct SheliumSwapParams {
    bool zeroForOne;
    int256 amountSpecified;
    uint160 sqrtPriceLimitX96;
}

interface ISheliumPoolManager {
    function unlock(bytes calldata data) external returns (bytes memory);
    function swap(SheliumPoolKey memory key, SheliumSwapParams memory params, bytes calldata hookData) external returns (int256);
    function sync(address currency) external;
    function settle() external payable returns (uint256);
    function take(address currency, address to, uint256 amount) external;
}

/// @title SheliumSealBook
/// @notice Sealed spot orders on one pair (BASE / QUOTE) with a proof for every fill.
///
/// How an order works
///   1. The trader writes a sheet in the browser: up to 64 tranche slots (index, baseAmount, quoteLimit, salt). Real
///      tranches add up to the target size; the rest are padding slots with baseAmount 0, which can never fill.
///   2. open() publishes only the Merkle root of the sheet, the side, the expiry, an optional matcher address and the escrow:
///      QUOTE for a buy, BASE for a sell. The escrow may be padded above what the tranches need; the surplus comes back.
///   3. A fill opens ONE slot with its Merkle proof. The contract checks the proof against the root, that the slot was never
///      filled, and the price: a buy pays at most quoteLimit for exactly baseAmount, a sell receives at least quoteLimit for
///      exactly baseAmount. Two routes:
///        - fillFromPool: the trader or the matcher swaps the escrow on a Uniswap v4 pool (no hooks) of the pair; the amounts
///          are checked on the pool's own balance delta.
///        - fillFromMatcher: the matcher delivers the other side from its own wallet, straight to the trader.
///   4. The Filled event carries the slot (index, baseAmount, quoteLimit, salt), the amounts that moved and the route; the
///      transaction input carries the proof. Anyone can rebuild the root from them, so every fill is checkable for free.
///   5. cancel(): the trader takes back the unfilled escrow at any time. After expiry anyone may call reclaim(), which can only
///      send the escrow to the trader.
///
/// What becomes public: trader, side, matcher, expiry, root, escrow amount (an upper bound on what the order can spend, not its
/// target), and per fill that slot's size, limit and actual price. What stays off chain until a slot fills: the number of
/// real tranches, their sizes and limits, the target, and the remaining size (only the trader and whoever holds the sheet
/// know it).
///
/// Powers: the trader opens, cancels and changes the matcher of their own order. The matcher may fill open slots by either
/// route, within the price each slot allows, and nothing else (it cannot cancel, move escrow elsewhere or change a slot).
/// Anyone may reclaim an expired order, which pays only the trader. There is no owner, no admin, no fee, no pause, no
/// upgrade. Native HYPE is never held between transactions (pool fills wrap or unwrap inside the same call).
contract SheliumSealBook {
    // ---------------------------------------------------------------- constants

    uint8 public constant SIDE_BUY = 0;
    uint8 public constant SIDE_SELL = 1;

    uint8 public constant STATUS_OPEN = 1;
    uint8 public constant STATUS_CANCELLED = 2;
    uint8 public constant STATUS_RECLAIMED = 3;

    uint8 public constant ROUTE_POOL = 1;
    uint8 public constant ROUTE_MATCHER = 2;

    /// @notice Slots per sheet. A filled-slot bitmap is one uint64.
    uint256 public constant MAX_SLOTS = 64;
    /// @notice Longest an order may stay open.
    uint256 public constant MAX_TTL = 90 days;

    uint160 internal constant MIN_SQRT_PRICE_PLUS_ONE = 4295128740;
    uint160 internal constant MAX_SQRT_PRICE_MINUS_ONE = 1461446703485210103287273052203988822378723970341;

    // Reason bits returned by checkFill (and carried by Refused).
    uint256 public constant R_NO_ORDER = 1 << 0;
    uint256 public constant R_NOT_OPEN = 1 << 1;
    uint256 public constant R_EXPIRED = 1 << 2;
    uint256 public constant R_NOT_ALLOWED = 1 << 3;
    uint256 public constant R_INDEX = 1 << 4;
    uint256 public constant R_FILLED = 1 << 5;
    uint256 public constant R_PADDING = 1 << 6;
    uint256 public constant R_PROOF = 1 << 7;
    uint256 public constant R_PRICE = 1 << 8;
    uint256 public constant R_ESCROW = 1 << 9;
    uint256 public constant R_NO_MATCHER = 1 << 10;
    uint256 public constant R_POOL_OFF = 1 << 11;
    uint256 public constant R_POOL_KEY = 1 << 12;

    // ---------------------------------------------------------------- immutables

    /// @notice Token being bought or sold (WHYPE on Elysium).
    address public immutable BASE;
    /// @notice Token prices are paid in (USDC on Elysium).
    address public immutable QUOTE;
    /// @notice Uniswap v4 PoolManager used by pool fills; address(0) turns the pool route off.
    address public immutable POOL_MANAGER;
    /// @notice True when BASE is the wrapped native coin, so pools quoted in the native coin can be used.
    bool public immutable BASE_IS_WRAPPED_NATIVE;

    // ---------------------------------------------------------------- storage

    struct Order {
        address trader;
        uint64 expiry;
        uint8 side;
        uint8 status;
        address matcher;
        uint64 filledMask;
        uint32 fills;
        bytes32 root;
        uint128 escrow; // still held: QUOTE for a buy, BASE for a sell
        uint128 escrowOpened; // as opened
        uint128 baseFilled;
        uint128 quoteFilled;
        uint64 openedAt;
    }

    /// @notice One tranche slot as opened by a fill.
    struct Tranche {
        uint256 index;
        uint256 baseAmount;
        uint256 quoteLimit;
        bytes32 salt;
    }

    uint256 public nextId = 1;
    mapping(uint256 => Order) internal _orders;

    /// @notice Escrow held for open orders, per token. balanceOf(this) >= owed at all times (equal unless someone sends tokens directly).
    uint256 public owedQuote;
    uint256 public owedBase;

    uint256 private _lock = 1;
    // Pool fill in progress (set only between unlock and its callback).
    uint256 private _swapOrder;

    // ---------------------------------------------------------------- events

    event Opened(uint256 indexed id, address indexed trader, address indexed matcher, uint8 side, bytes32 root, uint256 escrow, uint64 expiry);
    event Filled(
        uint256 indexed id,
        uint256 indexed index,
        address indexed filler,
        uint8 route,
        uint256 baseAmount,
        uint256 quoteAmount,
        uint256 quoteLimit,
        bytes32 salt,
        bytes32 leaf,
        uint256 escrowLeft
    );
    event MatcherSet(uint256 indexed id, address indexed matcher);
    event Cancelled(uint256 indexed id, uint256 refund);
    event Reclaimed(uint256 indexed id, address indexed by, uint256 refund);

    // ---------------------------------------------------------------- errors

    error Refused(uint256 reasons);
    error BadSide();
    error BadRoot();
    error BadEscrow();
    error BadExpiry();
    error NotTrader();
    error NotOpen();
    error NotExpired();
    error TransferFailed();
    error FeeOnTransfer();
    error Reentrancy();
    error OnlyPoolManager();
    error PoolDelta();
    error NativeRefused();

    modifier nonReentrant() {
        if (_lock != 1) revert Reentrancy();
        _lock = 2;
        _;
        _lock = 1;
    }

    constructor(address base, address quote, address poolManager, bool baseIsWrappedNative) {
        if (base == address(0) || quote == address(0) || base == quote) revert BadEscrow();
        BASE = base;
        QUOTE = quote;
        POOL_MANAGER = poolManager;
        BASE_IS_WRAPPED_NATIVE = baseIsWrappedNative;
    }

    /// @dev Native coin arrives only from the PoolManager (take) or from BASE (withdraw) during a pool fill.
    receive() external payable {
        if (_swapOrder == 0 || (msg.sender != POOL_MANAGER && msg.sender != BASE)) revert NativeRefused();
    }

    // ---------------------------------------------------------------- trader

    /// @notice Opens a sealed order. Pulls `escrow` of QUOTE (buy) or BASE (sell) from the caller.
    /// @param side SIDE_BUY or SIDE_SELL.
    /// @param root Merkle root of the sheet (see SheliumTrancheMath).
    /// @param escrow Amount escrowed; must cover the sum of the real tranches (quoteLimit for a buy, baseAmount for a sell).
    /// @param expiry Unix time after which no slot fills and anyone may reclaim the escrow for the trader.
    /// @param matcher Address allowed to fill besides the trader (0 = trader only, pool route only).
    function open(uint8 side, bytes32 root, uint256 escrow, uint64 expiry, address matcher) external nonReentrant returns (uint256 id) {
        if (side > SIDE_SELL) revert BadSide();
        if (root == bytes32(0)) revert BadRoot();
        if (escrow == 0 || escrow > type(uint128).max) revert BadEscrow();
        if (expiry <= block.timestamp || expiry > block.timestamp + MAX_TTL) revert BadExpiry();

        address token = side == SIDE_BUY ? QUOTE : BASE;
        id = nextId++;
        Order storage o = _orders[id];
        o.trader = msg.sender;
        o.expiry = expiry;
        o.side = side;
        o.status = STATUS_OPEN;
        o.matcher = matcher;
        o.root = root;
        o.escrow = uint128(escrow);
        o.escrowOpened = uint128(escrow);
        o.openedAt = uint64(block.timestamp);
        if (side == SIDE_BUY) owedQuote += escrow;
        else owedBase += escrow;

        uint256 before = ISheliumERC20(token).balanceOf(address(this));
        _pull(token, msg.sender, address(this), escrow);
        if (ISheliumERC20(token).balanceOf(address(this)) - before != escrow) revert FeeOnTransfer();

        emit Opened(id, msg.sender, matcher, side, root, escrow, expiry);
    }

    /// @notice Trader only: changes who may fill (e.g. after a sheet link leaked). 0 = trader only.
    function setMatcher(uint256 id, address matcher) external nonReentrant {
        Order storage o = _orders[id];
        if (o.trader != msg.sender) revert NotTrader();
        if (o.status != STATUS_OPEN) revert NotOpen();
        o.matcher = matcher;
        emit MatcherSet(id, matcher);
    }

    /// @notice Trader only: closes the order and returns the unfilled escrow, at any time.
    function cancel(uint256 id) external nonReentrant {
        Order storage o = _orders[id];
        if (o.trader != msg.sender) revert NotTrader();
        if (o.status != STATUS_OPEN) revert NotOpen();
        o.status = STATUS_CANCELLED;
        uint256 refund = _release(o);
        emit Cancelled(id, refund);
    }

    /// @notice Anyone, after expiry: closes the order and returns the unfilled escrow to the trader (never to the caller).
    function reclaim(uint256 id) external nonReentrant {
        Order storage o = _orders[id];
        if (o.status != STATUS_OPEN) revert NotOpen();
        if (block.timestamp <= o.expiry) revert NotExpired();
        o.status = STATUS_RECLAIMED;
        uint256 refund = _release(o);
        emit Reclaimed(id, msg.sender, refund);
    }

    function _release(Order storage o) internal returns (uint256 refund) {
        refund = o.escrow;
        o.escrow = 0;
        address token = o.side == SIDE_BUY ? QUOTE : BASE;
        if (o.side == SIDE_BUY) owedQuote -= refund;
        else owedBase -= refund;
        if (refund > 0) _push(token, o.trader, refund);
    }

    // ---------------------------------------------------------------- fills

    /// @notice The matcher delivers the other side from its own wallet. Buy: matcher sends exactly baseAmount BASE to the
    ///         trader and is paid `quoteAmount` (<= quoteLimit) from the escrow. Sell: matcher sends `quoteAmount`
    ///         (>= quoteLimit) QUOTE to the trader and receives exactly baseAmount BASE from the escrow.
    function fillFromMatcher(uint256 id, Tranche calldata t, bytes32[] calldata proof, uint256 quoteAmount) external nonReentrant {
        uint256 reasons = _check(id, t, proof, msg.sender, ROUTE_MATCHER, quoteAmount);
        if (reasons != 0) revert Refused(reasons);
        Order storage o = _orders[id];
        bool isBuy = o.side == SIDE_BUY;
        bytes32 lf = _markFilled(o, t);
        uint256 escrowLeft;
        if (isBuy) {
            escrowLeft = _book(o, t.baseAmount, quoteAmount, quoteAmount);
            _deliverMeasured(BASE, msg.sender, o.trader, t.baseAmount);
            if (quoteAmount > 0) _push(QUOTE, msg.sender, quoteAmount);
        } else {
            escrowLeft = _book(o, t.baseAmount, quoteAmount, t.baseAmount);
            _deliverMeasured(QUOTE, msg.sender, o.trader, quoteAmount);
            _push(BASE, msg.sender, t.baseAmount);
        }
        emit Filled(id, t.index, msg.sender, ROUTE_MATCHER, t.baseAmount, quoteAmount, t.quoteLimit, t.salt, lf, escrowLeft);
    }

    /// @notice The trader or the matcher fills one slot on a Uniswap v4 pool of the pair (hooks must be address(0)).
    ///         Buy: exact output of baseAmount, paying at most min(quoteLimit, escrow). Sell: exact input of baseAmount,
    ///         receiving at least quoteLimit. The trader receives the output directly.
    function fillFromPool(uint256 id, Tranche calldata t, bytes32[] calldata proof, SheliumPoolKey calldata key) external nonReentrant {
        uint256 reasons = _check(id, t, proof, msg.sender, ROUTE_POOL, 0) | _keyReasons(key);
        if (reasons != 0) revert Refused(reasons);
        Order storage o = _orders[id];
        bytes32 lf = _markFilled(o, t);

        _swapOrder = id;
        bytes memory out = ISheliumPoolManager(POOL_MANAGER).unlock(abi.encode(key, t.baseAmount, t.quoteLimit, o.side, o.escrow));
        _swapOrder = 0;
        uint256 quoteAmount = abi.decode(out, (uint256));

        bool isBuy = o.side == SIDE_BUY;
        uint256 escrowLeft = _book(o, t.baseAmount, quoteAmount, isBuy ? quoteAmount : t.baseAmount);
        if (isBuy) _push(BASE, o.trader, t.baseAmount);
        else _push(QUOTE, o.trader, quoteAmount);
        emit Filled(id, t.index, msg.sender, ROUTE_POOL, t.baseAmount, quoteAmount, t.quoteLimit, t.salt, lf, escrowLeft);
    }

    /// @dev PoolManager callback. Runs the swap and settles it. Returns the QUOTE amount paid (buy) or received (sell).
    ///      On return the book holds the output (BASE for a buy, QUOTE for a sell); fillFromPool forwards it to the trader.
    function unlockCallback(bytes calldata data) external returns (bytes memory) {
        if (msg.sender != POOL_MANAGER || _swapOrder == 0) revert OnlyPoolManager();
        (SheliumPoolKey memory key, uint256 baseAmount, uint256 quoteLimit, uint8 side, uint256 escrow) =
            abi.decode(data, (SheliumPoolKey, uint256, uint256, uint8, uint256));

        bool baseIs0 = key.currency0 != QUOTE;
        address baseCurrency = baseIs0 ? key.currency0 : key.currency1;
        bool isBuy = side == SIDE_BUY;
        // Buy: QUOTE in, base out (exact output). Sell: base in (exact input), QUOTE out.
        bool zeroForOne = isBuy ? !baseIs0 : baseIs0;
        int256 specified = isBuy ? int256(baseAmount) : -int256(baseAmount);
        int256 delta = ISheliumPoolManager(POOL_MANAGER).swap(
            key,
            SheliumSwapParams({zeroForOne: zeroForOne, amountSpecified: specified, sqrtPriceLimitX96: zeroForOne ? MIN_SQRT_PRICE_PLUS_ONE : MAX_SQRT_PRICE_MINUS_ONE}),
            ""
        );
        int128 d0 = int128(delta >> 128);
        int128 d1 = int128(delta);
        int128 dBase = baseIs0 ? d0 : d1;
        int128 dQuote = baseIs0 ? d1 : d0;

        uint256 quoteAmount;
        if (isBuy) {
            // Exactly baseAmount out, at most the limit (and the escrow) in.
            if (dBase < 0 || uint256(uint128(dBase)) != baseAmount || dQuote > 0) revert PoolDelta();
            quoteAmount = uint256(uint128(-dQuote));
            uint256 cap = quoteLimit < escrow ? quoteLimit : escrow;
            if (quoteAmount > cap) revert Refused(R_PRICE);
            _settleErc20(QUOTE, quoteAmount);
            ISheliumPoolManager(POOL_MANAGER).take(baseCurrency, address(this), baseAmount);
            if (baseCurrency == address(0)) ISheliumWrappedNative(BASE).deposit{value: baseAmount}();
        } else {
            // Exactly baseAmount in, at least the limit out.
            if (dBase > 0 || uint256(uint128(-dBase)) != baseAmount || dQuote < 0) revert PoolDelta();
            quoteAmount = uint256(uint128(dQuote));
            if (quoteAmount < quoteLimit) revert Refused(R_PRICE);
            if (baseCurrency == address(0)) {
                ISheliumWrappedNative(BASE).withdraw(baseAmount);
                ISheliumPoolManager(POOL_MANAGER).settle{value: baseAmount}();
            } else {
                _settleErc20(BASE, baseAmount);
            }
            ISheliumPoolManager(POOL_MANAGER).take(QUOTE, address(this), quoteAmount);
        }
        return abi.encode(quoteAmount);
    }

    function _settleErc20(address token, uint256 amount) internal {
        ISheliumPoolManager(POOL_MANAGER).sync(token);
        _push(token, POOL_MANAGER, amount);
        ISheliumPoolManager(POOL_MANAGER).settle();
    }

    /// @dev Effects of a fill on the order: counters, escrow and the owed totals. Returns the escrow left.
    function _book(Order storage o, uint256 baseAmount, uint256 quoteAmount, uint256 escrowUsed) internal returns (uint256) {
        if (escrowUsed > o.escrow) revert Refused(R_ESCROW);
        o.escrow -= uint128(escrowUsed);
        if (o.side == SIDE_BUY) owedQuote -= escrowUsed;
        else owedBase -= escrowUsed;
        o.baseFilled += uint128(baseAmount);
        o.quoteFilled += uint128(quoteAmount);
        o.fills += 1;
        return o.escrow;
    }

    function _markFilled(Order storage o, Tranche calldata t) internal returns (bytes32 lf) {
        o.filledMask |= uint64(1) << uint64(t.index);
        lf = SheliumTrancheMath.leaf(t.index, t.baseAmount, t.quoteLimit, t.salt);
    }

    // ---------------------------------------------------------------- checks

    function _keyReasons(SheliumPoolKey calldata key) internal view returns (uint256 r) {
        if (POOL_MANAGER == address(0)) return R_POOL_OFF;
        if (key.hooks != address(0)) r |= R_POOL_KEY;
        // One side must be QUOTE, the other BASE (or the native coin when BASE wraps it), in v4 order (currency0 < currency1).
        address other;
        if (key.currency0 == QUOTE) other = key.currency1;
        else if (key.currency1 == QUOTE) other = key.currency0;
        else return r | R_POOL_KEY;
        if (!(other == BASE || (other == address(0) && BASE_IS_WRAPPED_NATIVE))) r |= R_POOL_KEY;
        if (uint160(key.currency0) >= uint160(key.currency1)) r |= R_POOL_KEY;
    }

    function _check(uint256 id, Tranche calldata t, bytes32[] calldata proof, address caller, uint8 route, uint256 quoteAmount)
        internal
        view
        returns (uint256 r)
    {
        Order storage o = _orders[id];
        if (o.trader == address(0)) return R_NO_ORDER;
        if (o.status != STATUS_OPEN) r |= R_NOT_OPEN;
        if (block.timestamp > o.expiry) r |= R_EXPIRED;
        if (route == ROUTE_MATCHER) {
            if (o.matcher == address(0)) r |= R_NO_MATCHER;
            else if (caller != o.matcher) r |= R_NOT_ALLOWED;
        } else if (caller != o.trader && (o.matcher == address(0) || caller != o.matcher)) {
            r |= R_NOT_ALLOWED;
        }
        if (t.index >= MAX_SLOTS) return r | R_INDEX;
        if (o.filledMask & (uint64(1) << uint64(t.index)) != 0) r |= R_FILLED;
        if (t.baseAmount == 0) r |= R_PADDING;
        if (SheliumTrancheMath.rootOf(SheliumTrancheMath.leaf(t.index, t.baseAmount, t.quoteLimit, t.salt), proof) != o.root) r |= R_PROOF;
        bool isBuy = o.side == SIDE_BUY;
        if (route == ROUTE_MATCHER && !SheliumTrancheMath.priceHolds(isBuy, quoteAmount, t.quoteLimit)) r |= R_PRICE;
        if (route == ROUTE_MATCHER && isBuy && quoteAmount > o.escrow) r |= R_ESCROW;
        if (!isBuy && t.baseAmount > o.escrow) r |= R_ESCROW;
        if (t.baseAmount > type(uint128).max || t.quoteLimit > type(uint128).max) r |= R_PADDING;
    }

    /// @notice Every reason a fill would be refused right now (0 = it passes these checks). `route` is ROUTE_POOL or
    ///         ROUTE_MATCHER; `quoteAmount` is the matcher's price for a matcher fill (ignored for the pool route, whose price
    ///         is only known when the swap runs). Reverting transactions leave no log, so the site shows these bits first.
    function checkFill(uint256 id, Tranche calldata t, bytes32[] calldata proof, address caller, uint8 route, uint256 quoteAmount)
        external
        view
        returns (uint256)
    {
        return _check(id, t, proof, caller, route, quoteAmount);
    }

    /// @notice Pool-key reasons (R_POOL_OFF, R_POOL_KEY) for a fillFromPool.
    function checkPoolKey(SheliumPoolKey calldata key) external view returns (uint256) {
        return _keyReasons(key);
    }

    /// @notice True when (index, baseAmount, quoteLimit, salt) with `proof` belongs to the order's root.
    function verifyTranche(uint256 id, Tranche calldata t, bytes32[] calldata proof) external view returns (bool) {
        bytes32 root = _orders[id].root;
        return root != bytes32(0) && SheliumTrancheMath.rootOf(SheliumTrancheMath.leaf(t.index, t.baseAmount, t.quoteLimit, t.salt), proof) == root;
    }

    /// @notice Leaf hash of a slot (lets any client check its own hashing against the contract).
    function leafOf(uint256 index, uint256 baseAmount, uint256 quoteLimit, bytes32 salt) external pure returns (bytes32) {
        return SheliumTrancheMath.leaf(index, baseAmount, quoteLimit, salt);
    }

    // ---------------------------------------------------------------- views

    function orderOf(uint256 id) external view returns (Order memory) {
        return _orders[id];
    }

    function isFilled(uint256 id, uint256 index) external view returns (bool) {
        return index < MAX_SLOTS && _orders[id].filledMask & (uint64(1) << uint64(index)) != 0;
    }

    /// @notice What the book holds against what it owes to open orders, per token.
    function heldVsOwed() external view returns (uint256 quoteHeld, uint256 quoteOwed, uint256 baseHeld, uint256 baseOwed) {
        return (ISheliumERC20(QUOTE).balanceOf(address(this)), owedQuote, ISheliumERC20(BASE).balanceOf(address(this)), owedBase);
    }

    // ---------------------------------------------------------------- token transfers

    function _pull(address token, address from, address to, uint256 amount) internal {
        (bool ok, bytes memory ret) = token.call(abi.encodeWithSelector(0x23b872dd, from, to, amount));
        if (!ok || (ret.length != 0 && !abi.decode(ret, (bool))) || token.code.length == 0) revert TransferFailed();
    }

    function _push(address token, address to, uint256 amount) internal {
        (bool ok, bytes memory ret) = token.call(abi.encodeWithSelector(0xa9059cbb, to, amount));
        if (!ok || (ret.length != 0 && !abi.decode(ret, (bool))) || token.code.length == 0) revert TransferFailed();
    }

    /// @dev Matcher delivery straight to the trader; the trader must receive exactly `amount`.
    function _deliverMeasured(address token, address from, address to, uint256 amount) internal {
        uint256 before = ISheliumERC20(token).balanceOf(to);
        _pull(token, from, to, amount);
        if (ISheliumERC20(token).balanceOf(to) - before != amount) revert FeeOnTransfer();
    }
}
