import { notFound } from "next/navigation";
import Link from "next/link";
import { explorerAddress, explorerToken, explorerTx } from "@/config/brand";
import { PROXY_CODEHASH, STOCK_FACTORY } from "@/config/chainfacts";
import { bookLive } from "@/config/contracts";
import { STOCK_LOGOS } from "@/config/stock-logos.generated";
import { Card, Kpi } from "@/components/ui/Card";
import { Coin } from "@/components/ui/Coin";
import { Crumbs } from "@/components/ui/PageHead";
import { Tabs } from "@/components/ui/Tabs";
import { DayBars, MultiLine } from "@/components/charts/Small";
import { Heatmap } from "@/components/ledger/Heatmap";
import { RebuildRunner } from "@/components/ledger/RebuildRunner";
import { RecordPanel } from "@/components/ledger/RecordPanel";
import {
  ago,
  exact,
  int,
  pct,
  price,
  short,
  signedTokens,
  tokens,
  usd,
  utc,
} from "@/lib/fmt";
import { LIMITS, pageMeta } from "@/lib/seo";
import { ledger } from "@/lib/server/ledger";
import { readingsOf } from "@/lib/server/readings";
import {
  dailyTotals,
  findToken,
  fresh,
  row,
  status,
  windowGrid,
} from "@/lib/server/views";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ ticker: string }>;
}) {
  const { ticker } = await params;
  const t = findToken(ledger(), ticker);
  if (!t)
    return { title: "Not an official stock token", robots: { index: false } };
  const r = row(ledger(), t);
  return pageMeta({
    path: `/stock/${t.symbol}`,
    title: `${t.symbol} stock token supply: mints and burns on Robinhood Chain`,
    description: `${r.company} (${t.symbol}) Robinhood stock token: supply, daily mints and burns, Chainlink value and the one-click supply rebuild, read from Robinhood Chain.`,
  });
}

