import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { JsonLd } from "@/components/site/JsonLd";
import { SiteFooter } from "@/components/site/SiteFooter";
import { Shell } from "@/components/shell/Shell";
import { Ticker } from "@/components/shell/Ticker";
import { WalletModalProvider } from "@/components/wallet/WalletButton";
import { WalletProvider } from "@/components/wallet/WalletProvider";
import { BRAND, DOMAIN_LIVE } from "@/config/brand";
import { STOCK_LOGOS } from "@/config/stock-logos.generated";
import { HOME_DESCRIPTION, HOME_TITLE, siteLd } from "@/lib/seo";
import { board } from "@/lib/server/views";
import { ledger } from "@/lib/server/ledger";

// Self-hosted, SIL Open Font License (src/fonts/OFL-*.txt).
const sans = localFont({
  src: [{ path: "../fonts/inter-latin-wght.woff2", weight: "100 900", style: "normal" }],
  variable: "--font-inter",
  display: "swap",
});
const mono = localFont({ src: [{ path: "../fonts/jetbrains-mono-latin-wght.woff2", weight: "100 800", style: "normal" }], variable: "--font-jetbrains", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(BRAND.url),
  title: { default: HOME_TITLE, template: `%s | ${BRAND.name}` },
  description: HOME_DESCRIPTION,
  applicationName: BRAND.name,
  icons: { icon: [{ url: "/favicon.ico", sizes: "48x48" }, { url: "/icon.png", type: "image/png", sizes: "192x192" }], apple: "/apple-icon.png" },
  ...(DOMAIN_LIVE ? {} : { robots: { index: false, follow: true } }),
};

export const viewport: Viewport = { themeColor: "#ffffff", colorScheme: "light" };
export const dynamic = "force-dynamic";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const rows = board(ledger());
  const stocks = rows.map((r) => ({ symbol: r.symbol, company: r.company, a: r.a, hasLogo: STOCK_LOGOS.has(r.symbol) }));
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`} suppressHydrationWarning>
      <body>
        <a className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:rounded focus:bg-white focus:px-4 focus:py-2" href="#main">
          Skip to content
        </a>
        <JsonLd data={siteLd} />
        <WalletProvider>
          <WalletModalProvider>
            <Shell stocks={stocks}>
              <Ticker rows={rows.filter((r) => r.supply > 0).slice(0, 40)} />
              <main id="main">{children}</main>
              <SiteFooter />
            </Shell>
          </WalletModalProvider>
        </WalletProvider>
      </body>
    </html>
  );
}
