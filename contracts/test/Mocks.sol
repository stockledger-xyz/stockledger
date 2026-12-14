// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

/// Stand-in for Robinhood's stock-token proxy: everything lives in storage, so every instance has the same runtime code hash.
contract MockStockToken {
    bytes32 public uid;
    string public symbol;
    uint256 public totalSupply;
    uint256 public uiMultiplier = 1e18;
    mapping(address => uint256) public balanceOf;
    bool public uidReverts;

    event Transfer(address indexed from, address indexed to, uint256 value);

    function init(bytes32 uid_, string memory symbol_) external {
        uid = uid_;
        symbol = symbol_;
    }

    function setUidReverts(bool v) external {
        uidReverts = v;
    }

    function setMultiplier(uint256 m) external {
        uiMultiplier = m;
    }

    function mint(address to, uint256 amount) external {
        totalSupply += amount;
        balanceOf[to] += amount;
        emit Transfer(address(0), to, amount);
    }

    function burn(address from, uint256 amount) external {
        balanceOf[from] -= amount;
        totalSupply -= amount;
        emit Transfer(from, address(0), amount);
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        balanceOf[msg.sender] -= amount;
        balanceOf[to] += amount;
        emit Transfer(msg.sender, to, amount);
        return true;
    }

    /// Writes supply without an event (models a supply change the events do not explain).
    function forceSupply(uint256 s) external {
        totalSupply = s;
    }
}

/// A different contract with the same interface (fails the code hash rule).
contract OtherToken {
    bytes32 public uid;
    string public symbol = "NVDA";
    uint256 public totalSupply = 1e18;

    function setUid(bytes32 u) external {
        uid = u;
    }
}

contract MockFactory {
    mapping(bytes32 => address) public tokenAddress;

    function list(bytes32 uid, address token) external {
        tokenAddress[uid] = token;
    }
}

/// Stand-in for a Chainlink aggregator proxy: owner/description/answer in storage, one code hash for all instances.
contract MockFeed {
    address public owner;
    string public description;
    uint8 public decimals = 8;
    int256 public answer;
    uint256 public updatedAt;
    bool public reverts;

    constructor() {
        owner = msg.sender;
    }

    function setOwner(address o) external {
        owner = o;
    }

    function setDescription(string memory d) external {
        description = d;
    }

    function setDecimals(uint8 d) external {
        decimals = d;
    }

    function setAnswer(int256 a, uint256 t) external {
        answer = a;
        updatedAt = t;
    }

    function setReverts(bool v) external {
        reverts = v;
    }

    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80) {
        require(!reverts, "feed down");
        return (1, answer, updatedAt, updatedAt, 1);
    }
}

/// Feed-shaped contract with different code (fails the feed code hash rule).
contract FakeFeed {
    address public owner;
    string public description;
    uint8 public decimals = 8;

    constructor(address o, string memory d) {
        owner = o;
        description = d;
    }

    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80) {
        return (1, 100e8, block.timestamp, block.timestamp, 1);
    }
}

/// Hostile token: same storage layout idea, but symbol() returns a gigantic string to burn gas.
contract GasBombSymbol {
    function symbol() external pure returns (string memory) {
        assembly {
            mstore(0, 0x20)
            mstore(0x20, 0xffffffffffff)
            return(0, 0x40)
        }
    }
}
