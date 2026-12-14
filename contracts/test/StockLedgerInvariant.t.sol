// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {StockLedgerBook} from "../src/StockLedgerBook.sol";
import {MockStockToken, MockFactory, MockFeed} from "./Mocks.sol";

/// Random callers mint, burn, move blocks and record; the book must stay consistent with the tokens.
contract LedgerHandler is Test {
    StockLedgerBook public book;
    MockStockToken[3] public tokens;
    uint256 public calls;
    mapping(address => uint256) public recordedSupply;
    mapping(address => uint256) public writes;

    constructor(StockLedgerBook b, MockStockToken[3] memory t) {
        book = b;
        tokens = t;
    }

    function mint(uint256 i, uint256 amount) external {
        tokens[i % 3].mint(address(this), bound(amount, 0, 1e27));
    }

    function burn(uint256 i, uint256 amount) external {
        MockStockToken t = tokens[i % 3];
        t.burn(address(this), bound(amount, 0, t.balanceOf(address(this))));
    }

    function roll(uint256 blocks) external {
        vm.roll(block.number + bound(blocks, 1, 60_000));
        vm.warp(block.timestamp + 1);
    }

    function record(uint256 i) external {
        address t = address(tokens[i % 3]);
        if (block.number < book.nextRecordBlock(t)) return;
        book.record(t);
        recordedSupply[t] = tokens[i % 3].totalSupply();
        ++writes[t];
        ++calls;
    }

    function recordAll() external {
        address[] memory list = new address[](3);
        for (uint256 k; k < 3; ++k) list[k] = address(tokens[k]);
        for (uint256 k; k < 3; ++k) {
            if (block.number >= book.nextRecordBlock(list[k])) {
                recordedSupply[list[k]] = tokens[k].totalSupply();
                ++writes[list[k]];
                ++calls;
            }
        }
        book.recordMany(list);
    }
}

contract StockLedgerInvariantTest is Test {
    StockLedgerBook book;
    LedgerHandler handler;
    MockStockToken[3] tokens;

    function setUp() public {
        vm.roll(10_000);
        MockFactory factory = new MockFactory();
        string[3] memory syms = ["NVDA", "AAPL", "TSLA"];
        for (uint256 i; i < 3; ++i) {
            tokens[i] = new MockStockToken();
            tokens[i].init(bytes32(i + 1), syms[i]);
            factory.list(bytes32(i + 1), address(tokens[i]));
        }
        MockFeed feed = new MockFeed();
        feed.setDescription("ETH / USD");
        feed.setAnswer(3000e8, block.timestamp);
        book = new StockLedgerBook(address(factory), address(tokens[0]), address(feed), 30_000);
        handler = new LedgerHandler(book, tokens);
        targetContract(address(handler));
    }

    function invariant_countsAddUp() public view {
        uint256 sum;
        for (uint256 i; i < 3; ++i) {
            (,,, uint256 c) = book.lastOf(address(tokens[i]));
            assertEq(c, handler.writes(address(tokens[i])));
            sum += c;
        }
        assertEq(book.totalRecords(), sum);
        assertEq(book.totalRecords(), handler.calls());
    }

    function invariant_lastReadingMatchesTokenAtThatTime() public view {
        for (uint256 i; i < 3; ++i) {
            (uint256 s, uint256 b,,) = book.lastOf(address(tokens[i]));
            if (b == 0) continue;
            assertEq(s, handler.recordedSupply(address(tokens[i])));
            assertLe(b, block.number);
        }
    }

    function invariant_tokenListHasNoRepeats() public view {
        address[] memory page = book.tokenPage(0, 10);
        assertLe(page.length, 3);
        for (uint256 i; i < page.length; ++i) {
            for (uint256 j = i + 1; j < page.length; ++j) assertTrue(page[i] != page[j]);
        }
    }

    function invariant_holdsNothing() public view {
        assertEq(address(book).balance, 0);
    }
}
