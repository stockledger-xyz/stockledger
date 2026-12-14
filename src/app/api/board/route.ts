import { allowPublic, tooMany } from "@/lib/guard";
import { getStore } from "@/lib/server/store";
import { ok } from "@/lib/server/respond";
import { board, fresh, kpis, status } from "@/lib/server/views";

export const dynamic = "force-dynamic";
export const maxDuration = 15;

/* GET /api/board: every official stock token with supply, USD value (Chainlink), 1/7/30-day net supply change and counts. */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "board", 60, 1200))) return tooMany();
  const l = await fresh();
  const all = board(l);
  // the sparkline points stay on the page; the API answers the numbers only
  const rows = all.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== "spark")));
  return ok({ status: status(l), totals: kpis(l, all), note: "Mints and burns are movements between the chain and the issuer, not exchange trades. Data, not advice.", tokens: rows }, 20);
}
