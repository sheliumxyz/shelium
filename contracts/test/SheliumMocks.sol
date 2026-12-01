// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {SheliumPoolKey, SheliumSwapParams} from "../src/SheliumSealBook.sol";

/// Plain ERC-20 for tests (returns true).
contract SheliumTestToken {
    string public name;
    string public symbol;
    uint8 public decimals;
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    constructor(string memory n, string memory s, uint8 d) {
        name = n;
        symbol = s;
        decimals = d;
    }

    function mint(address to, uint256 a) external {
        balanceOf[to] += a;
        totalSupply += a;
    }

    function approve(address s, uint256 a) external returns (bool) {
        allowance[msg.sender][s] = a;
        return true;
    }

    function transfer(address to, uint256 a) external virtual returns (bool) {
        _move(msg.sender, to, a);
        return true;
    }

    function transferFrom(address f, address to, uint256 a) external virtual returns (bool) {
        uint256 al = allowance[f][msg.sender];
        require(al >= a, "allowance");
        if (al != type(uint256).max) allowance[f][msg.sender] = al - a;
        _move(f, to, a);
        return true;
    }

    function _move(address f, address to, uint256 a) internal virtual {
        require(balanceOf[f] >= a, "balance");
        balanceOf[f] -= a;
        balanceOf[to] += a;
    }
}

/// USDT-style: transfer functions return nothing.
contract SheliumNoReturnToken {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    function mint(address to, uint256 a) external {
        balanceOf[to] += a;
    }

    function approve(address s, uint256 a) external {
        allowance[msg.sender][s] = a;
    }

    function transfer(address to, uint256 a) external {
        require(balanceOf[msg.sender] >= a);
        balanceOf[msg.sender] -= a;
        balanceOf[to] += a;
    }

    function transferFrom(address f, address to, uint256 a) external {
        require(allowance[f][msg.sender] >= a && balanceOf[f] >= a);
        allowance[f][msg.sender] -= a;
        balanceOf[f] -= a;
        balanceOf[to] += a;
    }
}

/// Takes 1% of every transfer.
contract SheliumFeeToken is SheliumTestToken {
    constructor() SheliumTestToken("Fee", "FEE", 18) {}

    function _move(address f, address to, uint256 a) internal override {
        require(balanceOf[f] >= a, "balance");
        uint256 fee = a / 100;
        balanceOf[f] -= a;
        balanceOf[to] += a - fee;
        totalSupply -= fee;
    }
}

/// Returns false instead of reverting.
contract SheliumFalseToken is SheliumTestToken {
    constructor() SheliumTestToken("False", "FALSE", 18) {}

    function transfer(address, uint256) external pure override returns (bool) {
        return false;
    }

    function transferFrom(address, address, uint256) external pure override returns (bool) {
        return false;
    }
}

/// Calls back into a target during transfers (reentrancy probe).
contract SheliumReentrantToken is SheliumTestToken {
    address public target;
    bytes public payload;
    bool public armed;
    bool public lastOk;

    constructor() SheliumTestToken("Re", "RE", 18) {}

    function arm(address t, bytes calldata p) external {
        target = t;
        payload = p;
        armed = true;
    }

    function _move(address f, address to, uint256 a) internal override {
        super._move(f, to, a);
        if (armed) {
            armed = false;
            (lastOk,) = target.call(payload);
        }
    }
}

/// WHYPE-like wrapped native.
contract SheliumTestWrapped is SheliumTestToken {
    constructor() SheliumTestToken("Wrapped HYPE", "WHYPE", 18) {}

    function deposit() external payable {
        balanceOf[msg.sender] += msg.value;
        totalSupply += msg.value;
    }

    function withdraw(uint256 a) external {
        require(balanceOf[msg.sender] >= a, "balance");
        balanceOf[msg.sender] -= a;
        totalSupply -= a;
        (bool ok,) = msg.sender.call{value: a}("");
        require(ok, "native");
    }

    receive() external payable {}
}

interface ISheliumUnlockCallback {
    function unlockCallback(bytes calldata data) external returns (bytes memory);
}

interface ISheliumBalance {
    function balanceOf(address) external view returns (uint256);
    function transfer(address, uint256) external returns (bool);
}

