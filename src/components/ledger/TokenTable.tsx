"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Coin } from "@/components/ui/Coin";
import { Spark } from "@/components/charts/Small";
import { int, pct, price, signedTokens, tokens, usd } from "@/lib/fmt";

export type TableRow = {
  a: string;
  symbol: string;
  company: string;
  hasLogo: boolean;
  supply: number;
  value: number | null;
  price: number | null;
  net1d: number;
  net7d: number;
  change7d: number | null;
  mints7d: number;
  burns7d: number;
  multiplier: number;
  spark: number[];
};

type Key = "company" | "value" | "supply" | "net7d" | "change7d" | "mints7d" | "burns7d" | "net1d";

/* The all-tokens table (reference: "Assets" table): sortable headers, zebra rows, sticky header, a pager, no side scroll on
   desktop (secondary columns drop out on smaller screens). */
export function TokenTable({ rows, pageSize = 25, testid = "token-table" }: { rows: TableRow[]; pageSize?: number; testid?: string }) {
  const [key, setKey] = useState<Key>("value");
  const [dir, setDir] = useState<1 | -1>(-1);
  const [page, setPage] = useState(0);
  const [q, setQ] = useState("");
  const sorted = useMemo(() => {
    const s = q.trim().toLowerCase();
    const list = s ? rows.filter((r) => r.symbol.toLowerCase().includes(s) || r.company.toLowerCase().includes(s)) : rows;
    const val = (r: TableRow): number | string => (key === "company" ? r.company.toLowerCase() : ((r[key] as number | null) ?? -Infinity));
    return [...list].sort((a, b) => {
      const x = val(a);
      const y = val(b);
      return (x < y ? -1 : x > y ? 1 : 0) * dir;
    });
  }, [rows, key, dir, q]);
  const pages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const view = sorted.slice(page * pageSize, page * pageSize + pageSize);
  const head = (k: Key, label: string, cls = "") => (
    <th className={cls} aria-sort={key === k ? (dir === 1 ? "ascending" : "descending") : undefined}>
      <button type="button" className="inline-flex items-center gap-1" onClick={() => (key === k ? setDir((d) => (d === 1 ? -1 : 1)) : (setKey(k), setDir(k === "company" ? 1 : -1)), setPage(0))}>
        {label}
        <span aria-hidden="true" className={key === k ? "text-accent" : "text-line"}>
          {key === k && dir === 1 ? "▲" : "▼"}
        </span>
      </button>
    </th>
  );
  return (
    <div data-testid={testid}>
      <div className="flex flex-wrap items-center gap-3 px-5 pb-3">
        <input value={q} onChange={(e) => (setQ(e.target.value), setPage(0))} placeholder="Filter by ticker or company" aria-label="Filter by ticker or company" className="h-8 w-full max-w-[260px] rounded-md border border-line bg-white px-3 text-[13px]" />
        <span className="text-[12px] text-ink3">
          {int(sorted.length)} official stock tokens · supply and changes read from the chain
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="sl-table">
          <thead>
            <tr>
              <th className="w-10">#</th>
              {head("company", "Stock token")}
              {head("value", "Supply value", "sl-num")}
              {head("supply", "Supply", "sl-num max-md:hidden")}
              {head("net1d", "24H net", "sl-num max-xl:hidden")}
              {head("net7d", "7D net", "sl-num")}
              {head("change7d", "7D %", "sl-num max-sm:hidden")}
              {head("mints7d", "Mints 7D", "sl-num max-lg:hidden")}
              {head("burns7d", "Burns 7D", "sl-num max-lg:hidden")}
              <th className="max-xl:hidden">30D supply</th>
            </tr>
          </thead>
          <tbody>
            {view.map((r, i) => (
              <tr key={r.a}>
                <td className="text-ink3">{page * pageSize + i + 1}</td>
                <td>
                  <Link href={`/stock/${r.symbol}`} className="flex min-w-0 items-center gap-3">
                    <Coin symbol={r.symbol} hasLogo={r.hasLogo} />
                    <span className="min-w-0">
                      <span className="block max-w-[220px] truncate text-accent">{r.company}</span>
                      <span className="text-[12px] text-ink3">
                        {r.symbol}
                        {r.price !== null ? ` · ${price(r.price)}` : " · no feed"}
                      </span>
                    </span>
                  </Link>
                </td>
                <td className="sl-num">{r.value === null ? <span className="text-ink3">—</span> : usd(r.value)}</td>
                <td className="sl-num max-md:hidden">
                  {tokens(r.supply)}
                  {r.multiplier !== 1 && r.multiplier !== 0 ? <span className="ml-1 sl-tag" title="Display multiplier set by the issuer (uiMultiplier); shown, not applied">×{r.multiplier.toFixed(4).replace(/\.?0+$/, "")}</span> : null}
                </td>
                <td className={`sl-num max-xl:hidden ${r.net1d > 0 ? "sl-up" : r.net1d < 0 ? "sl-down" : "text-ink3"}`}>{signedTokens(r.net1d)}</td>
                <td className={`sl-num ${r.net7d > 0 ? "sl-up" : r.net7d < 0 ? "sl-down" : "text-ink3"}`}>{signedTokens(r.net7d)}</td>
                <td className={`sl-num max-sm:hidden ${r.change7d === null ? "text-ink3" : r.change7d >= 0 ? "sl-up" : "sl-down"}`}>{pct(r.change7d)}</td>
                <td className="sl-num max-lg:hidden">{int(r.mints7d)}</td>
                <td className="sl-num max-lg:hidden">{int(r.burns7d)}</td>
                <td className="max-xl:hidden">
                  <Spark values={r.spark} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-end gap-3 px-5 py-3 text-[13px] text-ink3">
        <span>
          Page {page + 1} of {pages}
        </span>
        <button type="button" className="sl-round" aria-label="Previous page" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
          ‹
        </button>
        <button type="button" className="sl-round" aria-label="Next page" disabled={page >= pages - 1} onClick={() => setPage((p) => p + 1)}>
          ›
        </button>
      </div>
    </div>
  );
}
