import { BRAND, CHAIN } from "@/config/brand";
import { ETH_USD_FEED, STOCK_BEACON, STOCK_FACTORY, PROXY_CODEHASH } from "@/config/chainfacts";
import { CONTRACTS, EVIDENCE_TXS, PARAMS, POWERS, bookLive } from "@/config/contracts";
import { BOOK_BYTECODE } from "@/lib/abi";
import { allowPublic, tooMany } from "@/lib/guard";
import { LIMITS } from "@/lib/seo";
import { getStore } from "@/lib/server/store";
import { ok } from "@/lib/server/respond";
import { readings } from "@/lib/server/readings";
import { board, fresh, kpis, status } from "@/lib/server/views";

export const dynamic = "force-dynamic";
export const maxDuration = 20;

/* GET /api/proof: everything the site claims, with the address, block or number that backs it. Nothing here is typed in by hand. */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "proof", 20, 400))) return tooMany();
  const l = await fresh();
  const rows = board(l);
  const k = kpis(l, rows);
  const rd = await readings();
  const s = status(l);
  return ok({
    project: BRAND.name,
    chain: { name: CHAIN.name, id: CHAIN.id },
    officialTokens: {
      rule: [
        `deployed by Robinhood's token factory ${STOCK_FACTORY} (its deploy event lists the token)`,
        `runtime code hash equals ${PROXY_CODEHASH} (the stock-token proxy under beacon ${STOCK_BEACON})`,
        "the factory answers tokenAddress(token.uid()) == token",
        "a ticker alone never makes a token official",
      ],
      count: l.tokens.length,
      withSupply: k.withSupply,
      withChainlinkFeed: k.priced,
    },
    ledger: {
      loaded: l.tokens.length > 0,
      snapshotBuiltAt: s.snapshotBuiltAt,
      eventsFromBlock: s.fromBlock,
      eventsFromTime: s.fromTime ? new Date(s.fromTime * 1000).toISOString() : null,
      eventsToBlock: s.toBlock,
      eventsToTime: s.toTime ? new Date(s.toTime * 1000).toISOString() : null,
      supplyReadAtBlock: s.supplyBlock,
      mintsSeen: s.mints,
      burnsSeen: s.burns,
      sameTransactionRoundTrips: s.sameTx,
      selfCheck: {
        what: "at every refresh the supply read now must equal the supply read last time plus the mints minus the burns seen in between",
        rounds: s.checks.rounds,
        tokensAgreedLastRound: s.checks.tokensAgreed,
        disagreements: s.checks.tokensDisagreed,
      },
      lastError: s.lastError ? "a refresh failed; the ledger keeps the last good state" : null,
      timeNote: "Hourly and daily buckets place each event by interpolating block time between two read block timestamps per 100,000-block window (a few minutes at most).",
    },
    usd: {
      source: "Chainlink price feeds on Robinhood Chain, bound per token by the rule in StockLedgerBook.bindFeed (proxy code hash, owner, 8 decimals, exact description)",
      ethUsdFeed: ETH_USD_FEED,
      method: "value = totalSupply × feed answer; the token's display multiplier (uiMultiplier) is shown, not applied",
      valueUsd: Math.round(k.value),
    },
    book: {
      name: "StockLedgerBook",
      deployed: bookLive(),
      address: bookLive() ? CONTRACTS.book : null,
      deployBlock: bookLive() ? CONTRACTS.deployBlock : null,
      creationCodeSha256: BOOK_BYTECODE.sha256,
      constructorArgs: { factory: PARAMS.factory, referenceToken: PARAMS.referenceToken, referenceFeed: PARAMS.referenceFeed, minGap: PARAMS.minGap },
      powers: POWERS,
      readings: rd.live ? { count: rd.readings.length, bindings: rd.bindings.length, readToBlock: rd.head, error: rd.error ? "read failed" : null } : "none: the book is not deployed yet",
    },
    teamTransactions: EVIDENCE_TXS,
    limits: LIMITS,
    token: { symbol: BRAND.symbol, address: BRAND.ca === "TBA" ? null : BRAND.ca, note: "The board, the rebuild and recording are free and need no token. Token features are Concept." },
  }, 20);
}
