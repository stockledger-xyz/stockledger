import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { CHAIN } from "@/config/brand";
import { PARAMS } from "@/config/contracts";
import { DeployPanel } from "@/components/deploy/DeployPanel";
import { BOOK_BYTECODE } from "@/lib/abi";

export const dynamic = "force-dynamic";
export const metadata = { title: "Deploy StockLedgerBook (local)", robots: { index: false, follow: false } };

// Owner tool, local only: on any public host this route is a 404.
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

export default async function DeployPage() {
  const host = (await headers()).get("host") ?? "";
  if (!LOCAL_HOST.test(host)) notFound();
  return (
    <div className="sl-page max-w-[900px]">
      <h1 className="sl-h1">Deploy StockLedgerBook</h1>
      <p className="sl-intro">
        Local owner tool. Sends the creation code from src/lib/contracts/bytecode.json with the constructor arguments below to {CHAIN.name} (chain id {CHAIN.id}) from your
        own wallet. The constructor checks the factory, the reference token and the reference feed on chain and reverts if any is wrong. After deployment, put the
        address, block and tx in src/config/contracts.ts (DEPLOYED) and run the explorer kit.
      </p>
      <div className="sl-card mt-6 grid gap-2 p-5 text-[13px]">
        <p>
          factory <span className="sl-mono break-all">{PARAMS.factory}</span>
        </p>
        <p>
          referenceToken <span className="sl-mono break-all">{PARAMS.referenceToken}</span>
        </p>
        <p>
          referenceFeed <span className="sl-mono break-all">{PARAMS.referenceFeed}</span>
        </p>
        <p>
          minGap <span className="sl-mono">{PARAMS.minGap}</span>
        </p>
        <p>
          creation code sha256{" "}
          <span className="sl-mono break-all" data-testid="creation-sha">
            {BOOK_BYTECODE.sha256}
          </span>
        </p>
      </div>
      <DeployPanel />
    </div>
  );
}
