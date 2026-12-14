import Link from "next/link";
import { explorerAddress, explorerTx } from "@/config/brand";
import { ETH_USD_FEED, PROXY_CODEHASH, STOCK_BEACON, STOCK_FACTORY } from "@/config/chainfacts";
import { CONTRACTS, EVIDENCE_TXS, PARAMS, POWERS, bookLive } from "@/config/contracts";
import { BOOK_BYTECODE } from "@/lib/abi";
import { Card } from "@/components/ui/Card";
import { Crumbs, PageHead } from "@/components/ui/PageHead";
import { int, utc } from "@/lib/fmt";
import { LIMITS, pageMeta } from "@/lib/seo";
import { fresh, status } from "@/lib/server/views";

export const dynamic = "force-dynamic";
export const metadata = pageMeta({
  path: "/evidence",
  title: "Evidence: the addresses, contract and checks behind Stock Ledger",
  description: "Every address Stock Ledger reads, the StockLedgerBook contract and its fixed parameters, the ledger's own supply self-check, and what is and is not on chain yet.",
});

function Addr({ a, label }: { a: string; label: string }) {
  return (
    <div className="grid grid-cols-1 gap-1 py-2.5 sm:grid-cols-[240px_1fr]">
      <dt className="text-ink3">{label}</dt>
      <dd className="min-w-0">
        <a className="sl-link sl-mono [overflow-wrap:anywhere]" href={explorerAddress(a)} target="_blank" rel="noreferrer">
          {a}
        </a>
      </dd>
    </div>
  );
}

