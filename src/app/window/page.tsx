import Link from "next/link";
import { Card, Kpi } from "@/components/ui/Card";
import { PageHead } from "@/components/ui/PageHead";
import { Heatmap } from "@/components/ledger/Heatmap";
import { DayBars } from "@/components/charts/Small";
import { int, utc } from "@/lib/fmt";
import { LIMITS, pageMeta } from "@/lib/seo";
import { dailyTotals, fresh, windowGrid } from "@/lib/server/views";

export const dynamic = "force-dynamic";
export const metadata = pageMeta({
  path: "/window",
  title: "Mint window: when Robinhood stock tokens are minted and burned",
  description: "Mints and burns of all official Robinhood stock tokens by weekday and hour (UTC) over 30 days, and per UTC day, read from Robinhood Chain.",
});

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export default async function WindowPage() {
  const l = await fresh();
  const g = windowGrid(l, null);
  const daily = dailyTotals(l, null);
  const busiest = (m: number[][]) => {
    let best = [0, 0, 0];
    m.forEach((row, d) => row.forEach((v, h) => v > best[2] && (best = [d, h, v])));
    return best;
  };
  const bm = busiest(g.mints);
  const bb = busiest(g.burns);
  const weekend = [0, 6].reduce((s, d) => s + g.mints[d].reduce((a, b) => a + b, 0) + g.burns[d].reduce((a, b) => a + b, 0), 0);
  const all = g.mints.flat().reduce((a, b) => a + b, 0) + g.burns.flat().reduce((a, b) => a + b, 0);
  return (
    <>
      <div className="sl-page" data-testid="window">
        <PageHead title="Mint Window">
          When stock tokens are minted and burned, all official tokens together, from {utc(g.fromTime)} to {utc(g.toTime)}. Each event is placed in its hour by block
          time (interpolated within 100,000-block windows). One stock: open it from the <Link href="/board">board</Link>.
        </PageHead>
        <div className="sl-kpis">
          <Kpi label="Events" value={int(all)} delta={{ v: null, note: "mints + burns, 30 days" }} />
          <Kpi label="Busiest Mint Hour" value={`${String(bm[1]).padStart(2, "0")}:00`} delta={{ v: null, note: `${DAYS[bm[0]]} UTC, ${int(bm[2])} mints` }} />
          <Kpi label="Busiest Burn Hour" value={`${String(bb[1]).padStart(2, "0")}:00`} delta={{ v: null, note: `${DAYS[bb[0]]} UTC, ${int(bb[2])} burns` }} />
          <Kpi label="On Weekends" value={all ? `${((weekend / all) * 100).toFixed(1)}%` : "—"} delta={{ v: null, note: "of events, Sat + Sun UTC" }} />
        </div>
        <Card className="mt-8" title="Weekday × hour (UTC)" testid="window-heat">
          <Heatmap mints={g.mints} burns={g.burns} />
        </Card>
        <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-2">
          <Card title="Mints per day" testid="window-mints">
            <div className="px-2 pb-4 pt-3">
              <DayBars days={daily.map((d) => d.day)} values={daily.map((d) => d.mintCount)} unit="count" />
            </div>
          </Card>
          <Card title="Burns per day" testid="window-burns">
            <div className="px-2 pb-4 pt-3">
              <DayBars days={daily.map((d) => d.day)} values={daily.map((d) => d.burnCount)} unit="count" />
            </div>
          </Card>
        </div>
        <p className="mt-4 text-[12px] leading-[18px] text-ink3">{LIMITS}</p>
      </div>
    </>
  );
}
