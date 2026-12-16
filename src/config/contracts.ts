import { isAddress } from "@/config/brand";

/*
 * StockLedgerBook on Robinhood Chain, deployed 16 Dec 2026: the address, the deploy block and the deploy transaction live here
 * (one place) and every page, /api/proof and llms.txt read them. Without an address, pages say "not deployed yet", write
 * buttons stay disabled, and the one-click rebuild reconciles a token's whole event history with its supply now.
 *
 * Constructor parameters, fixed at deploy, and why:
 *   factory         0x4783c67b63de2b358ac5951a7d41f47a38f3c046  Robinhood's stock-token factory (tokenAddress(uid) per token)
 *   referenceToken  0xaf3d76f1834a1d425780943c99ea8a608f8a93f9  AAPL: the constructor reads the proxy code hash from it and
 *                   reverts unless the factory lists it
 *   referenceFeed   0x78f3556b67e17df817d51ef5a990cdaf09e8d3a9  Chainlink ETH / USD: code hash + owner() of Chainlink's proxies
 *   minGap          30000 blocks  about 57 minutes at 0.1149 s per block: at most one reading per token per hour
 */
export const DEPLOYED = {
  book: "0xe96285d5c514bfb41cadbb8fcd2a42d7dc27de24" as string,
  deployBlock: 139_619_656,
  deployTx: "0x0bf6abcaf05c4a67c4498ce9f157f3b72f85a86c849ebd0c656312121584fae9" as string,
};

export const PARAMS = {
  factory: "0x4783c67b63de2b358ac5951a7d41f47a38f3c046",
  referenceToken: "0xaf3d76f1834a1d425780943c99ea8a608f8a93f9",
  referenceFeed: "0x78f3556b67e17df817d51ef5a990cdaf09e8d3a9",
  minGap: 30_000,
  /** What the constructor reads (checked by verify-deployment and the fork tests). */
  proxyCodehash: "0x6c1fdd40002dcb440c7fff6a84171404d279ccb057803b65826f7546acd65630",
  feedOwner: "0xee27d5ae494300902d90454e8630a3f1c68c9c52",
} as const;

/** Local end-to-end runs (anvil, RPC on 127.0.0.1) may point the site at their own deployment. Ignored on any other RPC. */
const LOCAL_RPC = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(process.env.NEXT_PUBLIC_ROBINHOOD_RPC_URL ?? "");
const localBook = LOCAL_RPC ? (process.env.NEXT_PUBLIC_STOCKLEDGER_LOCAL_BOOK ?? "") : "";

export const CONTRACTS = {
  book: (isAddress(localBook) ? localBook : DEPLOYED.book).toLowerCase() as `0x${string}` | "",
  deployBlock: isAddress(localBook) ? Number(process.env.NEXT_PUBLIC_STOCKLEDGER_LOCAL_BLOCK ?? 0) : DEPLOYED.deployBlock,
};

export const bookLive = () => isAddress(CONTRACTS.book);

/** One sentence about the on-chain readings for meta descriptions and llms.txt; it follows the deploy state. */
export function bookSentence(): string {
  return bookLive()
    ? "Anyone can write a supply reading for any official stock token on the StockLedgerBook contract (at most one per token per 30,000 blocks); the contract reads totalSupply() itself, so a reading cannot be made up."
    : "The StockLedgerBook contract is written and tested but not deployed yet, so no on-chain reading exists; the board and the rebuild still read the chain directly.";
}

/** What each role can do, stated exactly as the contract enforces it. Used on /method, /evidence, /api/proof and llms.txt. */
export const POWERS: string[] = [
  "Anyone can call record(token) and recordMany(tokens). The contract checks that the token is Robinhood's (proxy code hash + the factory's own list) and reads totalSupply() itself; a caller cannot choose the number.",
  "One reading per token per 30,000 blocks (about an hour). Recording early reverts with the block when the next reading opens.",
  "Anyone can bind a Chainlink feed to a token with bindFeed. The contract accepts only a feed with Chainlink's proxy code hash and owner, 8 decimals, and a description naming the token's own symbol. A working binding cannot be replaced; a feed that has been quiet for 14 days, or whose read fails, can be.",
  "There is no owner, no admin key, no fee, no pause and no upgrade. The factory, the reference token, the reference feed and the gap are fixed in the constructor.",
  "The team has no extra power over the book. The team pays gas for its own readings like anyone else (a daily keeper script it runs is one more caller, nothing more).",
  "Robinhood keeps the powers its stock tokens are built with (deploy through its factory, mint, burn, block addresses, change the display multiplier, upgrade the implementation through the beacon). Stock Ledger reports what those powers did; it does not check or limit them.",
];

/** Team transactions shown on /evidence once they exist: hash + what it proves. */
export const EVIDENCE_TXS: { hash: string; what: string }[] = [];
