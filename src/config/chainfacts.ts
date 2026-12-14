/*
 * Fixed Robinhood Chain (4663) addresses and event topics. Every address was read from the chain on 14 Dec 2026 (eth_getCode,
 * symbol/decimals, Chainlink description()/owner(), the factory's own deploy events); see referensi/REVIEW.txt.
 */

/** Robinhood's stock-token factory: deploy(bytes32 uid, name, symbol) is role-gated, tokenAddress(uid) names the token it made. */
export const STOCK_FACTORY = "0x4783c67b63de2b358ac5951a7d41f47a38f3c046" as const;
/** Factory deploy event: topic1 = uid, data = (address token, string name, string symbol). */
export const FACTORY_DEPLOYED_TOPIC = "0xd9b0c6a1c0de228715ad0fa09f3259686ee84f8cc675e03ef7e47a9cdafa76d6" as const;
/** Robinhood's stock-token beacon (embedded in every official proxy's code). */
export const STOCK_BEACON = "0xe10b6f6b275de231345c20d14ab812db62151b00" as const;
/** Runtime code hash of the official stock-token proxy (283-byte BeaconProxy). */
export const PROXY_CODEHASH = "0x6c1fdd40002dcb440c7fff6a84171404d279ccb057803b65826f7546acd65630" as const;
/** Multicall3, canonical address. */
export const MULTICALL3 = "0xca11bde05977b3631167028862be2a173976ca11" as const;
/** Chainlink ETH / USD standard proxy on Robinhood Chain, 8 decimals. Its code hash and owner() are the feed rule's reference. */
export const ETH_USD_FEED = "0x78f3556b67e17df817d51ef5a990cdaf09e8d3a9" as const;
/** owner() of every Chainlink aggregator proxy on this chain that was read (45 of 45 on 14 Dec 2026). */
export const CHAINLINK_PROXY_OWNER = "0xee27d5ae494300902d90454e8630a3f1c68c9c52" as const;
/** Runtime code hash shared by those proxies. */
export const CHAINLINK_PROXY_CODEHASH_PREFIX = "0xbd6f524cdc";

/** ERC-20 Transfer(address indexed from, address indexed to, uint256 value). */
export const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef" as const;
export const ZERO_TOPIC = "0x0000000000000000000000000000000000000000000000000000000000000000" as const;

/** The node refuses getLogs with several addresses over more than this many blocks; one address may ask for 10,000,000. */
export const MULTI_ADDRESS_SPAN = 100_000;
export const SINGLE_ADDRESS_SPAN = 10_000_000;

/** Measured over 1,000,000 blocks on 14 Dec 2026: 0.1149 s per block (it varies about 5% between windows). */
export const SECONDS_PER_BLOCK = 0.1149;
