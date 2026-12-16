import type { Metadata } from "next";
import { BRAND, CHAIN, hasGithub } from "@/config/brand";
import { bookSentence } from "@/config/contracts";

/** Share image version: bump when public/og.jpg changes (scripts/make-assets.mjs prints it). */
export const OG_V = "36357f8c";
export const OG_ALT = `${BRAND.name}: mint and burn supply of every official Robinhood stock token, read from Robinhood Chain.`;

export const HOME_TITLE = `${BRAND.name} | Stock token supply on Robinhood Chain, minted and burned day by day`;
export const HOME_DESCRIPTION = `Every official Robinhood stock token on ${CHAIN.name} is minted when people move in and burned when they move out. ${BRAND.name} reads those mints and burns from the chain, stock by stock and day by day, and lets anyone rebuild a day's supply change in the browser. ${bookSentence()}`;

export const LIMITS =
  "Mints and burns show stock tokens moving between Robinhood Chain and the issuer. They are not buys and sells on an exchange, they are not a view on price, and a supply figure is not a safety guarantee. Data, not advice.";

export function pageMeta({ path, title, description, noindex = false }: { path: string; title: string; description: string; noindex?: boolean }): Metadata {
  const url = `${BRAND.url}${path === "/" ? "" : path}`;
  const images = [{ url: `/og.jpg?v=${OG_V}`, width: 1200, height: 630, alt: OG_ALT }];
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: url },
    openGraph: { type: "website", url, siteName: BRAND.name, title, description, locale: "en_US", images },
    twitter: {
      card: "summary_large_image",
      ...(BRAND.hasX ? { site: BRAND.xHandle, creator: BRAND.xHandle } : {}),
      title,
      description,
      images: [{ url: `/og.jpg?v=${OG_V}`, alt: OG_ALT }],
    },
    robots: noindex ? { index: false, follow: true } : undefined,
  };
}

export const siteLd = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: BRAND.name,
  url: BRAND.url,
  description: HOME_DESCRIPTION,
  ...(BRAND.hasX || hasGithub ? { sameAs: [...(BRAND.hasX ? [BRAND.x] : []), ...(hasGithub ? [BRAND.github] : [])] } : {}),
  about: { "@type": "Thing", name: `Stock token supply on ${CHAIN.name}` },
};

/** JSON-LD as an inline script body; "<" escaped so text can never close the tag. */
export const ldJson = (data: unknown) => ({ __html: JSON.stringify(data).replace(/</g, "\\u003c") });
