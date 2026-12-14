import Link from "next/link";
import { BRAND, CHAIN, explorerAddress } from "@/config/brand";
import { STOCK_FACTORY, ETH_USD_FEED } from "@/config/chainfacts";
import { CONTRACTS, bookLive } from "@/config/contracts";
import { STOCK_LOGOS } from "@/config/stock-logos.generated";
import { Card, Kpi } from "@/components/ui/Card";
import { Coin } from "@/components/ui/Coin";
import { SupplyChart } from "@/components/ledger/SupplyChart";
import { TokenTable } from "@/components/ledger/TokenTable";
import { GrowthCards } from "@/components/ledger/GrowthCards";
import { RebuildRunner } from "@/components/ledger/RebuildRunner";
import { DayBars, Donut, MultiLine } from "@/components/charts/Small";
import { day, int, signedTokens, short, tokens, usd, utc } from "@/lib/fmt";
import { LIMITS, pageMeta, HOME_DESCRIPTION, HOME_TITLE } from "@/lib/seo";
import { chartData, rebuildTokens, tableRows } from "@/lib/server/pagedata";
import {
  board,
  dailyTotals,
  fresh,
  kpis,
  seriesFor,
  status,
} from "@/lib/server/views";

export const dynamic = "force-dynamic";
export const metadata = pageMeta({
  path: "/",
  title: HOME_TITLE,
  description: HOME_DESCRIPTION,
});

