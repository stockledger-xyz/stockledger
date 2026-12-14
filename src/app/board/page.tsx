import Link from "next/link";
import { Card, Kpi } from "@/components/ui/Card";
import { PageHead } from "@/components/ui/PageHead";
import { SupplyChart } from "@/components/ledger/SupplyChart";
import { TokenTable } from "@/components/ledger/TokenTable";
import { int, usd, utc } from "@/lib/fmt";
import { LIMITS, pageMeta } from "@/lib/seo";
import { chartData, tableRows } from "@/lib/server/pagedata";
import { board, fresh, kpis, status } from "@/lib/server/views";

export const dynamic = "force-dynamic";
export const metadata = pageMeta({
  path: "/board",
  title: "Supply board: every official Robinhood stock token, minted and burned",
  description: "Supply, Chainlink value and 1, 7 and 30-day net supply change of every official Robinhood stock token on Robinhood Chain, with mint and burn counts, read from the chain.",
});

export default async function BoardPage() {
  const l = await fresh();
  const rows = board(l);
  const k = kpis(l, rows);
  const s = status(l);
  return (
    <>
      <div className="sl-page" data-testid="board">
        <PageHead title="Supply Board">
          All {int(k.tokens)} tokens Robinhood&apos;s stock-token factory has deployed, recognised by the factory and the proxy code, never by
          ticker. Supply is <code className="sl-mono">totalSupply()</code> at block {int(s.supplyBlock)}; changes are mint and burn logs to block {int(s.toBlock)} ({utc(s.toTime)}). See{" "}
          <Link href="/method">how it is read</Link>.
        </PageHead>
        <div className="sl-kpis">
          <Kpi label="Supply Value" value={usd(k.value)} delta={{ v: k.valueChange7d, note: "from 7d ago" }} />
          <Kpi label="With Supply" value={int(k.withSupply)} delta={{ v: null, note: `of ${int(k.tokens)} deployed` }} />
          <Kpi label="Priced" value={int(k.priced)} delta={{ v: null, note: "bound Chainlink feeds" }} />
          <Kpi label="Mints 7D" value={int(k.mints7d)} delta={{ v: k.mintChange, note: "USD vs prior 7d" }} />
          <Kpi label="Burns 7D" value={int(k.burns7d)} delta={{ v: k.burnChange, note: "USD vs prior 7d" }} />
        </div>
        <Card className="mt-8" title="Mints and burns per day" testid="board-chart">
          <SupplyChart data={chartData(l, rows, ["mints", "burns", "net", "value"])} initial="mints" />
        </Card>
        <Card className="mt-6" title="Stock tokens" testid="board-table">
          <div className="pt-4">
            <TokenTable rows={tableRows(rows)} pageSize={50} />
          </div>
        </Card>
        <p className="mt-4 text-[12px] leading-[18px] text-ink3">{LIMITS}</p>
      </div>
    </>
  );
}
