// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

interface IStockToken {
    function uid() external view returns (bytes32);
    function totalSupply() external view returns (uint256);
    function uiMultiplier() external view returns (uint256);
    function symbol() external view returns (string memory);
}

interface IStockFactory {
    function tokenAddress(bytes32 uid) external view returns (address);
}

interface IFeed {
    function owner() external view returns (address);
    function decimals() external view returns (uint8);
    function description() external view returns (string memory);
    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80);
}

/// @title StockLedgerBook
/// @notice A public book of supply readings for Robinhood's official stock tokens on Robinhood Chain.
///
/// Anyone may call `record(token)`. The book reads the token's own `totalSupply()` (and its display multiplier and, when a
/// Chainlink feed is bound, the feed's latest answer) at that block and emits one `Supply` event. Between two readings of the
/// same token, the change in supply must equal the mints minus the burns the token itself emitted (ERC-20 `Transfer` from or
/// to the zero address); visitors rebuild that sum from the chain in their browser and compare.
///
/// What counts as an official stock token is decided by the chain, never by a name or ticker:
///   1. the token's runtime code hash equals the code hash of the reference token given at deploy (Robinhood's BeaconProxy,
///      which embeds Robinhood's beacon address in its code, so the same hash also means the same beacon);
///   2. Robinhood's token factory answers `tokenAddress(token.uid()) == token` (a copy of the proxy pointed at the same
///      beacon cannot pass this: the factory only lists tokens it deployed itself).
///
/// Feeds: `bindFeed(token, feed)` is permissionless. A feed is accepted only when it has the same runtime code hash and the
/// same `owner()` as the reference Chainlink proxy given at deploy (ETH / USD), reports 8 decimals, and its `description()`
/// is one of the three forms Chainlink uses on this chain for a Robinhood stock token: "RH<SYM> / USD",
/// "Robinhood <SYM> / USD" or "Robinhood <SYM>-USD", with <SYM> the token's own `symbol()`. A binding can be replaced only
/// when the bound feed has gone quiet (no answer for `STALE_AFTER` seconds, or its read fails) and the new one passes the
/// same checks. Nobody can unbind a working feed.
///
/// No owner, no admin, no fee, no pause, no upgrade, holds no tokens and no ETH.
contract StockLedgerBook {
    // ------------------------------------------------------------------ immutables (all fixed at deploy)

    /// Robinhood's stock-token factory: `tokenAddress(bytes32 uid)` names the token it deployed for a uid.
    address public immutable FACTORY;
    /// Runtime code hash of Robinhood's stock-token proxy, read from the reference token in the constructor.
    bytes32 public immutable PROXY_CODEHASH;
    /// Runtime code hash and owner of Chainlink's aggregator proxies on this chain, read from the reference feed.
    bytes32 public immutable FEED_CODEHASH;
    address public immutable FEED_OWNER;
    /// Minimum distance in blocks between two readings of the same token.
    uint64 public immutable MIN_GAP;
    /// A bound feed with no new answer for this many seconds may be replaced.
    uint64 public constant STALE_AFTER = 14 days;
    /// Largest batch accepted by `recordMany`.
    uint256 public constant MAX_BATCH = 64;

    // ------------------------------------------------------------------ storage

    struct Last {
        uint128 supply; // raw totalSupply() at the reading
        uint64 blockNumber; // block of the reading
        uint64 timestamp; // block timestamp of the reading
    }

    mapping(address token => Last) internal _last;
    mapping(address token => uint256) public recordCount;
    mapping(address token => address) public feedOf;
    /// Every token that has at least one reading, in order of its first reading.
    address[] internal _tokens;
    uint256 public totalRecords;

    // ------------------------------------------------------------------ events and errors

    /// One supply reading. `previousSupply`/`previousBlock` are the token's last reading (0 for the first), so a reader can
    /// pair readings without scanning. `feedAnswer`/`feedUpdatedAt` are 0 when no feed is bound or the read failed.
    event Supply(
        address indexed token,
        uint256 totalSupply,
        int256 feedAnswer,
        uint256 feedUpdatedAt,
        uint256 blockNumber,
        uint256 uiMultiplier,
        uint256 previousSupply,
        uint256 previousBlock,
        address indexed recorder
    );
    event FeedBound(address indexed token, address indexed feed, address indexed previousFeed, address by);

    error BadReference(uint8 reason);
    error NotOfficial(address token, uint8 reason);
    error TooSoon(address token, uint256 nextBlock);
    error BadFeed(address feed, uint8 reason);
    error FeedStillLive(address token, address feed, uint256 updatedAt);
    error BatchTooLarge(uint256 size);
    error SupplyTooLarge(address token);

    /// @param factory Robinhood's token factory.
    /// @param referenceToken any official stock token (its code hash becomes the proxy rule, and it must pass the factory check).
    /// @param referenceFeed any Chainlink aggregator proxy on this chain (ETH / USD), for the feed code hash and owner.
    /// @param minGap minimum blocks between two readings of one token.
    constructor(address factory, address referenceToken, address referenceFeed, uint64 minGap) {
        if (factory.code.length == 0) revert BadReference(1);
        if (minGap == 0) revert BadReference(2);
        FACTORY = factory;
        MIN_GAP = minGap;
        PROXY_CODEHASH = referenceToken.codehash;
        if (referenceToken.code.length == 0 || !_listedByFactory(referenceToken)) revert BadReference(3);
        (bool ok, address feedOwner) = _readAddress(referenceFeed, IFeed.owner.selector); // owner()
        if (!ok || feedOwner == address(0) || referenceFeed.code.length == 0) revert BadReference(4);
        FEED_CODEHASH = referenceFeed.codehash;
        FEED_OWNER = feedOwner;
    }

    // ------------------------------------------------------------------ writes (permissionless)

    /// Reads and records the token's supply now. Reverts if the token is not official or was read less than MIN_GAP blocks ago.
    function record(address token) external {
        uint8 reason = _officialReason(token);
        if (reason != 0) revert NotOfficial(token, reason);
        uint256 next = nextRecordBlock(token);
        if (block.number < next) revert TooSoon(token, next);
        _record(token);
    }

    /// Records every token in the list that is official and due; skips the rest without reverting. Returns how many were written.
    function recordMany(address[] calldata tokens) external returns (uint256 written) {
        if (tokens.length > MAX_BATCH) revert BatchTooLarge(tokens.length);
        for (uint256 i; i < tokens.length; ++i) {
            address token = tokens[i];
            if (block.number < nextRecordBlock(token)) continue;
            if (_officialReason(token) != 0) continue;
            _record(token);
            ++written;
        }
    }

    /// Binds a Chainlink feed to an official token (see the contract notes for the checks), or replaces a quiet one.
    function bindFeed(address token, address feed) external {
        uint8 reason = _officialReason(token);
        if (reason != 0) revert NotOfficial(token, reason);
        uint8 bad = feedReason(token, feed);
        if (bad != 0) revert BadFeed(feed, bad);
        address previous = feedOf[token];
        if (previous == feed) revert BadFeed(feed, 9);
        if (previous != address(0)) {
            (bool ok,, uint256 updatedAt) = _readFeed(previous);
            if (ok && updatedAt + STALE_AFTER > block.timestamp) revert FeedStillLive(token, previous, updatedAt);
        }
        feedOf[token] = feed;
        emit FeedBound(token, feed, previous, msg.sender);
    }

    // ------------------------------------------------------------------ views

    /// 0 = official; 1 = no code / wrong code hash; 2 = uid() unreadable; 3 = the factory does not list this token for its uid.
    function officialReason(address token) external view returns (uint8) {
        return _officialReason(token);
    }

    /// 0 = acceptable for this token; 1 = wrong code hash; 2 = wrong owner; 3 = decimals not 8; 4 = description does not
    /// name the token's symbol in an accepted form; 5 = latestRoundData unreadable or not positive; 6 = token symbol unreadable.
    function feedReason(address token, address feed) public view returns (uint8) {
        if (feed.code.length == 0 || feed.codehash != FEED_CODEHASH) return 1;
        (bool okOwner, address owner_) = _readAddress(feed, IFeed.owner.selector);
        if (!okOwner || owner_ != FEED_OWNER) return 2;
        (bool okDec, uint256 dec) = _readUint(feed, IFeed.decimals.selector); // decimals()
        if (!okDec || dec != 8) return 3;
        bytes memory sym = _readText(token, IStockToken.symbol.selector); // symbol()
        if (sym.length == 0) return 6;
        bytes memory desc = _readText(feed, IFeed.description.selector); // description()
        if (!descriptionMatches(desc, sym)) return 4;
        (bool okFeed, int256 answer,) = _readFeed(feed);
        if (!okFeed || answer <= 0) return 5;
        return 0;
    }

    /// True when `desc` is exactly "RH<sym> / USD", "Robinhood <sym> / USD" or "Robinhood <sym>-USD".
    function descriptionMatches(bytes memory desc, bytes memory sym) public pure returns (bool) {
        if (sym.length == 0) return false;
        return keccak256(desc) == keccak256(abi.encodePacked("RH", sym, " / USD"))
            || keccak256(desc) == keccak256(abi.encodePacked("Robinhood ", sym, " / USD"))
            || keccak256(desc) == keccak256(abi.encodePacked("Robinhood ", sym, "-USD"));
    }

    /// First block at which the token can be read again (0 if never read).
    function nextRecordBlock(address token) public view returns (uint256) {
        Last memory l = _last[token];
        return l.blockNumber == 0 ? 0 : uint256(l.blockNumber) + MIN_GAP;
    }

    function lastOf(address token) external view returns (uint256 supply, uint256 blockNumber, uint256 timestamp, uint256 count) {
        Last memory l = _last[token];
        return (l.supply, l.blockNumber, l.timestamp, recordCount[token]);
    }

    function tokenCount() external view returns (uint256) {
        return _tokens.length;
    }

    function tokenPage(uint256 start, uint256 count) external view returns (address[] memory out) {
        uint256 n = _tokens.length;
        if (start >= n) return out;
        uint256 end = start + count > n ? n : start + count;
        out = new address[](end - start);
        for (uint256 i = start; i < end; ++i) out[i - start] = _tokens[i];
    }

    /// The same reading `record` would make now, without writing (for a dry run in the browser).
    function preview(address token)
        external
        view
        returns (uint8 reason, uint256 supply, int256 feedAnswer, uint256 feedUpdatedAt, uint256 uiMultiplier, uint256 nextBlock)
    {
        reason = _officialReason(token);
        nextBlock = nextRecordBlock(token);
        if (reason != 0) return (reason, 0, 0, 0, 0, nextBlock);
        (, supply) = _readUint(token, IStockToken.totalSupply.selector);
        (, uiMultiplier) = _readUint(token, IStockToken.uiMultiplier.selector); // uiMultiplier()
        address feed = feedOf[token];
        if (feed != address(0)) {
            bool ok;
            (ok, feedAnswer, feedUpdatedAt) = _readFeed(feed);
            if (!ok) (feedAnswer, feedUpdatedAt) = (0, 0);
        }
    }

    // ------------------------------------------------------------------ internals

    function _record(address token) internal {
        (bool okSupply, uint256 supply) = _readUint(token, IStockToken.totalSupply.selector); // totalSupply()
        if (!okSupply) revert NotOfficial(token, 4);
        if (supply > type(uint128).max) revert SupplyTooLarge(token);
        (, uint256 multiplier) = _readUint(token, IStockToken.uiMultiplier.selector); // uiMultiplier(), 0 when absent
        int256 answer;
        uint256 updatedAt;
        address feed = feedOf[token];
        if (feed != address(0)) {
            bool ok;
            (ok, answer, updatedAt) = _readFeed(feed);
            if (!ok) (answer, updatedAt) = (0, 0);
        }
        Last memory prev = _last[token];
        if (prev.blockNumber == 0) _tokens.push(token);
        _last[token] = Last(uint128(supply), uint64(block.number), uint64(block.timestamp));
        unchecked {
            ++recordCount[token];
            ++totalRecords;
        }
        emit Supply(token, supply, answer, updatedAt, block.number, multiplier, prev.supply, prev.blockNumber, msg.sender);
    }

    function _officialReason(address token) internal view returns (uint8) {
        if (token.code.length == 0 || token.codehash != PROXY_CODEHASH) return 1;
        (bool ok, bytes memory ret) = token.staticcall{gas: 50_000}(abi.encodeWithSelector(IStockToken.uid.selector)); // uid()
        if (!ok || ret.length < 32) return 2;
        bytes32 uid = abi.decode(ret, (bytes32));
        (bool ok2, address listed) = _factoryAddress(uid);
        if (!ok2 || listed != token) return 3;
        return 0;
    }

    function _listedByFactory(address token) internal view returns (bool) {
        (bool ok, bytes memory ret) = token.staticcall{gas: 50_000}(abi.encodeWithSelector(IStockToken.uid.selector));
        if (!ok || ret.length < 32) return false;
        (bool ok2, address listed) = _factoryAddress(abi.decode(ret, (bytes32)));
        return ok2 && listed == token;
    }

    function _factoryAddress(bytes32 uid) internal view returns (bool ok, address out) {
        bytes memory ret;
        (ok, ret) = FACTORY.staticcall{gas: 80_000}(abi.encodeWithSelector(IStockFactory.tokenAddress.selector, uid)); // tokenAddress(bytes32)
        if (!ok || ret.length < 32) return (false, address(0));
        uint256 word = abi.decode(ret, (uint256));
        if (word >> 160 != 0) return (false, address(0));
        out = address(uint160(word));
    }

    function _readFeed(address feed) internal view returns (bool ok, int256 answer, uint256 updatedAt) {
        bytes memory ret;
        (ok, ret) = feed.staticcall{gas: 100_000}(abi.encodeWithSelector(IFeed.latestRoundData.selector)); // latestRoundData()
        if (!ok || ret.length < 160) return (false, 0, 0);
        (, answer,, updatedAt,) = abi.decode(ret, (uint80, int256, uint256, uint256, uint80));
    }

    function _readUint(address target, bytes4 selector) internal view returns (bool ok, uint256 value) {
        bytes memory ret;
        (ok, ret) = target.staticcall{gas: 60_000}(abi.encodeWithSelector(selector));
        if (!ok || ret.length < 32) return (false, 0);
        value = abi.decode(ret, (uint256));
    }

    function _readAddress(address target, bytes4 selector) internal view returns (bool ok, address value) {
        uint256 word;
        (ok, word) = _readUint(target, selector);
        if (!ok || word >> 160 != 0) return (false, address(0));
        value = address(uint160(word));
    }

    /// Reads a string return value; returns empty bytes when the call fails or the data is not a well-formed string.
    function _readText(address target, bytes4 selector) internal view returns (bytes memory out) {
        (bool ok, bytes memory ret) = target.staticcall{gas: 60_000}(abi.encodeWithSelector(selector));
        if (!ok || ret.length < 64) return out;
        uint256 offset;
        uint256 len;
        assembly {
            offset := mload(add(ret, 32))
        }
        if (offset > ret.length - 32) return out;
        assembly {
            len := mload(add(add(ret, 32), offset))
        }
        if (len > 64 || offset + 32 + len > ret.length) return out;
        out = new bytes(len);
        for (uint256 i; i < len; ++i) out[i] = ret[offset + 32 + i];
    }
}