export default async function Home() {
  const l = await fresh();
  const rows = board(l);
  const k = kpis(l, rows);
  const s = status(l);
  const loaded = rows.length > 0;
  const charts = chartData(l, rows);
  const daily = dailyTotals(l, null);
  const top = rows.filter((r) => r.value !== null).slice(0, 10);
  const otherValue = rows
    .filter((r) => r.value !== null)
    .slice(10)
    .reduce((a, r) => a + (r.value ?? 0), 0);
  const valueSeries = seriesFor(l, rows, "value", 6);
  const indexed = valueSeries.series
    .filter((x) => x.key !== "OTHER")
    .map((x) => {
      const first = x.values.find((v) => v > 0) ?? 1;
      return {
        key: x.key,
        label: x.label,
        values: x.values.map((v) => Math.round((v / first) * 10000) / 100),
      };
    });
  const growth = rows
    .filter((r) => r.change7d !== null && r.change7d > 0 && r.supply >= 1)
    .sort((a, b) => b.change7d! - a.change7d!)
    .slice(0, 12)
    .map((r) => ({
      symbol: r.symbol,
      company: r.company,
      hasLogo: STOCK_LOGOS.has(r.symbol),
      change7d: r.change7d!,
      net7d: r.net7d,
      value: r.value,
      spark: r.spark,
    }));
  const netByStock = rows
    .filter((r) => r.price !== null && r.net7d !== 0)
    .map((r) => ({ r, usd: r.net7d * r.price! }))
    .sort((a, b) => Math.abs(b.usd) - Math.abs(a.usd))
    .slice(0, 10);
  const maxAbs = Math.max(1, ...netByStock.map((x) => Math.abs(x.usd)));
  const newest = [...rows].sort((a, b) => b.created - a.created).slice(0, 6);

  return (
    <div className="sl-page" data-testid="home">
      <div className="min-w-0">
        <h1 className="sl-h1">Stock Token Supply</h1>
        <p className="sl-intro">
          Every official Robinhood stock token on {CHAIN.name} is minted when
          people move in and burned when they move out. These are those mints
          and burns, stock by stock and day by day, read from the chain. See the{" "}
          <Link href="/method">method</Link> and the{" "}
          <Link href="/evidence">evidence</Link>.
        </p>
        <div className="sl-kpis">
          <Kpi
            testid="kpi-value"
            label="Supply Value"
            value={usd(k.value)}
            delta={{ v: k.valueChange7d, note: "from 7d ago" }}
            info="Supply of every stock token with a Chainlink feed, times that feed's latest answer. Tokens without a feed are not in this figure."
          />
          <Kpi
            testid="kpi-tokens"
            label="Stock Tokens"
            value={int(k.tokens)}
            delta={{
              v: null,
              note: `${int(k.withSupply)} with supply, ${int(k.priced)} priced`,
            }}
            info="Tokens deployed by Robinhood's stock-token factory and passing its own tokenAddress(uid) check. A ticker alone never counts."
          />
          <Kpi
            testid="kpi-minted"
            label="Minted 7D"
            value={usd(k.mintUsd7d)}
            delta={{ v: k.mintChange, note: "vs prior 7d" }}
            info="Tokens minted in the last 7 days of chain time, times each stock's current Chainlink price."
          />
          <Kpi
            testid="kpi-burned"
            label="Burned 7D"
            value={usd(k.burnUsd7d)}
            delta={{ v: k.burnChange, note: "vs prior 7d" }}
            info="Tokens burned in the last 7 days of chain time, times each stock's current Chainlink price."
          />
          <Kpi
            testid="kpi-net"
            label="Net 7D"
            value={usd(k.netUsd7d)}
            delta={{
              v: null,
              note: `${int(k.mints7d)} mints · ${int(k.burns7d)} burns`,
            }}
            info="Minted minus burned, in USD at current prices. Mints and burns are movements between the chain and the issuer, not exchange trades."
          />
        </div>
      </div>
      {!loaded ? (
        <p className="sl-alert mt-6">
          The ledger snapshot is not loaded on this server yet, so the board is
          empty. The rebuild below still reads the chain directly.
        </p>
      ) : null}

      <Card
        className="mt-8"
        title="Supply by stock"
        info="Top 12 stocks by the metric; the rest are summed as Other."
        testid="supply-card"
      >
        <SupplyChart data={charts} />
      </Card>

      <Card
        id="rebuild"
        className="mt-6"
        title="Rebuild the last 24 hours"
        info="Runs in your browser against the chain. No wallet, no server figures."
        testid="rebuild-card"
      >
        <div className="grid grid-cols-1 gap-6 p-5 pt-3 lg:grid-cols-[1fr_1.2fr]">
          <div className="text-[14px] leading-[22px] text-ink2">
            <p>
              Pick a stock token and press Rebuild. Your browser reads its mint
              and burn logs straight from Robinhood Chain and adds them up.
            </p>
            <p className="mt-2">
              If the total does not match the token&apos;s own supply to the
              last unit, the result says by how much, and that day is flagged.
              Nothing here uses this site&apos;s numbers.
            </p>
          </div>
          <RebuildRunner
            tokens={rebuildTokens(rows)}
            compact
            bookLive={bookLive()}
          />
        </div>
      </Card>

      <Card
        className="mt-6"
        title="Fastest growing supply"
        info="Largest 7-day supply growth in percent, among tokens with at least one token of supply."
        testid="growth-card"
      >
        <GrowthCards cards={growth} />
      </Card>

      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-[1fr_360px]">
        <Card
          title="Supply league table"
          info="By supply value (supply × Chainlink price)."
          testid="league-card"
        >
          <div className="overflow-x-auto pt-3">
            <table className="sl-table compact">
              <thead>
                <tr>
                  <th>Stock token</th>
                  <th className="sl-num">Supply value</th>
                  <th className="sl-num max-sm:hidden">Share</th>
                  <th className="sl-num">7D net</th>
                </tr>
              </thead>
              <tbody>
                {top.map((r) => (
                  <tr key={r.a}>
                    <td>
                      <Link
                        href={`/stock/${r.symbol}`}
                        className="flex items-center gap-2"
                      >
                        <Coin
                          symbol={r.symbol}
                          hasLogo={STOCK_LOGOS.has(r.symbol)}
                          size={22}
                        />
                        <span className="max-w-[200px] truncate text-accent">
                          {r.company}
                        </span>
                      </Link>
                    </td>
                    <td className="sl-num">{usd(r.value)}</td>
                    <td className="sl-num max-sm:hidden">
                      {k.value
                        ? `${((r.value! / k.value) * 100).toFixed(2)}%`
                        : "—"}
                    </td>
                    <td
                      className={`sl-num ${r.net7d > 0 ? "sl-up" : r.net7d < 0 ? "sl-down" : "text-ink3"}`}
                    >
                      {signedTokens(r.net7d)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <Card title="Value share" testid="donut-card">
          <div className="p-5">
            <Donut
              label="Share of supply value by stock"
              parts={[
                ...top.map((r) => ({ label: r.symbol, value: r.value ?? 0 })),
                ...(otherValue > 0
                  ? [{ label: "Other", value: otherValue }]
                  : []),
              ]}
            />
          </div>
        </Card>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Card
          title="Net supply per day"
          info="All priced stock tokens: USD minted minus USD burned per UTC day, at current prices."
          testid="netday-card"
        >
          <div className="px-2 pb-4 pt-3">
            <DayBars
              days={daily.map((d) => d.day)}
              values={daily.map((d) => Math.round(d.mintUsd - d.burnUsd))}
              unit="usd"
              signed
              testid="netday-chart"
            />
          </div>
        </Card>
        <Card
          title="Supply of the largest stocks"
          info="Supply at the end of each UTC day, 100 = the first day shown."
          testid="lines-card"
        >
          <div className="px-2 pt-3">
            <MultiLine
              days={valueSeries.days}
              series={indexed}
              testid="lines-chart"
            />
          </div>
        </Card>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Card
          title="Net minted 7D by stock"
          info="Minted minus burned over 7 days, in USD at current prices. Ten largest by size."
          testid="netstock-card"
        >
          <ul className="grid gap-2 p-5">
            {netByStock.map(({ r, usd: v }) => (
              <li
                key={r.a}
                className="grid grid-cols-[64px_1fr_88px] items-center gap-3 text-[13px]"
              >
                <Link href={`/stock/${r.symbol}`} className="text-accent">
                  {r.symbol}
                </Link>
                <span className="relative h-4 rounded bg-subtle">
                  <span className="absolute inset-y-0 left-1/2 w-px bg-line" />
                  <span
                    className="absolute inset-y-0 rounded"
                    style={{
                      background: v >= 0 ? "#05417a" : "#ff4500",
                      width: `${(Math.abs(v) / maxAbs) * 50}%`,
                      ...(v >= 0 ? { left: "50%" } : { right: "50%" }),
                    }}
                  />
                </span>
                <span className={`sl-num ${v >= 0 ? "sl-up" : "sl-down"}`}>
                  {usd(v)}
                </span>
              </li>
            ))}
            {!netByStock.length ? (
              <li className="text-[13px] text-ink3">
                No priced stock token changed supply in the last 7 days.
              </li>
            ) : null}
          </ul>
        </Card>
        <Card
          title="Newest stock tokens"
          info="Most recent deployments by Robinhood's factory."
          testid="newest-card"
        >
          <ul className="divide-y divide-line px-5 pb-3 pt-2">
            {newest.map((r) => (
              <li key={r.a} className="flex items-center gap-3 py-2.5">
                <Coin
                  symbol={r.symbol}
                  hasLogo={STOCK_LOGOS.has(r.symbol)}
                  size={26}
                />
                <Link href={`/stock/${r.symbol}`} className="min-w-0 flex-1">
                  <span className="block truncate text-accent">
                    {r.company}
                  </span>
                  <span className="text-[12px] text-ink3">
                    {r.symbol} · created at block {int(r.created)}
                  </span>
                </Link>
                <span className="sl-num text-[13px]">{tokens(r.supply)}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card
        className="mt-6"
        title="Where these numbers come from"
        testid="sources-card"
      >
        <div className="grid grid-cols-1 gap-3 p-5 md:grid-cols-2 xl:grid-cols-4">
          <a
            className="sl-cite"
            href={explorerAddress(STOCK_FACTORY)}
            target="_blank"
            rel="noreferrer"
          >
            <span className="min-w-0">
              <span className="block text-[13px] font-medium">
                Robinhood stock-token factory
              </span>
              <span className="sl-mono text-ink3">{short(STOCK_FACTORY)}</span>
            </span>
          </a>
          <div className="sl-cite">
            <span className="min-w-0">
              <span className="block text-[13px] font-medium">
                Mint and burn logs
              </span>
              <span className="text-[12px] text-ink3">
                {int(s.mints)} mints · {int(s.burns)} burns, blocks{" "}
                {int(s.fromBlock)}–{int(s.toBlock)}
              </span>
            </span>
          </div>
          <a
            className="sl-cite"
            href={explorerAddress(ETH_USD_FEED)}
            target="_blank"
            rel="noreferrer"
          >
            <span className="min-w-0">
              <span className="block text-[13px] font-medium">
                Chainlink price feeds
              </span>
              <span className="text-[12px] text-ink3">
                {int(k.priced)} stock tokens priced
              </span>
            </span>
          </a>
          {bookLive() ? (
            <a
              className="sl-cite"
              href={explorerAddress(CONTRACTS.book)}
              target="_blank"
              rel="noreferrer"
            >
              <span className="min-w-0">
                <span className="block text-[13px] font-medium">
                  StockLedgerBook readings
                </span>
                <span className="sl-mono text-ink3">
                  {short(CONTRACTS.book)}
                </span>
              </span>
            </a>
          ) : (
            <div className="sl-cite">
              <span className="min-w-0">
                <span className="block text-[13px] font-medium">
                  StockLedgerBook
                </span>
                <span className="text-[12px] text-ink3">
                  Written and tested, not deployed yet
                </span>
              </span>
            </div>
          )}
        </div>
        <p className="px-5 pb-5 text-[12px] text-ink3">
          Events read to block {int(s.toBlock)} ({utc(s.toTime)}); first day
          shown {s.fromTime ? day(s.fromTime) : "—"}. Ledger self-check:{" "}
          {int(s.checks.tokensAgreed)} tokens agreed in the last round,{" "}
          {int(s.checks.tokensDisagreed.length)} disagreements logged. {LIMITS}
        </p>
      </Card>

      <Card
        className="mt-6"
        title="All stock tokens"
        right={
          <Link href="/board" className="sl-outline">
            Open the board
          </Link>
        }
        testid="all-card"
      >
        <div className="pt-4">
          <TokenTable rows={tableRows(rows)} pageSize={15} />
        </div>
      </Card>
      <p className="mt-4 text-[12px] text-ink3">
        {BRAND.name} shows data, not advice. A supply figure is not a safety
        guarantee.
      </p>
    </div>
  );
}
