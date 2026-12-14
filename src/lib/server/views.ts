import "server-only";
import { dailyNet, dailySupply, pctChange, price8, sumHours, toTokens, weekHourGrid } from "@/lib/ledger-math";
import { ledger, refresh, rowsOf, type Ledger, type TokenInfo } from "@/lib/server/ledger";

/*
 * What the pages show, computed from the ledger. "Now" is the time of the last block the ledger has read (never the wall clock),
 * so every window is a window of chain time. USD values use each token's Chainlink answer (8 decimals) as read at the same
 * refresh; tokens without a bound feed have no USD value and are counted apart.
 */

export type BoardRow = {
  a: string;
  symbol: string;
  name: string;
  company: string;
  supply: number;
  multiplier: number;
  price: number | null;
  priceAt: number | null;
  feed: string | null;
  feedDescription: string | null;
  value: number | null;
  net1d: number;
  net7d: number;
  net30d: number;
  mints7d: number;
  burns7d: number;
  mintTokens7d: number;
  burnTokens7d: number;
  change7d: number | null;
  change1d: number | null;
  events30d: number;
  created: number;
  spark: number[];
};

export const company = (name: string) => name.replace(/\s*•\s*Robinhood Token\s*$/i, "").trim();
const HOUR = 3600;

export function nowHour(l: Ledger) {
  return Math.floor(l.anchor[1] / HOUR);
}

export async function fresh(): Promise<Ledger> {
  const l = ledger();
  // A first request on a cold process waits for the first extension a little; later ones read what is there.
  // STOCKLEDGER_NO_LIVE=1 (tests, local end-to-end runs) serves the snapshot as it is, with no chain reads at all.
  if (!l.refreshedAt && l.tokens.length && process.env.STOCKLEDGER_NO_LIVE !== "1") await Promise.race([refresh(), new Promise((r) => setTimeout(r, 4_000))]);
  return l;
}

export function row(l: Ledger, t: TokenInfo): BoardRow {
  const rows = rowsOf(l, t.a);
  const nh = nowHour(l) + 1;
  const supplyRaw = BigInt(t.supply);
  const d1 = sumHours(rows, nh - 24, nh);
  const d7 = sumHours(rows, nh - 24 * 7, nh);
  const d30 = sumHours(rows, nh - 24 * 30, nh);
  const supply = toTokens(supplyRaw);
  const price = t.feed ? price8(t.feed.answer) : null;
  const lastDay = Math.floor((nh - 1) / 24);
  const spark = dailySupply(rows, supplyRaw, nh, lastDay - 29, lastDay).map(toTokens);
  return {
    a: t.a,
    symbol: t.symbol,
    name: t.name,
    company: company(t.name),
    supply,
    multiplier: Number(BigInt(t.multiplier || "0")) / 1e18,
    price,
    priceAt: t.feed?.updatedAt ?? null,
    feed: t.feed?.feed ?? null,
    feedDescription: t.feed?.description ?? null,
    value: price === null ? null : supply * price,
    net1d: toTokens(d1.netRaw),
    net7d: toTokens(d7.netRaw),
    net30d: toTokens(d30.netRaw),
    mints7d: d7.mintCount,
    burns7d: d7.burnCount,
    mintTokens7d: toTokens(d7.mintRaw),
    burnTokens7d: toTokens(d7.burnRaw),
    change7d: pctChange(supplyRaw, d7.netRaw),
    change1d: pctChange(supplyRaw, d1.netRaw),
    events30d: d30.mintCount + d30.burnCount,
    created: t.created,
    spark,
  };
}

export function board(l: Ledger): BoardRow[] {
  return l.tokens.map((t) => row(l, t)).sort((a, b) => (b.value ?? -1) - (a.value ?? -1) || b.supply - a.supply);
}

export function kpis(l: Ledger, rows: BoardRow[]) {
  const nh = nowHour(l) + 1;
  const priced = rows.filter((r) => r.price !== null);
  let mintUsd = 0;
  let burnUsd = 0;
  let prevMintUsd = 0;
  let prevBurnUsd = 0;
  let valueStart = 0;
  for (const r of priced) {
    const rws = rowsOf(l, r.a);
    const prev = sumHours(rws, nh - 24 * 14, nh - 24 * 7);
    mintUsd += r.mintTokens7d * r.price!;
    burnUsd += r.burnTokens7d * r.price!;
    prevMintUsd += toTokens(prev.mintRaw) * r.price!;
    prevBurnUsd += toTokens(prev.burnRaw) * r.price!;
    valueStart += (r.supply - r.net7d) * r.price!;
  }
  const value = priced.reduce((s, r) => s + r.value!, 0);
  return {
    tokens: rows.length,
    withSupply: rows.filter((r) => r.supply > 0).length,
    priced: priced.length,
    value,
    valueChange7d: valueStart > 0 ? ((value - valueStart) / valueStart) * 100 : null,
    mintUsd7d: mintUsd,
    burnUsd7d: burnUsd,
    netUsd7d: mintUsd - burnUsd,
    mintChange: prevMintUsd > 0 ? ((mintUsd - prevMintUsd) / prevMintUsd) * 100 : null,
    burnChange: prevBurnUsd > 0 ? ((burnUsd - prevBurnUsd) / prevBurnUsd) * 100 : null,
    mints7d: rows.reduce((s, r) => s + r.mints7d, 0),
    burns7d: rows.reduce((s, r) => s + r.burns7d, 0),
  };
}

