import Link from "next/link";
import { explorerAddress, explorerTx } from "@/config/brand";
import { CONTRACTS, PARAMS, bookLive } from "@/config/contracts";
import { Card } from "@/components/ui/Card";
import { Crumbs, PageHead } from "@/components/ui/PageHead";
import { exact, int, short } from "@/lib/fmt";
import { pageMeta } from "@/lib/seo";
import { ledger } from "@/lib/server/ledger";
import { readings } from "@/lib/server/readings";

export const dynamic = "force-dynamic";
export const metadata = pageMeta({
  path: "/readings",
  title: "On-chain supply readings on StockLedgerBook",
  description: "Supply readings and Chainlink feed bindings written on the StockLedgerBook contract on Robinhood Chain: who wrote them, at which block, and what the contract read.",
});

export default async function ReadingsPage() {
  const r = await readings();
  const l = ledger();
  const sym = (a: string) => l.byAddress.get(a)?.symbol ?? short(a);
  return (
    <>
      <Crumbs items={[["Overview", "/"], ["On-chain Readings", null]]} />
      <div className="sl-page" data-testid="readings">
        <PageHead title="On-chain Readings">
          Anyone can ask StockLedgerBook to read a stock token&apos;s totalSupply() and keep it, at most once per {int(PARAMS.minGap)} blocks per token. Two readings
          a day apart are what the <Link href="/#rebuild">rebuild</Link> checks the logged mints and burns against.
        </PageHead>
        {!bookLive() ? (
          <Card className="mt-8" title="Not deployed yet">
            <p className="p-5 pt-3 text-[14px] leading-[22px] text-ink2">
              StockLedgerBook is written and tested (unit, fuzz, invariant and mainnet-fork tests) but the owner has not deployed it, so there are no readings and no
              feed bindings on chain. Until then the rebuild checks every mint and burn since a token was created against its supply now. Contract parameters
              and powers: <Link href="/evidence" className="sl-link">Evidence</Link>.
            </p>
          </Card>
        ) : (
          <>
            <p className="mt-4 text-[13px] text-ink3">
              Contract{" "}
              <a className="sl-link sl-mono" href={explorerAddress(CONTRACTS.book)} target="_blank" rel="noreferrer">
                {CONTRACTS.book}
              </a>{" "}
              · read to block {int(r.head)} {r.error ? "· the last read failed; showing the previous one" : ""}
            </p>
            <Card className="mt-6" title={`Supply readings (${int(r.readings.length)})`} testid="readings-table">
              <div className="overflow-x-auto pt-3">
                <table className="sl-table compact">
                  <thead>
                    <tr>
                      <th>Stock</th>
                      <th>Block</th>
                      <th className="sl-num">totalSupply()</th>
                      <th className="max-md:hidden">Written by</th>
                      <th>Transaction</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...r.readings].reverse().slice(0, 300).map((x) => (
                      <tr key={x.tx + x.logIndex}>
                        <td>
                          <Link className="sl-link" href={`/stock/${sym(x.token)}`}>
                            {sym(x.token)}
                          </Link>
                        </td>
                        <td>{int(x.block)}</td>
                        <td className="sl-num">{exact(x.supply)}</td>
                        <td className="sl-mono max-md:hidden">{short(x.recorder)}</td>
                        <td>
                          <a className="sl-link sl-mono" href={explorerTx(x.tx)} target="_blank" rel="noreferrer">
                            {short(x.tx)}
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
            <Card className="mt-6" title={`Feed bindings (${int(r.bindings.length)})`}>
              <ul className="divide-y divide-line px-5 pb-3 pt-2 text-[13px]">
                {r.bindings.map((b) => (
                  <li key={b.tx + b.token} className="flex flex-wrap gap-3 py-2">
                    <span className="w-16 text-accent">{sym(b.token)}</span>
                    <a className="sl-link sl-mono" href={explorerAddress(b.feed)} target="_blank" rel="noreferrer">
                      {short(b.feed)}
                    </a>
                    <span className="text-ink3">block {int(b.block)}</span>
                    <a className="sl-link sl-mono ml-auto" href={explorerTx(b.tx)} target="_blank" rel="noreferrer">
                      {short(b.tx)}
                    </a>
                  </li>
                ))}
                {!r.bindings.length ? <li className="py-3 text-ink3">No feed bound yet.</li> : null}
              </ul>
            </Card>
          </>
        )}
      </div>
    </>
  );
}
