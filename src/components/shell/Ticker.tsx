import Link from "next/link";
import type { BoardRow } from "@/lib/server/views";
import { pct, tokens } from "@/lib/fmt";

/*
 * Marquee strip under the top bar (MOTION 1): each official stock token with its supply and 7-day supply change, read from the
 * chain. Two copies of the list scroll left in 150 s and pause on hover or focus; under reduced motion it stands still and
 * scrolls by hand.
 */
export function Ticker({ rows }: { rows: BoardRow[] }) {
  if (!rows.length) return <div className="sl-ticker" />;
  const items = (copy: number) =>
    rows.map((r) => (
      <Link key={`${copy}-${r.a}`} href={`/stock/${r.symbol}`} className="sl-tick" tabIndex={copy ? -1 : 0} aria-hidden={copy ? true : undefined}>
        <span className="code">{r.symbol}</span>
        <span>{tokens(r.supply, 0)}</span>
        <span className={r.change7d === null ? "text-ink3" : r.change7d >= 0 ? "sl-up" : "sl-down"}>{r.change7d === null ? "—" : `${r.change7d >= 0 ? "▲" : "▼"} ${pct(Math.abs(r.change7d)).replace("+", "")}`}</span>
      </Link>
    ));
  return (
    <div className="sl-ticker" aria-label="Supply and 7-day supply change per stock token" data-testid="ticker">
      <div className="sl-ticker-track">
        {items(0)}
        {items(1)}
      </div>
    </div>
  );
}
