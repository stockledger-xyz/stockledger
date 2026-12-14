import { BRAND, CHAIN, TOKEN, hasGithub } from "@/config/brand";
import { ETH_USD_FEED, PROXY_CODEHASH, STOCK_FACTORY } from "@/config/chainfacts";
import { CONTRACTS, PARAMS, POWERS, bookLive, bookSentence } from "@/config/contracts";
import { LIMITS } from "@/lib/seo";

export const dynamic = "force-static";

export function GET() {
  const lines = [
    `# ${BRAND.name}`,
    "",
    `> ${BRAND.description} ${bookSentence()}`,
    "",
    `Chain: ${CHAIN.name} (chain id ${CHAIN.id}).`,
    "",
    "## Which tokens count",
    `- Deployed by Robinhood's stock-token factory ${STOCK_FACTORY} (its deploy event lists the token).`,
    `- Runtime code hash ${PROXY_CODEHASH} and the factory answers tokenAddress(token.uid()) == token.`,
    "- A ticker alone never makes a token official.",
    "",
    "## What is measured",
    "- Mint = Transfer from address 0. Burn = Transfer to address 0. Daily and hourly buckets are UTC.",
    "- Supply = totalSupply() read from the token; past days are rebuilt backwards from it with the logged mints and burns.",
    "- A mint and a burn of the same token in one transaction (a round trip) is left out of mint and burn counts and counted apart; supply includes it.",
    `- USD = supply x the token's Chainlink feed answer (8 decimals), feeds accepted by the rule in StockLedgerBook.bindFeed (proxy code hash and owner of the reference feed ${ETH_USD_FEED}, 8 decimals, exact description). The display multiplier (uiMultiplier) is shown, not applied.`,
    "- Rebuild: in the browser, the sum of all mints minus burns since a token's creation must equal totalSupply() at the same block; with two StockLedgerBook readings, the events between them must equal the change in recorded supply.",
    "",
    "## StockLedgerBook",
    bookLive() ? `- Address: ${CONTRACTS.book} (block ${CONTRACTS.deployBlock}).` : "- Not deployed yet.",
    `- Constructor: factory ${PARAMS.factory}, referenceToken ${PARAMS.referenceToken}, referenceFeed ${PARAMS.referenceFeed}, minGap ${PARAMS.minGap} blocks.`,
    ...POWERS.map((p) => `- ${p}`),
    "",
    "## Limits",
    LIMITS,
    "",
    "## Pages and data",
    `- ${BRAND.url}/ overview, /board, /stock/<TICKER>, /window, /readings, /evidence, /method, /roadmap, /token`,
    `- ${BRAND.url}/api/board, /api/stock?t=<TICKER>, /api/readings?token=<address>, /api/csv?metric=value|net|mints|burns, /api/proof, /api/health`,
    "",
    "## Token",
    TOKEN.isLive ? `- ${BRAND.symbol}: ${BRAND.ca}` : `- ${BRAND.symbol}: not launched; no address yet.`,
    `- The board, the rebuild and writing readings are free and need no token. Token features are Concept.`,
    ...(BRAND.hasX ? [`- X: ${BRAND.x}`] : []),
    ...(hasGithub ? [`- Source: ${BRAND.github}`] : []),
    "",
  ];
  return new Response(lines.join("\n"), { headers: { "content-type": "text/plain; charset=utf-8" } });
}
