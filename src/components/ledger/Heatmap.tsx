"use client";

import { useState } from "react";
import { int } from "@/lib/fmt";
import { Segmented } from "@/components/ui/Segmented";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/* Weekday x hour (UTC) grid of mint and burn counts. Colour steps run from the page tint to the reference's navy (mints) or
   orange-red (burns); each cell's count is in its label. */
export function Heatmap({ mints, burns }: { mints: number[][]; burns: number[][] }) {
  const [kind, setKind] = useState<"mints" | "burns">("mints");
  const grid = kind === "mints" ? mints : burns;
  const max = Math.max(1, ...grid.flat());
  const base = kind === "mints" ? [5, 65, 122] : [255, 69, 0];
  const fill = (v: number) => (v === 0 ? "#f0f5fe" : `rgba(${base.join(",")},${(0.12 + 0.88 * Math.sqrt(v / max)).toFixed(3)})`);
  return (
    <div data-testid="heatmap">
      <div className="flex flex-wrap items-center gap-4 px-5 pt-4">
        <span className="sl-ctl-label">Show</span>
        <Segmented label="Show" value={kind} onChange={setKind} options={[{ value: "mints", label: "Mints" }, { value: "burns", label: "Burns" }]} />
        <span className="ml-auto text-[12px] text-ink3">
          Busiest cell: {int(max)} {kind}
        </span>
      </div>
      <div className="overflow-x-auto px-5 pb-5 pt-4">
        <table className="sl-heat w-full min-w-[640px] border-separate" style={{ borderSpacing: 3 }}>
          <thead>
            <tr>
              <th className="w-10" />
              {Array.from({ length: 24 }, (_, h) => (
                <th key={h} className="text-center text-[10px] font-normal text-muted">
                  {h % 3 === 0 ? String(h).padStart(2, "0") : ""}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {grid.map((row, d) => (
              <tr key={d}>
                <th className="pr-2 text-right text-[12px] font-normal text-ink3">{DAYS[d]}</th>
                {row.map((v, h) => (
                  <td key={h} title={`${DAYS[d]} ${String(h).padStart(2, "0")}:00 UTC: ${int(v)} ${kind}`}>
                    <div className="cell" style={{ background: fill(v) }} aria-label={`${DAYS[d]} ${h}:00 UTC, ${v} ${kind}`} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-[12px] text-ink3">Hours in UTC. US regular market hours are 14:30–21:00 UTC in winter (13:30–20:00 in summer).</p>
      </div>
    </div>
  );
}
