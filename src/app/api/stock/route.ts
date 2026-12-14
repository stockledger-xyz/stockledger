import { allowPublic, tooMany } from "@/lib/guard";
import { getStore } from "@/lib/server/store";
import { bad, ok } from "@/lib/server/respond";
import { dailyTotals, findToken, fresh, row, status } from "@/lib/server/views";
import { ledger } from "@/lib/server/ledger";

export const dynamic = "force-dynamic";
export const maxDuration = 15;

/* GET /api/stock?t=NVDA|0x…: one official stock token, its daily mints and burns (UTC days) and its largest recent moves. */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "stock", 60, 1200))) return tooMany();
  const q = new URL(request.url).searchParams.get("t") ?? "";
  if (!q || q.length > 64) return bad("t must be a ticker or an address");
  const l = await fresh();
  const t = findToken(l, q);
  if (!t) return bad("not an official stock token");
  return ok({ status: status(l), token: row(l, t), daily: dailyTotals(l, t.a), largest: (ledger().top.get(t.a) ?? []).slice(0, 50) }, 20);
}
