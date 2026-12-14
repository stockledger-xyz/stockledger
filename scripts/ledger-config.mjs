// Fixed Robinhood Chain (4663) facts used by the index scripts. Each was read on chain on 14 Dec 2026 (referensi/REVIEW.txt);
// the site's copy lives in src/config/chainfacts.ts.
export const FACTORY = "0x4783c67b63de2b358ac5951a7d41f47a38f3c046";
/** Factory deploy event: topic1 = uid, data = (address token, string name, string symbol). */
export const DEPLOYED_TOPIC = "0xd9b0c6a1c0de228715ad0fa09f3259686ee84f8cc675e03ef7e47a9cdafa76d6";
/** Runtime code hash of Robinhood's stock-token proxy (283-byte BeaconProxy, same for every official token). */
export const PROXY_CODEHASH = "0x6c1fdd40002dcb440c7fff6a84171404d279ccb057803b65826f7546acd65630";
export const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
export const ZERO_TOPIC = "0x0000000000000000000000000000000000000000000000000000000000000000";
export const MULTICALL3 = "0xca11bde05977b3631167028862be2a173976ca11";
/** Chainlink's public list of feeds on this chain: a candidate list only; every entry is checked on chain. */
export const FEED_DIRECTORY = "https://reference-data-directory.vercel.app/feeds-robinhood-mainnet.json";
/** The three description forms StockLedgerBook.descriptionMatches accepts. */
export const FEED_FORMS = (sym) => [`RH${sym} / USD`, `Robinhood ${sym} / USD`, `Robinhood ${sym}-USD`];
