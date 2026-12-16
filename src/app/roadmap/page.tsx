import { Card } from "@/components/ui/Card";
import { Crumbs, PageHead } from "@/components/ui/PageHead";
import { bookLive, CONTRACTS } from "@/config/contracts";
import { pageMeta } from "@/lib/seo";

export const dynamic = "force-static";
export const metadata = pageMeta({
  path: "/roadmap",
  title: "Roadmap: what Stock Ledger runs now and what is planned",
  description: bookLive()
    ? "What runs now (board, stock pages, mint window, rebuild, StockLedgerBook deployed and verified on Robinhood Chain) and what is planned, labelled as planned."
    : "What runs now (board, stock pages, mint window, rebuild, StockLedgerBook written and tested) and what is planned, labelled as planned.",
});

const NOW = [
  "Supply board of every official stock token, read from the chain, with Chainlink value and 1, 7 and 30-day change.",
  "Stock pages: daily mints and burns, supply over 30 days, largest moves, mint window, facts.",
  "Mint window by weekday and hour (UTC).",
  "One-click rebuild in the browser, no wallet.",
  bookLive()
    ? `StockLedgerBook contract: deployed on Robinhood Chain at ${CONTRACTS.book} (block ${CONTRACTS.deployBlock}) and verified on the explorer; anyone can write a reading.`
    : "StockLedgerBook contract: written, tested on a fork of mainnet, deploy page ready for the owner.",
];
const NEXT = [
  bookLive()
    ? "Bind the Chainlink feeds of every priced stock token on StockLedgerBook."
    : "Deploy StockLedgerBook, bind the Chainlink feeds of every priced stock token and verify the contract on the explorer.",
  "A daily keeper writes a reading of every official stock token; the rebuild then checks the change between two readings a day apart.",
  "Done when every official stock token has daily readings for at least 7 days and, for every day, the logged mints minus burns equal the change in recorded supply.",
  "Index the full history from each token's creation on the server (the board starts with 30 days).",
];
const LATER = ["Alerts for large mints and burns (token feature, Concept).", "Higher-volume data API (token feature, Concept)."];

export default function RoadmapPage() {
  const block = (title: string, tag: string, items: string[]) => (
    <Card title={<>{title} <span className="sl-tag">{tag}</span></>}>
      <ul className="grid list-disc gap-2 p-5 pl-10 pt-3 text-[14px] leading-[22px] text-ink2">
        {items.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ul>
    </Card>
  );
  return (
    <>
      <Crumbs items={[["Overview", "/"], ["Roadmap", null]]} />
      <div className="sl-page" data-testid="roadmap">
        <PageHead title="Roadmap">Planned means planned: no dates are promised.</PageHead>
        <div className="mt-8 grid gap-6">
          {block("Runs now", "Stage 1", NOW)}
          {block("Next", "Planned", NEXT)}
          {block("Later", "Planned", LATER)}
        </div>
      </div>
    </>
  );
}
