// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test, Vm} from "forge-std/Test.sol";
import {StockLedgerBook} from "../src/StockLedgerBook.sol";

interface IRhToken {
    function totalSupply() external view returns (uint256);
    function balanceOf(address) external view returns (uint256);
    function mint(address to, uint256 amount) external;
    function burn(address from, uint256 amount) external;
}

/// Runs against a Robinhood Chain mainnet fork:
///   node scripts/rpc-relay.mjs 7201 &   (or any relay port)
///   forge test --fork-url http://127.0.0.1:7201 --evm-version cancun --match-contract Fork
/// Every address below was read on chain on 14 Dec 2026 (referensi/REVIEW.txt).
contract StockLedgerForkTest is Test {
    address constant FACTORY = 0x4783C67b63dE2B358Ac5951a7D41F47A38F3C046;
    address constant AAPL = 0xaF3D76f1834A1d425780943C99Ea8A608f8a93f9;
    address constant NVDA = 0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC;
    address constant DELL = 0x941AE714EC6D8130c7B75d67160Ca08f1e7d11Dd;
    address constant ETH_USD = 0x78F3556b67E17Df817D51Ef5a990cDaF09E8d3A9;
    address constant NVDA_USD = 0x379EC4f7C378F34a1B47E4F3cbeBCbAC3E8E9F15; // "RHNVDA / USD"
    address constant NVDA_247 = 0x321A36e441DfBadA01Aa6f9884F14a344E133D1F; // "Robinhood NVDA (24/7)"
    address constant AAPL_USD = 0x6B22A786bAa607d76728168703a39Ea9C99f2cD0; // "Robinhood AAPL / USD"
    address constant DELL_USD = 0x1C6c8cADBe02E19129c39dDB92281cE4c0bf206b; // "Robinhood DELL-USD"
    address constant LOOK_ALIKE = 0xA0f54F4DE786c0210F08478fc6c15aB57Da0d9A7; // reports symbol NVDA, not Robinhood's
    // Senders of real NVDA mint / burn transactions (tx 0x3ef003e1…, 0x8ebf0101…).
    address constant MINTER = 0x050fDd80c8841E51ac84B8515fE9A5CE0D84b2cf;
    address constant BURNER = 0x6E40B50A40C1db42A85a0E8fe8FF7d9CbFc2D8C1;

    bytes32 constant TRANSFER = keccak256("Transfer(address,address,uint256)");
    StockLedgerBook book;

    function setUp() public {
        if (block.chainid != 4663) {
            vm.skip(true);
            return;
        }
        book = new StockLedgerBook(FACTORY, AAPL, ETH_USD, 30_000);
    }

    function test_fork_referencesRead() public view {
        assertEq(book.PROXY_CODEHASH(), 0x6c1fdd40002dcb440c7fff6a84171404d279ccb057803b65826f7546acd65630);
        assertEq(book.FEED_OWNER(), 0xeE27D5Ae494300902D90454e8630A3F1C68c9C52);
        assertEq(book.officialReason(NVDA), 0);
        assertEq(book.officialReason(DELL), 0);
        assertEq(book.officialReason(LOOK_ALIKE), 1);
        assertEq(book.officialReason(ETH_USD), 1);
    }

    function test_fork_recordRealToken() public {
        book.record(NVDA);
        (uint256 s, uint256 b,, uint256 c) = book.lastOf(NVDA);
        assertEq(s, IRhToken(NVDA).totalSupply());
        assertEq(b, block.number);
        assertEq(c, 1);
        vm.expectRevert(abi.encodeWithSelector(StockLedgerBook.NotOfficial.selector, LOOK_ALIKE, 1));
        book.record(LOOK_ALIKE);
    }

    function test_fork_bindRealFeeds() public {
        book.bindFeed(NVDA, NVDA_USD);
        book.bindFeed(AAPL, AAPL_USD);
        book.bindFeed(DELL, DELL_USD);
        assertEq(book.feedReason(NVDA, NVDA_247), 4);
        assertEq(book.feedReason(AAPL, NVDA_USD), 4);
        vm.recordLogs();
        book.record(NVDA);
        Vm.Log[] memory logs = vm.getRecordedLogs();
        (, int256 answer, uint256 at,,,,) = abi.decode(logs[0].data, (uint256, int256, uint256, uint256, uint256, uint256, uint256));
        assertGt(answer, 0);
        assertGt(at, 0);
    }

    /// Real token, real roles (impersonated on the fork): mint to the book, burn from the book, and reconcile the readings
    /// with the Transfer events in between.
    function test_fork_mintToBookBurnFromBookReconciles() public {
        book.record(NVDA);
        (uint256 s0,,,) = book.lastOf(NVDA);
        vm.recordLogs();
        vm.prank(MINTER);
        IRhToken(NVDA).mint(address(book), 7e18);
        vm.prank(BURNER);
        IRhToken(NVDA).burn(address(book), 3e18);
        Vm.Log[] memory logs = vm.getRecordedLogs();
        int256 net;
        for (uint256 i; i < logs.length; ++i) {
            if (logs[i].emitter != NVDA || logs[i].topics[0] != TRANSFER) continue;
            uint256 v = abi.decode(logs[i].data, (uint256));
            if (logs[i].topics[1] == bytes32(0)) net += int256(v);
            if (logs[i].topics[2] == bytes32(0)) net -= int256(v);
        }
        assertEq(net, 4e18);
        assertEq(IRhToken(NVDA).balanceOf(address(book)), 4e18);
        vm.roll(block.number + 30_000);
        book.record(NVDA);
        (uint256 s1,,,) = book.lastOf(NVDA);
        assertEq(int256(s1) - int256(s0), net);
    }

    function test_fork_recordManyBatch() public {
        address[] memory list = new address[](3);
        list[0] = NVDA;
        list[1] = AAPL;
        list[2] = DELL;
        assertEq(book.recordMany(list), 3);
        assertEq(book.tokenCount(), 3);
    }
}
