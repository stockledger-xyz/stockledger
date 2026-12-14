import { NextResponse } from "next/server";
import { allowPublic, tooMany } from "@/lib/guard";
import { getStore } from "@/lib/server/store";
import { seriesFor, board, fresh, type Metric } from "@/lib/server/views";

export const dynamic = "force-dynamic";

const METRICS: Metric[] = ["value", "net", "mints", "burns"];

/* GET /api/csv?metric=value|net|mints|burns: the chart's daily series as CSV (UTC days, one column per stock). */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "csv", 20, 400))) return tooMany();
  const m = new URL(request.url).searchParams.get("metric") as Metric;
  const metric = METRICS.includes(m) ? m : "value";
  const l = await fresh();
  const { days, series } = seriesFor(l, board(l), metric, 40);
  const head = ["day_utc", ...series.map((s) => s.label.replace(/[^A-Za-z0-9 ._-]/g, ""))].join(",");
  const lines = days.map((d, i) => [new Date(d * 1000).toISOString().slice(0, 10), ...series.map((s) => String(Math.round(s.values[i] * 100) / 100))].join(","));
  return new NextResponse([head, ...lines].join("\n") + "\n", {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="stockledger-${metric}.csv"`, "cache-control": "public, max-age=0, s-maxage=60" },
  });
}
