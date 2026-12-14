import Link from "next/link";
import { BRAND, CHAIN, hasGithub } from "@/config/brand";
import { Wordmark } from "@/components/shell/Mark";

/* Footer in the reference's manner: logo + one line, link columns, a light rule and the small print. */
export function SiteFooter() {
  const cols: { title: string; links: [string, string, boolean?][] }[] = [
    { title: "Ledger", links: [["/", "Supply overview"], ["/board", "Supply board"], ["/window", "Mint window"], ["/readings", "On-chain readings"]] },
    { title: "Proof", links: [["/evidence", "Evidence"], ["/method", "Method and limits"], ["/api/proof", "/api/proof"], ["/llms.txt", "llms.txt"]] },
    {
      title: "Project",
      links: [
        ["/roadmap", "Roadmap"],
        ["/token", `${BRAND.symbol} token`],
        ...(BRAND.hasX ? ([[BRAND.x, `X ${BRAND.xHandle}`, true]] as [string, string, boolean][]) : []),
        ...(hasGithub ? ([[BRAND.github, "Source code", true]] as [string, string, boolean][]) : []),
      ],
    },
  ];
  return (
    <footer className="mt-16 border-t border-line bg-white" data-testid="footer">
      <div className="grid grid-cols-1 gap-10 px-6 py-10 md:grid-cols-[1.4fr_1fr_1fr_1fr] lg:px-8" style={{ maxWidth: 1184 }}>
        <div className="grid content-start gap-3">
          <Wordmark />
          <p className="max-w-[34ch] text-[13px] leading-[20px] text-ink3">
            Mint and burn supply of official Robinhood stock tokens, read from {CHAIN.name} ({CHAIN.id}). Data, not advice.
          </p>
        </div>
        {cols.map((c) => (
          <div key={c.title}>
            <p className="text-[12px] text-muted">{c.title}</p>
            <ul className="mt-3 grid gap-2 text-[14px]">
              {c.links.map(([href, label, ext]) => (
                <li key={href}>
                  {ext || href.startsWith("/api") || href.endsWith(".txt") ? (
                    <a href={href} className="hover:text-accent" {...(ext ? { target: "_blank", rel: "noreferrer" } : {})}>
                      {label}
                    </a>
                  ) : (
                    <Link href={href} className="hover:text-accent">
                      {label}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-line px-6 py-4 text-[12px] leading-[18px] text-muted lg:px-8">
        Stock tokens are issued by Robinhood; company names and logos belong to their owners and only label the token that tracks
        them. Stock Ledger is not affiliated with Robinhood or Chainlink. Mints and burns are not trades, and no figure here is a
        safety guarantee.
      </div>
    </footer>
  );
}
