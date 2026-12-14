import "server-only";
import { STOCK_LOGOS } from "@/config/stock-logos.generated";
import type { TableRow } from "@/components/ledger/TokenTable";
import type { MetricData, MetricKey } from "@/components/ledger/SupplyChart";
import type { Ledger } from "@/lib/server/ledger";
import { seriesFor, type BoardRow } from "@/lib/server/views";

/* Shapes the server views into the props the client components take (small, serialisable). */

export const tableRows = (rows: BoardRow[]): TableRow[] =>
  rows.map((r) => ({
    a: r.a,
    symbol: r.symbol,
    company: r.company,
    hasLogo: STOCK_LOGOS.has(r.symbol),
    supply: r.supply,
    value: r.value,
    price: r.price,
    net1d: r.net1d,
    net7d: r.net7d,
    change7d: r.change7d,
    mints7d: r.mints7d,
    burns7d: r.burns7d,
    multiplier: r.multiplier,
    spark: r.spark.filter((_, i, all) => i % 2 === 0 || i === all.length - 1).map((v) => Math.round(v * 100) / 100),
  }));

export function chartData(l: Ledger, rows: BoardRow[], keys: MetricKey[] = ["value", "net", "mints", "burns"], topN = 12) {
  const out: Partial<Record<MetricKey, MetricData>> = {};
  for (const k of keys) {
    const s = seriesFor(l, rows, k, topN);
    out[k] = { days: s.days, series: s.series.map((x) => ({ ...x, values: x.values.map((v) => Math.round(v * 100) / 100) })) };
  }
  return out;
}

export const rebuildTokens = (rows: BoardRow[]) =>
  rows.filter((r) => r.supply > 0).map((r) => ({ a: r.a, symbol: r.symbol, company: r.company, created: r.created, hasLogo: STOCK_LOGOS.has(r.symbol) }));
