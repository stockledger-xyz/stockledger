"use client";

import { useState } from "react";
import Link from "next/link";
import { Coin } from "@/components/ui/Coin";
import { Spark } from "@/components/charts/Small";
import { pct, signedTokens, usd } from "@/lib/fmt";

export type GrowthCard = { symbol: string; company: string; hasLogo: boolean; change7d: number; net7d: number; value: number | null; spark: number[] };

/* "Fastest growing supply" (reference: "Fastest growing" cards with a round-button pager). */
export function GrowthCards({ cards, per = 4 }: { cards: GrowthCard[]; per?: number }) {
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(cards.length / per));
  if (!cards.length) return <p className="px-5 py-8 text-[13px] text-ink3">No stock token grew its supply in the last 7 days.</p>;
  return (
    <div data-testid="growth">
      <div className="flex items-center justify-end gap-2 px-5">
        <span className="text-[12px] text-ink3">
          {page + 1}/{pages}
        </span>
        <button type="button" className="sl-round" aria-label="Previous" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
          ‹
        </button>
        <button type="button" className="sl-round" aria-label="Next" disabled={page >= pages - 1} onClick={() => setPage((p) => p + 1)}>
          ›
        </button>
      </div>
      <div className="grid grid-cols-1 gap-3 p-5 sm:grid-cols-2 xl:grid-cols-4">
        {cards.slice(page * per, page * per + per).map((c) => (
          <Link key={c.symbol} href={`/stock/${c.symbol}`} className="sl-cite !items-stretch !opacity-100 flex-col !gap-2 p-4">
            <span className="flex items-center gap-2">
              <Coin symbol={c.symbol} hasLogo={c.hasLogo} size={24} />
              <span className="min-w-0 flex-1 truncate text-accent">{c.company}</span>
              <span className="sl-tag">{c.symbol}</span>
            </span>
            <span className="flex items-end justify-between gap-2">
              <span>
                <span className="block text-[12px] text-ink3">Supply 7D</span>
                <span className="sl-up text-[20px] font-normal">{pct(c.change7d)}</span>
              </span>
              <Spark values={c.spark} w={88} h={32} />
            </span>
            <span className="text-[12px] text-ink3">
              {signedTokens(c.net7d)} tokens{c.value !== null ? ` · value ${usd(c.value)}` : ""}
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