/** Daily series for a chart: one entry per token (top N by value + "Other stocks"), values per day. */
export type Series = { key: string; label: string; values: number[] };
export type Metric = "value" | "net" | "mints" | "burns";

export function seriesFor(l: Ledger, rows: BoardRow[], metric: Metric, topN = 12, days = 30) {
  const nh = nowHour(l) + 1;
  const lastDay = Math.floor((nh - 1) / 24);
  const firstDay = Math.max(lastDay - days + 1, Math.ceil(l.startTime / 86400));
  const len = lastDay - firstDay + 1;
  const ranked = [...rows].filter((r) => (metric === "value" || metric === "net" ? r.price !== null : true)).sort((a, b) => score(b, metric) - score(a, metric));
  const top = ranked.slice(0, topN);
  const rest = ranked.slice(topN);
  const valuesOf = (r: BoardRow): number[] => {
    const rws = rowsOf(l, r.a);
    if (metric === "value") return dailySupply(rws, BigInt(l.byAddress.get(r.a)!.supply), nh, firstDay, lastDay).map((s) => toTokens(s) * (r.price ?? 0));
    const net = dailyNet(rws, firstDay, lastDay);
    if (metric === "net") return net.map((d) => toTokens(d.mint - d.burn) * r.price!);
    if (metric === "mints") return net.map((d) => d.mintCount);
    return net.map((d) => d.burnCount);
  };
  const series: Series[] = top.map((r) => ({ key: r.symbol, label: r.symbol, values: valuesOf(r) }));
  if (rest.length) {
    const other = new Array<number>(len).fill(0);
    for (const r of rest) valuesOf(r).forEach((v, i) => (other[i] += v));
    series.push({ key: "OTHER", label: `Other ${rest.length}`, values: other });
  }
  const days0 = Array.from({ length: len }, (_, i) => (firstDay + i) * 86400);
  return { days: days0, series, firstDay, lastDay };
}

function score(r: BoardRow, metric: Metric) {
  if (metric === "value") return r.value ?? 0;
  if (metric === "net") return Math.abs(r.net30d * (r.price ?? 0));
  return r.events30d;
}

export function windowGrid(l: Ledger, a: string | null, days = 30) {
  const nh = nowHour(l) + 1;
  const from = nh - days * 24;
  const mints = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
  const burns = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
  const list = a ? [a] : l.tokens.map((t) => t.a);
  for (const x of list) {
    const g = weekHourGrid(rowsOf(l, x), from, nh);
    for (let d = 0; d < 7; d++) for (let h = 0; h < 24; h++) {
      mints[d][h] += g.mints[d][h];
      burns[d][h] += g.burns[d][h];
    }
  }
  return { mints, burns, fromTime: from * HOUR, toTime: nh * HOUR };
}

export function dailyTotals(l: Ledger, a: string | null, days = 30) {
  const nh = nowHour(l) + 1;
  const lastDay = Math.floor((nh - 1) / 24);
  const firstDay = Math.max(lastDay - days + 1, Math.ceil(l.startTime / 86400));
  const list = a ? [a] : l.tokens.map((t) => t.a);
  const out = Array.from({ length: lastDay - firstDay + 1 }, (_, i) => ({ day: (firstDay + i) * 86400, mintCount: 0, burnCount: 0, mintUsd: 0, burnUsd: 0, mintTokens: 0, burnTokens: 0 }));
  for (const x of list) {
    const t = l.byAddress.get(x)!;
    const p = t.feed ? price8(t.feed.answer) : null;
    dailyNet(rowsOf(l, x), firstDay, lastDay).forEach((d, i) => {
      out[i].mintCount += d.mintCount;
      out[i].burnCount += d.burnCount;
      out[i].mintTokens += toTokens(d.mint);
      out[i].burnTokens += toTokens(d.burn);
      if (p !== null) {
        out[i].mintUsd += toTokens(d.mint) * p;
        out[i].burnUsd += toTokens(d.burn) * p;
      }
    });
  }
  return out;
}

export function findToken(l: Ledger, q: string): TokenInfo | null {
  const s = decodeURIComponent(q).trim();
  if (/^0x[0-9a-fA-F]{40}$/.test(s)) return l.byAddress.get(s.toLowerCase()) ?? null;
  return l.bySymbol.get(s.toUpperCase()) ?? null;
}

export function status(l: Ledger) {
  return {
    snapshotBuiltAt: l.snapshotBuiltAt,
    fromBlock: l.startBlock,
    fromTime: l.startTime,
    toBlock: l.cursor - 1,
    toTime: l.anchor[1],
    supplyBlock: l.supplyBlock,
    refreshedAt: l.refreshedAt || null,
    lastError: l.lastError ? "a refresh failed; the ledger keeps the last good state" : null,
    mints: l.counts.mints,
    burns: l.counts.burns,
    sameTx: l.sameTx.length,
    checks: l.checks,
  };
}
