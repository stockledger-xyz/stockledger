import { bookLive, CONTRACTS } from "@/config/contracts";
import { allowPublic, tooMany } from "@/lib/guard";
import { getStore } from "@/lib/server/store";
import { bad, ok } from "@/lib/server/respond";
import { readings } from "@/lib/server/readings";
import { DAY_BLOCKS } from "@/lib/rebuild";

export const dynamic = "force-dynamic";
export const maxDuration = 20;

/*
 * GET /api/readings[?token=0x…]: supply readings written on StockLedgerBook and feed bindings, read from the contract's logs.
 * With a token: its readings, newest first, plus the pair the rebuild uses (the latest reading and the latest one at least a
 * day of blocks before it, else the one just before it).
 */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "readings", 60, 1200))) return tooMany();
  const url = new URL(request.url);
  const token = (url.searchParams.get("token") ?? "").toLowerCase();
  if (token && !/^0x[0-9a-f]{40}$/.test(token)) return bad("token must be an address");
  if (!bookLive()) return ok({ deployed: false, book: null, readings: [], bindings: [], pair: null }, 30);
  const r = await readings();
  const list = (token ? r.readings.filter((x) => x.token === token) : r.readings).sort((a, b) => b.block - a.block || b.logIndex - a.logIndex);
  let pair = null;
  if (token && list.length >= 2) {
    const to = list[0];
    const from = list.find((x) => x.block <= to.block - DAY_BLOCKS) ?? list[1];
    const ref = (x: (typeof list)[number]) => ({ supply: x.supply, block: x.block, logIndex: x.logIndex, tx: x.tx });
    pair = { from: ref(from), to: ref(to) };
  }
  return ok(
    {
      deployed: true,
      book: CONTRACTS.book,
      readToBlock: r.head,
      error: r.error ? "read failed" : null,
      readings: list.slice(0, 500),
      total: list.length,
      bindings: token ? r.bindings.filter((b) => b.token === token) : r.bindings,
      pair,
    },
    20,
  );
}
