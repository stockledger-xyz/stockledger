import type { MetadataRoute } from "next";
import { BRAND } from "@/config/brand";
import { ledger } from "@/lib/server/ledger";

export const dynamic = "force-dynamic";
const ROUTES = ["/", "/board", "/window", "/evidence", "/readings", "/method", "/roadmap", "/token"];

export default function sitemap(): MetadataRoute.Sitemap {
  const stocks = ledger().tokens.map((t) => `/stock/${t.symbol}`);
  return [...ROUTES, ...stocks].map((p) => ({ url: `${BRAND.url}${p === "/" ? "" : p}` }));
}