export default async function EvidencePage() {
  const l = await fresh();
  const s = status(l);
  return (
    <>
      <Crumbs items={[["Overview", "/"], ["Evidence", null]]} />
      <div className="sl-page" data-testid="evidence">
        <PageHead title="Evidence">
          What every figure on this site rests on, with the address or block to check it yourself. Machine-readable: <a href="/api/proof">/api/proof</a>.
        </PageHead>

        <Card className="mt-8" title="Rebuild it yourself" testid="ev-rebuild">
          <p className="p-5 pt-3 text-[14px] leading-[22px] text-ink2">
            The quickest check needs no wallet: <Link href="/#rebuild" className="sl-link">the rebuild</Link> reads one stock token&apos;s mints and burns from the chain in your
            browser and compares them with its totalSupply() at the same block. If the numbers do not agree to the last unit, it says so and flags the day.
          </p>
        </Card>

        <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-2">
          <Card title="Addresses read on chain" testid="ev-addresses">
            <dl className="divide-y divide-line px-5 pb-3 pt-2 text-[13px]">
              <Addr label="Robinhood stock-token factory" a={STOCK_FACTORY} />
              <Addr label="Stock-token beacon" a={STOCK_BEACON} />
              <Addr label="Reference token (AAPL)" a={PARAMS.referenceToken} />
              <Addr label="Chainlink ETH / USD (reference feed)" a={ETH_USD_FEED} />
              <Addr label="Chainlink feed owner" a={PARAMS.feedOwner} />
              <div className="grid grid-cols-1 gap-1 py-2.5 sm:grid-cols-[240px_1fr]">
                <dt className="text-ink3">Stock-token proxy code hash</dt>
                <dd className="sl-mono [overflow-wrap:anywhere]">{PROXY_CODEHASH}</dd>
              </div>
            </dl>
          </Card>
          <Card title="Ledger self-check" info="At every refresh the server reads totalSupply() of every token again and compares it with the last reading plus the mints minus the burns it saw in between." testid="ev-selfcheck">
            <dl className="divide-y divide-line px-5 pb-3 pt-2 text-[13px]">
              <div className="flex justify-between gap-3 py-2.5"><dt className="text-ink3">Events read</dt><dd>blocks {int(s.fromBlock)}–{int(s.toBlock)}</dd></div>
              <div className="flex justify-between gap-3 py-2.5"><dt className="text-ink3">Up to</dt><dd>{utc(s.toTime)}</dd></div>
              <div className="flex justify-between gap-3 py-2.5"><dt className="text-ink3">Mints / burns seen</dt><dd>{int(s.mints)} / {int(s.burns)}</dd></div>
              <div className="flex justify-between gap-3 py-2.5"><dt className="text-ink3">Same-transaction round trips</dt><dd>{int(s.sameTx)} (left out of counts)</dd></div>
              <div className="flex justify-between gap-3 py-2.5"><dt className="text-ink3">Self-check rounds since start</dt><dd>{int(s.checks.rounds)}</dd></div>
              <div className="flex justify-between gap-3 py-2.5"><dt className="text-ink3">Tokens agreed, last round</dt><dd>{int(s.checks.tokensAgreed)}</dd></div>
              <div className="flex justify-between gap-3 py-2.5"><dt className="text-ink3">Disagreements logged</dt><dd className={s.checks.tokensDisagreed.length ? "sl-down" : ""}>{int(s.checks.tokensDisagreed.length)}</dd></div>
            </dl>
            {s.checks.tokensDisagreed.length ? (
              <ul className="px-5 pb-4 text-[12px] text-ink3">
                {s.checks.tokensDisagreed.slice(0, 10).map((d) => (
                  <li key={d.token + d.block}>
                    {d.token} at block {int(d.block)}: expected {d.expected}, read {d.read}
                  </li>
                ))}
              </ul>
            ) : null}
          </Card>
        </div>

        <Card className="mt-6" title="StockLedgerBook" testid="ev-book">
          <div className="grid gap-4 p-5 pt-3 text-[13px]">
            <p className="text-[14px] leading-[22px] text-ink2">
              {bookLive() ? (
                <>
                  Deployed at{" "}
                  <a className="sl-link sl-mono" href={explorerAddress(CONTRACTS.book)} target="_blank" rel="noreferrer">
                    {CONTRACTS.book}
                  </a>{" "}
                  in block {int(CONTRACTS.deployBlock)}.
                </>
              ) : (
                "Written and tested, not deployed yet. Nothing below has happened on chain; the parameters are what the deployment will use."
              )}
            </p>
            <dl className="divide-y divide-line">
              <div className="grid grid-cols-1 gap-1 py-2 sm:grid-cols-[240px_1fr]"><dt className="text-ink3">Constructor</dt><dd className="sl-mono [overflow-wrap:anywhere]">factory {PARAMS.factory}, referenceToken {PARAMS.referenceToken}, referenceFeed {PARAMS.referenceFeed}, minGap {PARAMS.minGap}</dd></div>
              <div className="grid grid-cols-1 gap-1 py-2 sm:grid-cols-[240px_1fr]"><dt className="text-ink3">Creation code sha256</dt><dd className="sl-mono [overflow-wrap:anywhere]">{BOOK_BYTECODE.sha256}</dd></div>
              <div className="grid grid-cols-1 gap-1 py-2 sm:grid-cols-[240px_1fr]"><dt className="text-ink3">Compiler</dt><dd>solc 0.8.30, optimizer on</dd></div>
            </dl>
            <div>
              <p className="font-medium">Who can do what</p>
              <ul className="mt-2 grid list-disc gap-1.5 pl-5 text-ink2">
                {POWERS.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </div>
            <div>
              <p className="font-medium">Tests in the repository</p>
              <p className="mt-1 text-ink2">
                Unit and hostile-input tests (a copied proxy with an official uid, a token the factory does not list, a feed with the wrong owner or description), a fuzzed
                mint and burn sequence that must reconcile, four invariants, and tests on a fork of Robinhood Chain mainnet that record real stock tokens, bind their real
                Chainlink feeds and mint to the book and burn from it with the real minter and burner. Run them with <code className="sl-mono">forge test</code>.
              </p>
            </div>
          </div>
        </Card>

        <Card className="mt-6" title="Team transactions" testid="ev-team">
          {EVIDENCE_TXS.length ? (
            <ul className="divide-y divide-line px-5 pb-3 pt-2 text-[13px]">
              {EVIDENCE_TXS.map((t) => (
                <li key={t.hash} className="flex flex-wrap gap-3 py-2">
                  <a className="sl-link sl-mono" href={explorerTx(t.hash)} target="_blank" rel="noreferrer">
                    {t.hash.slice(0, 12)}…
                  </a>
                  <span>{t.what}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="p-5 pt-3 text-[13px] text-ink3">None yet. The first readings and feed bindings are prepared and will be listed here once they are sent.</p>
          )}
        </Card>
        <p className="mt-4 text-[12px] leading-[18px] text-ink3">{LIMITS}</p>
      </div>
    </>
  );
}