export default async function StockPage({
  params,
}: {
  params: Promise<{ ticker: string }>;
}) {
  const { ticker } = await params;
  const l = await fresh();
  const t = findToken(l, ticker);
  if (!t) notFound();
  const r = row(l, t);
  const s = status(l);
  const daily = dailyTotals(l, t.a);
  const grid = windowGrid(l, t.a);
  const largest = (l.top.get(t.a) ?? []).slice(0, 20);
  const rd = await readingsOf(t.a);
  const days = daily.map((d) => d.day);
  const first = r.spark.find((v) => v > 0) ?? 1;
  const supplyLine = [
    {
      key: t.symbol,
      label: `${t.symbol} supply (100 = first day)`,
      values: r.spark.map((v) => Math.round((v / first) * 10000) / 100),
    },
  ];
  const sameTx = l.sameTx.filter((x) => x[1] === t.a).length;

  const keyFacts: [string, string][] = [
    ["Supply", tokens(r.supply)],
    ["Display multiplier (shown only)", String(r.multiplier)],
    ["Price feed", t.feed ? t.feed.description : "none"],
    ["Feed updated", r.priceAt ? ago(r.priceAt) : "—"],
    ["Mints / burns, 7 days", `${int(r.mints7d)} / ${int(r.burns7d)}`],
    ["Round trips in the period", int(sameTx)],
    ["Created at block", int(t.created)],
  ];
  const overview = (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_360px]">
      <div className="grid min-w-0 gap-6">
        <div className="grid grid-cols-1 gap-6 2xl:grid-cols-2">
          <Card
            title="Net minted per day"
            info="Tokens minted minus tokens burned per UTC day."
            testid="stock-net"
          >
            <div className="px-2 pb-4 pt-3">
              <DayBars
                days={days}
                values={daily.map(
                  (d) => Math.round((d.mintTokens - d.burnTokens) * 100) / 100,
                )}
                unit="tokens"
                signed
                testid="stock-net-chart"
              />
            </div>
          </Card>
          <Card
            title="Supply over 30 days"
            info="Supply at the end of each UTC day, rebuilt backwards from totalSupply() now and the logged mints and burns."
            testid="stock-supply"
          >
            <div className="px-2 pt-3">
              <MultiLine
                days={days.slice(-r.spark.length)}
                series={supplyLine}
                testid="stock-supply-chart"
              />
            </div>
          </Card>
        </div>
        <div className="grid grid-cols-1 gap-6 2xl:grid-cols-2">
          <Card title="Mints per day" testid="stock-mints">
            <div className="px-2 pb-4 pt-3">
              <DayBars
                days={days}
                values={daily.map((d) => d.mintCount)}
                unit="count"
              />
            </div>
          </Card>
          <Card title="Burns per day" testid="stock-burns">
            <div className="px-2 pb-4 pt-3">
              <DayBars
                days={days}
                values={daily.map((d) => d.burnCount)}
                unit="count"
              />
            </div>
          </Card>
        </div>
        <Card
          title="Mint window"
          info="When this token is minted and burned, by weekday and hour (UTC), over 30 days."
          testid="stock-window"
        >
          <Heatmap mints={grid.mints} burns={grid.burns} />
        </Card>
        <Card
          title="Largest moves in the period"
          info="The largest single mints and burns of this token in the snapshot period, by amount."
          testid="stock-largest"
        >
          <div className="overflow-x-auto pt-3">
            <table className="sl-table compact">
              <thead>
                <tr>
                  <th>Kind</th>
                  <th className="sl-num">Amount</th>
                  <th className="max-md:hidden">Block</th>
                  <th className="max-sm:hidden">Time (UTC, about)</th>
                  <th>Transaction</th>
                </tr>
              </thead>
              <tbody>
                {largest.map(([block, tx, kind, value, , time]) => (
                  <tr key={`${tx}-${kind}-${value}`}>
                    <td className={kind === "m" ? "sl-up" : "sl-down"}>
                      {kind === "m" ? "Mint" : "Burn"}
                    </td>
                    <td className="sl-num">{exact(value)}</td>
                    <td className="max-md:hidden">{int(block)}</td>
                    <td className="max-sm:hidden">{utc(time)}</td>
                    <td>
                      <a
                        className="sl-link sl-mono"
                        href={explorerTx(tx)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {short(tx)}
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!largest.length ? (
              <p className="px-5 py-6 text-[13px] text-ink3">
                No mint or burn of this token in the period.
              </p>
            ) : null}
          </div>
        </Card>
      </div>
      <Card title="Key facts" className="self-start" testid="stock-keyfacts">
        <dl className="px-5 pb-3 pt-2 text-[14px]">
          {keyFacts.map(([k, v]) => (
            <div
              key={k}
              className="flex items-baseline justify-between gap-3 border-b border-line py-2.5 last:border-0"
            >
              <dt className="sl-dotted">{k}</dt>
              <dd className="sl-num min-w-0 text-right [overflow-wrap:anywhere]">
                {v}
              </dd>
            </div>
          ))}
        </dl>
      </Card>
    </div>
  );

  const readingsPanel = (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_380px]">
      <Card title="Readings on StockLedgerBook" testid="stock-readings">
        {rd.live ? (
          rd.readings.length ? (
            <div className="overflow-x-auto pt-3">
              <table className="sl-table compact">
                <thead>
                  <tr>
                    <th>Block</th>
                    <th className="sl-num">totalSupply()</th>
                    <th className="sl-num max-md:hidden">Change</th>
                    <th className="sl-num max-sm:hidden">Feed answer</th>
                    <th>Transaction</th>
                  </tr>
                </thead>
                <tbody>
                  {rd.readings.map((x) => (
                    <tr key={x.tx + x.logIndex}>
                      <td>{int(x.block)}</td>
                      <td className="sl-num">{exact(x.supply)}</td>
                      <td className="sl-num max-md:hidden">
                        {x.previousBlock
                          ? exact(BigInt(x.supply) - BigInt(x.previousSupply))
                          : "first"}
                      </td>
                      <td className="sl-num max-sm:hidden">
                        {x.feedAnswer !== "0"
                          ? price(Number(x.feedAnswer) / 1e8)
                          : "—"}
                      </td>
                      <td>
                        <a
                          className="sl-link sl-mono"
                          href={explorerTx(x.tx)}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {short(x.tx)}
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="p-5 text-[13px] text-ink3">
              No reading of {t.symbol} has been written yet.
            </p>
          )
        ) : (
          <p className="p-5 text-[13px] text-ink3">
            The book is not deployed yet, so there are no on-chain readings. The
            supply shown on this page is read from the token directly.
          </p>
        )}
      </Card>
      <Card title="Write to the book" testid="stock-write">
        <div className="p-5 pt-3">
          <RecordPanel
            token={t.a}
            symbol={t.symbol}
            feedCandidate={t.feed?.feed ?? null}
          />
        </div>
      </Card>
    </div>
  );

  const facts: [string, React.ReactNode][] = [
    [
      "Token address",
      <a
        key="a"
        className="sl-link sl-mono"
        href={explorerToken(t.a)}
        target="_blank"
        rel="noreferrer"
      >
        {t.a}
      </a>,
    ],
    ["Name / symbol", `${t.name} / ${t.symbol}`],
    [
      "uid()",
      <span key="u" className="sl-mono [overflow-wrap:anywhere]">
        {t.uid}
      </span>,
    ],
    [
      "Created",
      <a
        key="c"
        className="sl-link"
        href={explorerTx(t.tx)}
        target="_blank"
        rel="noreferrer"
      >
        block {int(t.created)} · {short(t.tx)}
      </a>,
    ],
    [
      "Deployed by",
      <a
        key="f"
        className="sl-link sl-mono"
        href={explorerAddress(STOCK_FACTORY)}
        target="_blank"
        rel="noreferrer"
      >
        {short(STOCK_FACTORY)} (Robinhood&apos;s factory)
      </a>,
    ],
    [
      "Runtime code hash",
      <span key="h" className="sl-mono [overflow-wrap:anywhere]">
        {PROXY_CODEHASH}
      </span>,
    ],
    ["Decimals", String(t.decimals)],
    [
      "Display multiplier (uiMultiplier)",
      `${r.multiplier} (shown, not applied to supply or value)`,
    ],
    [
      "Chainlink feed",
      t.feed ? (
        <a
          key="fd"
          className="sl-link"
          href={explorerAddress(t.feed.feed)}
          target="_blank"
          rel="noreferrer"
        >
          {t.feed.description} · {short(t.feed.feed)}
        </a>
      ) : (
        "none found that passes the feed rule"
      ),
    ],
    [
      "Same-transaction round trips in the period",
      `${int(sameTx)} (left out of mint and burn counts, included in supply)`,
    ],
  ];

  return (
    <>
      <Crumbs
        items={[
          ["Overview", "/"],
          ["Supply Board", "/board"],
          [t.symbol, null],
        ]}
      />
      <div className="sl-page" data-testid="stock-page">
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_236px]">
          <div className="min-w-0">
            <div className="flex items-center gap-5">
              <Coin
                symbol={t.symbol}
                hasLogo={STOCK_LOGOS.has(t.symbol)}
                size={80}
              />
              <h1 className="sl-h1 min-w-0">{r.company}</h1>
            </div>
            <p className="sl-intro mt-4">
              Robinhood&apos;s token for {r.company}, deployed by its
              stock-token factory at block {int(t.created)}. Supply is minted
              when holders move in and burned when they move out. Events read to
              block {int(s.toBlock)} ({ago(s.toTime)}).
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-[12px]">
              <span className="inline-flex overflow-hidden rounded border border-navy">
                <span className="bg-navy px-2 py-0.5 text-white">
                  {t.symbol}
                </span>
                <span className="px-2 py-0.5">Official</span>
              </span>
              <span className="sl-chip">Stock token</span>
              <span className="sl-chip">
                {r.price !== null ? "Chainlink priced" : "No price feed"}
              </span>
              <span className="text-ink3">Deployed by</span>
              <a
                className="sl-link"
                href={explorerAddress(STOCK_FACTORY)}
                target="_blank"
                rel="noreferrer"
              >
                Robinhood&apos;s factory
              </a>
            </div>
          </div>
          <div className="sl-card grid content-start gap-2 self-start p-4 text-center">
            <a href="#rebuild" className="sl-primary w-full">
              Rebuild its supply
            </a>
            <p className="text-[12px] leading-[17px] text-ink3">
              Check every mint and burn against its supply, in your browser, no
              wallet.
            </p>
          </div>
        </div>
        <div className="sl-kpis">
          <Kpi
            testid="stock-kpi-supply"
            label="Supply"
            value={tokens(r.supply)}
            delta={{ v: r.change7d, note: "7d" }}
            info={`totalSupply() at block ${int(s.supplyBlock)}, plus mints and burns since.`}
          />
          <Kpi
            label="Supply Value"
            value={usd(r.value)}
            delta={{
              v: null,
              note: r.price === null ? "no feed" : `at ${price(r.price)}`,
            }}
          />
          <Kpi
            label="Price"
            value={price(r.price)}
            delta={{
              v: null,
              note: r.priceAt
                ? `feed updated ${ago(r.priceAt)}`
                : "no Chainlink feed",
            }}
          />
          <Kpi
            label="Net 7D"
            value={signedTokens(r.net7d)}
            delta={{
              v: null,
              note: `${int(r.mints7d)} mints · ${int(r.burns7d)} burns`,
            }}
          />
          <Kpi
            label="Net 30D"
            value={signedTokens(r.net30d)}
            delta={{
              v: null,
              note: `24h ${signedTokens(r.net1d)} (${pct(r.change1d)})`,
            }}
          />
        </div>
        <div className="mt-8">
          <Tabs
            tabs={[
              { id: "overview", label: "Overview", panel: overview },
              { id: "readings", label: "Readings", panel: readingsPanel },
              {
                id: "rebuild",
                label: "Rebuild",
                panel: (
                  <Card
                    title={`Rebuild ${t.symbol}'s supply`}
                    testid="stock-rebuild"
                  >
                    <div className="p-5 pt-3">
                      <RebuildRunner
                        tokens={[
                          {
                            a: t.a,
                            symbol: t.symbol,
                            company: r.company,
                            created: t.created,
                            hasLogo: STOCK_LOGOS.has(t.symbol),
                          },
                        ]}
                        bookLive={bookLive()}
                      />
                    </div>
                  </Card>
                ),
              },
              {
                id: "facts",
                label: "Facts",
                panel: (
                  <Card title="Facts read from the chain" testid="stock-facts">
                    <dl className="divide-y divide-line px-5 pb-3 pt-2 text-[13px]">
                      {facts.map(([k, v]) => (
                        <div
                          key={k}
                          className="grid grid-cols-1 gap-1 py-2.5 sm:grid-cols-[260px_1fr]"
                        >
                          <dt className="text-ink3">{k}</dt>
                          <dd className="min-w-0">{v}</dd>
                        </div>
                      ))}
                    </dl>
                  </Card>
                ),
              },
            ]}
          />
        </div>
        <p className="mt-6 text-[12px] leading-[18px] text-ink3">
          {LIMITS}{" "}
          <Link href="/method" className="sl-link">
            Method
          </Link>
        </p>
      </div>
    </>
  );
}
