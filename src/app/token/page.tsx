import Link from "next/link";
import { BRAND, TOKEN, buyUrl, chartUrl } from "@/config/brand";
import { Card } from "@/components/ui/Card";
import { Crumbs, PageHead } from "@/components/ui/PageHead";
import { CopyCa } from "@/components/ledger/CopyCa";
import { pageMeta } from "@/lib/seo";

export const dynamic = "force-static";
export const metadata = pageMeta({
  path: "/token",
  title: `${BRAND.symbol}, the ${BRAND.name} token`,
  description: `${BRAND.symbol}, the ${BRAND.name} token: its address once launched, what works without it, and the token features (Concept).`,
});

export default function TokenPage() {
  const chart = TOKEN.isLive ? chartUrl(BRAND.ca) : null;
  return (
    <>
      <Crumbs items={[["Overview", "/"], ["Token", null]]} />
      <div className="sl-page" data-testid="token-page">
        <PageHead title={`${BRAND.symbol}`}>
          {BRAND.symbol}, the {BRAND.name} token. {TOKEN.isLive ? "The address below is the only one." : "It has not launched; there is no address yet, and any token claiming to be it before this page shows an address is not it."}
        </PageHead>
        <div className="mt-6 grid gap-3">
          <CopyCa />
          <div className="flex flex-wrap gap-2">
            <a className="sl-primary" href={buyUrl()} target="_blank" rel="noreferrer">
              {TOKEN.isLive ? "Open on the launchpad" : "Launchpad: at launch"}
            </a>
            {chart ? (
              <a className="sl-outline" href={chart} target="_blank" rel="noreferrer">
                Chart on DEXTools
              </a>
            ) : null}
          </div>
        </div>
        <div className="mt-8 grid grid-cols-1 gap-6 xl:grid-cols-2">
          <Card title="What works without the token">
            <ul className="grid list-disc gap-2 p-5 pl-10 pt-3 text-[14px] leading-[22px] text-ink2">
              <li>The supply board, every stock page and the mint window.</li>
              <li>The rebuild, in your browser, with no wallet.</li>
              <li>Writing a supply reading or binding a Chainlink feed on StockLedgerBook (you pay gas only).</li>
              <li>The JSON and CSV endpoints listed on <Link href="/evidence" className="sl-link">Evidence</Link>.</li>
            </ul>
          </Card>
          <Card title={<>Token features <span className="sl-tag">Concept</span></>}>
            <ul className="grid list-disc gap-2 p-5 pl-10 pt-3 text-[14px] leading-[22px] text-ink2">
              <li>Alerts for large mints and burns of the stocks you follow, paid in {BRAND.symbol}.</li>
              <li>A higher-volume data API paid in {BRAND.symbol}.</li>
            </ul>
            <p className="px-5 pb-5 text-[13px] text-ink3">
              Neither exists yet and neither is promised a date. The board and recording stay free. {BRAND.symbol} carries no claim on revenue, no yield and no
              value promise.
            </p>
          </Card>
        </div>
      </div>
    </>
  );
}
