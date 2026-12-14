"use client";

import { useState } from "react";
import { StackedArea, type ChartSeries } from "@/components/charts/StackedArea";
import { Segmented } from "@/components/ui/Segmented";

export type MetricKey = "value" | "net" | "mints" | "burns";
export type MetricData = { days: number[]; series: ChartSeries[] };

const LABEL: Record<MetricKey, string> = { value: "Supply value", net: "Net minted (USD)", mints: "Mints", burns: "Burns" };
const UNIT: Record<MetricKey, "usd" | "count"> = { value: "usd", net: "usd", mints: "count", burns: "count" };

/* "Supply by stock" card body: metric control + CSV link above a stacked chart (reference: the class chart card). */
export function SupplyChart({ data, initial = "value", only }: { data: Partial<Record<MetricKey, MetricData>>; initial?: MetricKey; only?: MetricKey[] }) {
  const keys = (only ?? (Object.keys(LABEL) as MetricKey[])).filter((k) => data[k]);
  const [m, setM] = useState<MetricKey>(keys.includes(initial) ? initial : keys[0]);
  const d = data[m];
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 px-5 pt-4">
        <span className="sl-ctl-label">Metric</span>
        <Segmented label="Metric" value={m} onChange={setM} options={keys.map((k) => ({ value: k, label: LABEL[k] }))} />
        <a className="sl-outline ml-auto" href={`/api/csv?metric=${m}`} download>
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
            <path d="M8 2v8M4.5 7L8 10.5 11.5 7M2.5 13.5h11" />
          </svg>
          CSV
        </a>
      </div>
      <p className="px-5 pt-2 text-[12px] text-ink3">
        {m === "value"
          ? "Supply of each stock token at the end of each UTC day, times its Chainlink price read now (the price is held still so the line moves with supply only)."
          : m === "net"
            ? "Tokens minted minus tokens burned per UTC day, times the stock's Chainlink price read now. Below zero = more left the chain than came in."
            : m === "mints"
              ? "Number of mint transfers (from address 0) per UTC day."
              : "Number of burn transfers (to address 0) per UTC day."}
      </p>
      <div className="px-2 pt-3">{d ? <StackedArea key={m} days={d.days} series={d.series} unit={UNIT[m]} mode={m === "value" ? "stack" : "bars"} /> : null}</div>
    </>
  );
}