/// Minimal v4-style PoolManager with a constant price: `priceE18` = QUOTE units per 1e18 base units. Tracks deltas
/// like the real one: everything owed must be settled and everything credited taken before unlock returns.
contract SheliumMockPoolManager {
    uint256 public priceE18;
    /// Extra quote the pool demands on a buy (or withholds on a sell), to test the price checks.
    uint256 public skew;
    /// When true the pool under-delivers base on exact output (hostile pool).
    bool public shortDeliver;
    mapping(address => int256) public delta;
    uint256 public unsettled;
    bool internal unlocked;
    address internal syncedCurrency;
    uint256 internal syncedBalance;

    constructor(uint256 p) {
        priceE18 = p;
    }

    receive() external payable {}

    function setPrice(uint256 p) external {
        priceE18 = p;
    }

    function setSkew(uint256 s) external {
        skew = s;
    }

    function setShort(bool v) external {
        shortDeliver = v;
    }

    function unlock(bytes calldata data) external returns (bytes memory r) {
        require(!unlocked, "locked");
        unlocked = true;
        r = ISheliumUnlockCallback(msg.sender).unlockCallback(data);
        require(unsettled == 0, "CurrencyNotSettled");
        unlocked = false;
    }

    function _acct(address c, int256 d) internal {
        int256 before = delta[c];
        int256 after_ = before + d;
        if (before == 0 && after_ != 0) unsettled++;
        else if (before != 0 && after_ == 0) unsettled--;
        delta[c] = after_;
    }

    function swap(SheliumPoolKey memory key, SheliumSwapParams memory p, bytes calldata) external returns (int256) {
        require(unlocked, "not unlocked");
        // In this mock, the non-quote side is "base"; QUOTE is whichever currency is not the base. The test sets the quote
        // currency as the one with 6 decimals semantics by convention: quote = the currency that is not address(0) and not wrapped.
        // Simpler: price applies as quote = base * price / 1e18, with "base" = the currency on the zeroForOne input side for a sell.
        int128 a0;
        int128 a1;
        bool exactOut = p.amountSpecified > 0;
        uint256 amt = uint256(exactOut ? p.amountSpecified : -p.amountSpecified);
        // Convention for tests: currency0 is base when baseIs0 (native/whype vs quote) -> decided by the caller's direction.
        // zeroForOne = currency0 in, currency1 out.
        address quoteCur = _quoteOf(key);
        bool baseIs0 = key.currency1 == quoteCur;
        if (exactOut) {
            // Output is base (buy): input quote = amt * price / 1e18 + skew, rounded up.
            uint256 qin = (amt * priceE18 + 1e18 - 1) / 1e18 + skew;
            uint256 out = shortDeliver ? amt - 1 : amt;
            if (baseIs0) {
                a0 = int128(int256(out));
                a1 = -int128(int256(qin));
            } else {
                a1 = int128(int256(out));
                a0 = -int128(int256(qin));
            }
        } else {
            // Input is base (sell): output quote = amt * price / 1e18 - skew.
            uint256 qout = (amt * priceE18) / 1e18;
            qout = qout > skew ? qout - skew : 0;
            if (baseIs0) {
                a0 = -int128(int256(amt));
                a1 = int128(int256(qout));
            } else {
                a1 = -int128(int256(amt));
                a0 = int128(int256(qout));
            }
        }
        _acct(key.currency0, a0);
        _acct(key.currency1, a1);
        return (int256(a0) << 128) | int256(uint256(uint128(a1)));
    }

    address public quoteToken;

    function setQuote(address q) external {
        quoteToken = q;
    }

    function _quoteOf(SheliumPoolKey memory key) internal view returns (address) {
        return key.currency0 == quoteToken ? key.currency0 : key.currency1;
    }

    function sync(address c) external {
        syncedCurrency = c;
        syncedBalance = c == address(0) ? 0 : ISheliumBalance(c).balanceOf(address(this));
    }

    function settle() external payable returns (uint256 paid) {
        if (msg.value > 0) {
            paid = msg.value;
            _acct(address(0), int256(paid));
        } else {
            paid = ISheliumBalance(syncedCurrency).balanceOf(address(this)) - syncedBalance;
            _acct(syncedCurrency, int256(paid));
            syncedCurrency = address(0);
        }
    }

    function take(address c, address to, uint256 amount) external {
        _acct(c, -int256(amount));
        if (c == address(0)) {
            (bool ok,) = to.call{value: amount}("");
            require(ok, "native");
        } else {
            require(ISheliumBalance(c).transfer(to, amount), "take");
        }
    }
}
