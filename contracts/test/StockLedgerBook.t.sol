// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test, Vm} from "forge-std/Test.sol";
import {StockLedgerBook} from "../src/StockLedgerBook.sol";
import {MockStockToken, OtherToken, MockFactory, MockFeed, FakeFeed, GasBombSymbol} from "./Mocks.sol";

contract StockLedgerBookTest is Test {
    StockLedgerBook book;
    MockFactory factory;
    MockStockToken nvda;
    MockStockToken aapl;
    MockFeed ethFeed;
    MockFeed nvdaFeed;
    address chainlinkOwner = address(0xC11);
    uint64 constant GAP = 30_000;

    bytes32 constant TRANSFER = keccak256("Transfer(address,address,uint256)");

    function setUp() public {
        vm.roll(1_000_000);
        vm.warp(1_800_000_000);
        factory = new MockFactory();
        nvda = _official(bytes32(uint256(1)), "NVDA");
        aapl = _official(bytes32(uint256(2)), "AAPL");
        ethFeed = _feed("ETH / USD", 3000e8);
        nvdaFeed = _feed("RHNVDA / USD", 128e8);
        book = new StockLedgerBook(address(factory), address(nvda), address(ethFeed), GAP);
        nvda.mint(address(0xA1), 1000e18);
        aapl.mint(address(0xA1), 500e18);
    }

    function _official(bytes32 uid, string memory sym) internal returns (MockStockToken t) {
        t = new MockStockToken();
        t.init(uid, sym);
        factory.list(uid, address(t));
    }

    function _feed(string memory desc, int256 answer) internal returns (MockFeed f) {
        f = new MockFeed();
        f.setDescription(desc);
        f.setAnswer(answer, block.timestamp);
        f.setOwner(chainlinkOwner);
    }

    // ------------------------------------------------------------ constructor

    function test_constructor_readsReferences() public view {
        assertEq(book.FACTORY(), address(factory));
        assertEq(book.PROXY_CODEHASH(), address(nvda).codehash);
        assertEq(book.FEED_CODEHASH(), address(ethFeed).codehash);
        assertEq(book.FEED_OWNER(), chainlinkOwner);
        assertEq(book.MIN_GAP(), GAP);
    }

    function test_constructor_rejectsBadReferences() public {
        vm.expectRevert(abi.encodeWithSelector(StockLedgerBook.BadReference.selector, 1));
        new StockLedgerBook(address(0xdead), address(nvda), address(ethFeed), GAP);
        vm.expectRevert(abi.encodeWithSelector(StockLedgerBook.BadReference.selector, 2));
        new StockLedgerBook(address(factory), address(nvda), address(ethFeed), 0);
        MockStockToken unlisted = new MockStockToken();
        unlisted.init(bytes32(uint256(99)), "ZZZ");
        vm.expectRevert(abi.encodeWithSelector(StockLedgerBook.BadReference.selector, 3));
        new StockLedgerBook(address(factory), address(unlisted), address(ethFeed), GAP);
        vm.expectRevert(abi.encodeWithSelector(StockLedgerBook.BadReference.selector, 4));
        new StockLedgerBook(address(factory), address(nvda), address(0xbeef), GAP);
    }

    // ------------------------------------------------------------ record

    function test_record_emitsSupplyAndStoresLast() public {
        vm.recordLogs();
        vm.prank(address(0xB0B));
        book.record(address(nvda));
        Vm.Log[] memory logs = vm.getRecordedLogs();
        assertEq(logs.length, 1);
        assertEq(logs[0].topics[1], bytes32(uint256(uint160(address(nvda)))));
        assertEq(logs[0].topics[2], bytes32(uint256(uint160(address(0xB0B)))));
        (uint256 s, int256 a, uint256 u, uint256 b, uint256 m, uint256 ps, uint256 pb) =
            abi.decode(logs[0].data, (uint256, int256, uint256, uint256, uint256, uint256, uint256));
        assertEq(s, 1000e18);
        assertEq(a, 0); // no feed bound
        assertEq(u, 0);
        assertEq(b, block.number);
        assertEq(m, 1e18);
        assertEq(ps, 0);
        assertEq(pb, 0);
        (uint256 supply, uint256 blk, uint256 ts, uint256 count) = book.lastOf(address(nvda));
        assertEq(supply, 1000e18);
        assertEq(blk, block.number);
        assertEq(ts, block.timestamp);
        assertEq(count, 1);
        assertEq(book.tokenCount(), 1);
        assertEq(book.totalRecords(), 1);
    }

    function test_record_tooSoonThenAllowed() public {
        book.record(address(nvda));
        uint256 first = block.number;
        vm.roll(first + GAP - 1);
        vm.expectRevert(abi.encodeWithSelector(StockLedgerBook.TooSoon.selector, address(nvda), first + GAP));
        book.record(address(nvda));
        vm.roll(first + GAP);
        book.record(address(nvda));
        (,,, uint256 count) = book.lastOf(address(nvda));
        assertEq(count, 2);
        assertEq(book.tokenCount(), 1);
    }

    function test_record_secondCarriesPrevious() public {
        book.record(address(nvda));
        uint256 first = block.number;
        nvda.mint(address(0xA2), 25e18);
        vm.roll(first + GAP);
        vm.recordLogs();
        book.record(address(nvda));
        Vm.Log[] memory logs = vm.getRecordedLogs();
        (uint256 s,,,,, uint256 ps, uint256 pb) =
            abi.decode(logs[0].data, (uint256, int256, uint256, uint256, uint256, uint256, uint256));
        assertEq(s, 1025e18);
        assertEq(ps, 1000e18);
        assertEq(pb, first);
    }

    /// The brief's case: tokens minted to the book itself and burned from it change nothing in how it reads supply.
    function test_record_mintToBookAndBurnFromBook() public {
        book.record(address(nvda));
        uint256 first = block.number;
        nvda.mint(address(book), 40e18);
        vm.roll(first + GAP);
        book.record(address(nvda));
        (uint256 supply,,,) = book.lastOf(address(nvda));
        assertEq(supply, 1040e18);
        nvda.burn(address(book), 15e18);
        vm.roll(first + 2 * GAP);
        book.record(address(nvda));
        (supply,,,) = book.lastOf(address(nvda));
        assertEq(supply, 1025e18);
        assertEq(nvda.balanceOf(address(book)), 25e18);
    }

    function test_record_tokenWithoutFeed() public {
        (uint8 reason, uint256 supply, int256 answer, uint256 at,, uint256 next) = book.preview(address(aapl));
        assertEq(reason, 0);
        assertEq(supply, 500e18);
        assertEq(answer, 0);
        assertEq(at, 0);
        assertEq(next, 0);
        book.record(address(aapl));
        assertEq(book.feedOf(address(aapl)), address(0));
    }

    function test_record_withFeedAndFeedDown() public {
        book.bindFeed(address(nvda), address(nvdaFeed));
        vm.recordLogs();
        book.record(address(nvda));
        Vm.Log[] memory logs = vm.getRecordedLogs();
        (, int256 a, uint256 u,,,,) = abi.decode(logs[0].data, (uint256, int256, uint256, uint256, uint256, uint256, uint256));
        assertEq(a, 128e8);
        assertEq(u, block.timestamp);
        // a reverting feed never blocks a supply reading
        nvdaFeed.setReverts(true);
        vm.roll(block.number + GAP);
        vm.recordLogs();
        book.record(address(nvda));
        logs = vm.getRecordedLogs();
        (, a, u,,,,) = abi.decode(logs[0].data, (uint256, int256, uint256, uint256, uint256, uint256, uint256));
        assertEq(a, 0);
        assertEq(u, 0);
    }

    function test_record_multiplierIsReported() public {
        nvda.setMultiplier(8e18);
        vm.recordLogs();
        book.record(address(nvda));
        Vm.Log[] memory logs = vm.getRecordedLogs();
        (,,,, uint256 m,,) = abi.decode(logs[0].data, (uint256, int256, uint256, uint256, uint256, uint256, uint256));
        assertEq(m, 8e18);
    }

    // ------------------------------------------------------------ hostile: who is official

    function test_hostile_otherCodeRejected() public {
        OtherToken o = new OtherToken();
        o.setUid(bytes32(uint256(1)));
        vm.expectRevert(abi.encodeWithSelector(StockLedgerBook.NotOfficial.selector, address(o), 1));
        book.record(address(o));
        vm.expectRevert(abi.encodeWithSelector(StockLedgerBook.NotOfficial.selector, address(0x1234), 1));
        book.record(address(0x1234));
    }

    /// A copy with the official code and an official uid, but not the token the factory lists for that uid.
    function test_hostile_copyWithOfficialUidRejected() public {
        MockStockToken copy = new MockStockToken();
        copy.init(bytes32(uint256(1)), "NVDA");
        copy.mint(address(this), 1e30);
        assertEq(address(copy).codehash, address(nvda).codehash);
        assertEq(book.officialReason(address(copy)), 3);
        vm.expectRevert(abi.encodeWithSelector(StockLedgerBook.NotOfficial.selector, address(copy), 3));
        book.record(address(copy));
        vm.expectRevert(abi.encodeWithSelector(StockLedgerBook.NotOfficial.selector, address(copy), 3));
        book.bindFeed(address(copy), address(nvdaFeed));
    }

    function test_hostile_unlistedUidRejected() public {
        MockStockToken t = new MockStockToken();
        t.init(bytes32(uint256(77)), "X");
        assertEq(book.officialReason(address(t)), 3);
    }

    function test_recordMany_skipsAndCounts() public {
        OtherToken o = new OtherToken();
        address[] memory list = new address[](4);
        list[0] = address(nvda);
        list[1] = address(o);
        list[2] = address(aapl);
        list[3] = address(nvda); // second time in the same block: not due, skipped
        assertEq(book.recordMany(list), 2);
        assertEq(book.totalRecords(), 2);
        address[] memory page = book.tokenPage(0, 10);
        assertEq(page.length, 2);
        assertEq(page[0], address(nvda));
        assertEq(page[1], address(aapl));
        assertEq(book.tokenPage(5, 10).length, 0);
    }

    function test_recordMany_batchLimit() public {
        address[] memory list = new address[](65);
        vm.expectRevert(abi.encodeWithSelector(StockLedgerBook.BatchTooLarge.selector, 65));
        book.recordMany(list);
    }

    // ------------------------------------------------------------ feeds

    function test_bindFeed_acceptedForms() public {
        book.bindFeed(address(nvda), address(nvdaFeed));
        assertEq(book.feedOf(address(nvda)), address(nvdaFeed));
        MockFeed a = _feed("Robinhood AAPL / USD", 339e8);
        book.bindFeed(address(aapl), address(a));
        MockStockToken dell = _official(bytes32(uint256(3)), "DELL");
        dell.mint(address(1), 1);
        MockFeed d = _feed("Robinhood DELL-USD", 301e8);
        book.bindFeed(address(dell), address(d));
        assertEq(book.feedOf(address(dell)), address(d));
    }

    function test_bindFeed_rejections() public {
        MockFeed wrongSym = _feed("RHAAPL / USD", 1e8);
        vm.expectRevert(abi.encodeWithSelector(StockLedgerBook.BadFeed.selector, address(wrongSym), 4));
        book.bindFeed(address(nvda), address(wrongSym));
        MockFeed allHours = _feed("Robinhood NVDA (24/7)", 1e8);
        vm.expectRevert(abi.encodeWithSelector(StockLedgerBook.BadFeed.selector, address(allHours), 4));
        book.bindFeed(address(nvda), address(allHours));
        MockFeed lower = _feed("rhnvda / usd", 1e8);
        vm.expectRevert(abi.encodeWithSelector(StockLedgerBook.BadFeed.selector, address(lower), 4));
        book.bindFeed(address(nvda), address(lower));
        MockFeed stranger = _feed("RHNVDA / USD", 1e8);
        stranger.setOwner(address(0xBAD));
        vm.expectRevert(abi.encodeWithSelector(StockLedgerBook.BadFeed.selector, address(stranger), 2));
        book.bindFeed(address(nvda), address(stranger));
        MockFeed dec = _feed("RHNVDA / USD", 1e8);
        dec.setDecimals(18);
        vm.expectRevert(abi.encodeWithSelector(StockLedgerBook.BadFeed.selector, address(dec), 3));
        book.bindFeed(address(nvda), address(dec));
        MockFeed zero = _feed("RHNVDA / USD", 0);
        vm.expectRevert(abi.encodeWithSelector(StockLedgerBook.BadFeed.selector, address(zero), 5));
        book.bindFeed(address(nvda), address(zero));
        FakeFeed fake = new FakeFeed(chainlinkOwner, "RHNVDA / USD");
        vm.expectRevert(abi.encodeWithSelector(StockLedgerBook.BadFeed.selector, address(fake), 1));
        book.bindFeed(address(nvda), address(fake));
        GasBombSymbol bomb = new GasBombSymbol();
        assertEq(book.feedReason(address(bomb), address(nvdaFeed)), 6);
    }

    function test_bindFeed_replaceOnlyWhenQuiet() public {
        book.bindFeed(address(nvda), address(nvdaFeed));
        MockFeed second = _feed("Robinhood NVDA / USD", 129e8);
        vm.expectRevert(abi.encodeWithSelector(StockLedgerBook.BadFeed.selector, address(nvdaFeed), 9));
        book.bindFeed(address(nvda), address(nvdaFeed));
        vm.expectRevert(
            abi.encodeWithSelector(StockLedgerBook.FeedStillLive.selector, address(nvda), address(nvdaFeed), block.timestamp)
        );
        book.bindFeed(address(nvda), address(second));
        // the old feed goes quiet for STALE_AFTER: replaceable
        vm.warp(block.timestamp + 14 days);
        second.setAnswer(130e8, block.timestamp);
        vm.recordLogs();
        book.bindFeed(address(nvda), address(second));
        Vm.Log[] memory logs = vm.getRecordedLogs();
        assertEq(logs[0].topics[3], bytes32(uint256(uint160(address(nvdaFeed)))));
        assertEq(book.feedOf(address(nvda)), address(second));
        // a reverting bound feed is replaceable at once
        MockFeed third = _feed("RHNVDA / USD", 131e8);
        second.setReverts(true);
        book.bindFeed(address(nvda), address(third));
        assertEq(book.feedOf(address(nvda)), address(third));
    }

    function test_descriptionMatches_exact() public view {
        assertTrue(book.descriptionMatches("RHNVDA / USD", "NVDA"));
        assertFalse(book.descriptionMatches("RHNVDA / USD ", "NVDA"));
        assertFalse(book.descriptionMatches("RHNVDAX / USD", "NVDA"));
        assertFalse(book.descriptionMatches("RH / USD", ""));
        assertFalse(book.descriptionMatches("Robinhood NVDA (24/7)", "NVDA"));
    }

    // ------------------------------------------------------------ the reconciliation the site performs

    /// Sum of mint/burn Transfer events between two readings equals the difference of the recorded supplies.
    function testFuzz_eventsReconcileWithReadings(uint96[8] memory amounts, bool[8] memory isMint) public {
        book.record(address(nvda));
        (uint256 s0,,,) = book.lastOf(address(nvda));
        vm.recordLogs();
        int256 net;
        for (uint256 i; i < 8; ++i) {
            uint256 a = uint256(amounts[i]) % 1e24;
            if (isMint[i]) {
                nvda.mint(address(uint160(0x1000 + i)), a);
            } else {
                a = a % (nvda.balanceOf(address(0xA1)) + 1);
                nvda.burn(address(0xA1), a);
            }
        }
        Vm.Log[] memory logs = vm.getRecordedLogs();
        for (uint256 i; i < logs.length; ++i) {
            if (logs[i].topics[0] != TRANSFER) continue;
            uint256 v = abi.decode(logs[i].data, (uint256));
            if (logs[i].topics[1] == bytes32(0)) net += int256(v);
            if (logs[i].topics[2] == bytes32(0)) net -= int256(v);
        }
        vm.roll(block.number + GAP);
        book.record(address(nvda));
        (uint256 s1,,,) = book.lastOf(address(nvda));
        assertEq(int256(s1) - int256(s0), net);
    }

    /// A supply change without events shows up as a gap between the readings and the event sum (the site flags that day).
    function test_unexplainedSupplyChangeIsVisible() public {
        book.record(address(nvda));
        nvda.forceSupply(2000e18);
        vm.roll(block.number + GAP);
        book.record(address(nvda));
        (uint256 s1,,,) = book.lastOf(address(nvda));
        assertEq(s1, 2000e18); // no events: event sum 0, reading difference 1000e18
    }

    function testFuzz_gapRule(uint64 wait) public {
        book.record(address(nvda));
        uint256 first = block.number;
        wait = uint64(bound(wait, 0, 3 * GAP));
        vm.roll(first + wait);
        if (wait < GAP) {
            vm.expectRevert(abi.encodeWithSelector(StockLedgerBook.TooSoon.selector, address(nvda), first + GAP));
        }
        book.record(address(nvda));
    }

    function test_noValueAccepted() public {
        (bool ok,) = address(book).call{value: 1}("");
        assertFalse(ok);
    }
}
