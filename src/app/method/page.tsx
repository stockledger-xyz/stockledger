import Link from "next/link";
import { ETH_USD_FEED, PROXY_CODEHASH, STOCK_FACTORY } from "@/config/chainfacts";
import { PARAMS } from "@/config/contracts";
import { Card } from "@/components/ui/Card";
import { Crumbs, PageHead } from "@/components/ui/PageHead";
import { LIMITS, pageMeta } from "@/lib/seo";

export const dynamic = "force-static";
export const metadata = pageMeta({
  path: "/method",
  title: "Method and limits: how Stock Ledger reads stock token supply",
  description: "Which tokens count, what a mint and a burn are, how supply and USD value are read, how a day is rebuilt, and what the numbers do not say.",
});

const SECTIONS: { id: string; title: string; body: React.ReactNode }[] = [
  {
    id: "which",
    title: "Which tokens count",
    body: (
      <>
        A token counts when Robinhood&apos;s stock-token factory <span className="sl-mono">{STOCK_FACTORY}</span> deployed it, its runtime code hash is the stock-token
        proxy&apos;s (<span className="sl-mono [overflow-wrap:anywhere]">{PROXY_CODEHASH}</span>) and the factory answers <span className="sl-mono">tokenAddress(token.uid()) == token</span>. A
        token with the same ticker and name but deployed by anyone else is not on the board. The ticker is a label, never the test.
      </>
    ),
  },
  {
    id: "moves",
    title: "Mints and burns",
    body: (
      <>
        A mint is a Transfer log from address 0; a burn is a Transfer log to address 0. Robinhood mints a stock token when a holder moves shares onto the chain and
        burns it when they move back. So a mint or a burn is a movement between the chain and the issuer. It is not a buy or a sell on an exchange, and a pool
        trade never shows up here. A mint and a burn of the same token in one transaction (a round trip) is left out of mint and burn counts and counted apart;
        it still moves supply, so the rebuild includes it.
      </>
    ),
  },
  {
    id: "supply",
    title: "Supply and past days",
    body: (
      <>
        Supply is <span className="sl-mono">totalSupply()</span> read from each token. The chain&apos;s public nodes keep only recent state, so past days cannot be read
        directly; each day&apos;s closing supply is rebuilt backwards from the supply read now and the mints and burns logged since. At every refresh the server reads
        the supply again and checks it equals the last reading plus the mints minus the burns seen in between; any disagreement is logged on{" "}
        <Link href="/evidence" className="sl-link">Evidence</Link>. Hours and days are UTC; each event&apos;s time is interpolated between two read block timestamps per
        100,000 blocks (a few minutes at most), because the chain&apos;s logs do not carry a timestamp.
      </>
    ),
  },
  {
    id: "usd",
    title: "USD value",
    body: (
      <>
        A token&apos;s value is its supply times the answer of its Chainlink price feed on Robinhood Chain, with the time the feed was last updated shown next to it.
        A feed is used only when it passes the same rule StockLedgerBook enforces: the code hash and owner of the Chainlink ETH / USD proxy{" "}
        <span className="sl-mono">{ETH_USD_FEED}</span>, 8 decimals, and a description that names the token&apos;s own symbol exactly (round-the-clock feeds are not
        used). Tokens without such a feed have no USD value and are left out of USD totals. Daily USD series hold the current price still, so they move with
        supply only. The issuer&apos;s display multiplier (uiMultiplier) is shown on the token page and not applied.
      </>
    ),
  },
  {
    id: "rebuild",
    title: "Rebuild a day",
    body: (
      <>
        The rebuild runs in your browser and trusts none of this site&apos;s numbers. Before StockLedgerBook has readings it adds up every mint and burn of one token
        since the factory created it and compares the total with totalSupply() at the same block, then shows the last 24 hours on their own. Once two readings a day
        apart exist on the book, it adds up the events between them (ordered by block and log index) and compares them with the change in recorded supply. Either
        way the answer is that they agree to the last unit, or by how much they do not.
      </>
    ),
  },
  {
    id: "book",
    title: "StockLedgerBook",
    body: (
      <>
        A contract anyone can call to keep a token&apos;s supply on chain: <span className="sl-mono">record(token)</span> checks the token is official, reads
        totalSupply(), the feed answer and the display multiplier itself, and emits a Supply event; at most one reading per token per {PARAMS.minGap.toLocaleString("en-US")}{" "}
        blocks (about an hour). It holds no funds and has no owner. Details and powers: <Link href="/evidence" className="sl-link">Evidence</Link>.
      </>
    ),
  },
  {
    id: "risk",
    title: "When the numbers will not agree",
    body: (
      <>
        A stock split or a reverse split done by changing the display multiplier changes no supply, so the board stays right and the multiplier column shows it. A
        rebase that changes balances without Transfer logs, or a supply change by an upgraded implementation without logs, would make a day not agree. Such days are
        flagged, not hidden.
      </>
    ),
  },
];

export default function MethodPage() {
  return (
    <>
      <Crumbs items={[["Overview", "/"], ["Method", null]]} />
      <div className="sl-page" data-testid="method">
        <PageHead title="Method">How each number on the board is read, and what it does not say.</PageHead>
        <div className="mt-8 grid gap-6">
          {SECTIONS.map((s) => (
            <Card key={s.id} id={s.id} title={s.title}>
              <p className="p-5 pt-3 text-[14px] leading-[23px] text-ink2">{s.body}</p>
            </Card>
          ))}
          <p className="text-[13px] leading-[20px] text-ink3">{LIMITS}</p>
        </div>
      </div>
    </>
  );
}
