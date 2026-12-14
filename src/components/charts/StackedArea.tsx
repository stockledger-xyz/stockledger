"use client";

import { useMemo, useState } from "react";
import { color, ticks, useInView, useWidth, Watermark } from "@/components/charts/common";
import { dayShort, day as dayLong, int, usd } from "@/lib/fmt";

export type ChartSeries = { key: string; label: string; values: number[] };

/*
 * Stacked area chart in the reference's manner: dashed grid, axis on the left, dates below, watermark mark in the middle, a
 * crosshair + tooltip on hover (arrow keys move it), legend buttons that hide/show a series, a navigator strip with a brush
 * that picks the visible days, and a left-to-right draw when the card first comes into view (MOTION 2, 5, 6).
 */
export function StackedArea({
  days,
  series,
  unit,
  height = 380,
  testid = "stacked-chart",
  mode = "stack",
}: {
  days: number[];
  series: ChartSeries[];
  unit: "usd" | "count" | "tokens";
  height?: number;
  testid?: string;
  mode?: "stack" | "bars";
}) {
  const { ref: wrap, w } = useWidth<HTMLDivElement>();
  const { ref: view, seen, animate } = useInView<HTMLDivElement>();
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [hover, setHover] = useState<number | null>(null);
  const [range, setRange] = useState<[number, number]>([0, Math.max(0, days.length - 1)]);
  const fmt = (v: number) => (unit === "usd" ? usd(v, v >= 1e6 ? 1 : 0) : unit === "count" ? int(Math.round(v)) : v.toLocaleString("en-US", { maximumFractionDigits: 1 }));

  const visible = series.filter((s) => !hidden.has(s.key));
  const [a, b] = range;
  const n = b - a + 1;
  const left = 72;
  const right = 12;
  const top = 12;
  const bottom = 30;
  const plotW = Math.max(10, w - left - right);
  const plotH = height - top - bottom;

  const stacks = useMemo(() => {
    const acc = new Array<number>(days.length).fill(0);
    const neg = new Array<number>(days.length).fill(0);
    return visible.map((s) =>
      s.values.map((v, i) => {
        if (v >= 0) {
          const lo = acc[i];
          acc[i] += v;
          return [lo, acc[i]] as [number, number];
        }
        const hi = neg[i];
        neg[i] += v;
        return [neg[i], hi] as [number, number];
      }),
    );
  }, [visible, days.length]);

  let maxV = 0;
  let minV = 0;
  for (const st of stacks) for (let i = a; i <= b; i++) {
    maxV = Math.max(maxV, st[i][1]);
    minV = Math.min(minV, st[i][0]);
  }
  const yt = ticks(minV, maxV || 1);
  const y0 = yt[0];
  const y1 = yt[yt.length - 1];
  const X = (i: number) => left + (n <= 1 ? plotW / 2 : ((i - a) / (n - 1)) * plotW);
  const Y = (v: number) => top + plotH - ((v - y0) / (y1 - y0 || 1)) * plotH;
  const barW = Math.max(2, (plotW / Math.max(1, n)) * 0.7);

  const area = (st: [number, number][]) => {
    const up = [];
    const down = [];
    for (let i = a; i <= b; i++) up.push(`${X(i).toFixed(1)},${Y(st[i][1]).toFixed(1)}`);
    for (let i = b; i >= a; i--) down.push(`${X(i).toFixed(1)},${Y(st[i][0]).toFixed(1)}`);
    return `M${up.join("L")}L${down.join("L")}Z`;
  };
  const xLabels = useMemo(() => {
    const want = Math.max(2, Math.floor(plotW / 90));
    const step = Math.max(1, Math.ceil(n / want));
    const out: number[] = [];
    for (let i = a; i <= b; i += step) out.push(i);
    return out;
  }, [a, b, n, plotW]);

  const onMove = (clientX: number, rect: DOMRect) => {
    const x = clientX - rect.left - left;
    const i = Math.round((x / plotW) * (n - 1)) + a;
    setHover(Math.max(a, Math.min(b, i)));
  };
  const total = (i: number) => visible.reduce((s, x) => s + x.values[i], 0);

  // navigator: total of all series over the full period
  const navH = 40;
  const navTotals = days.map((_, i) => series.reduce((s, x) => s + Math.max(0, x.values[i]), 0));
  const navMax = Math.max(1, ...navTotals);
  const NX = (i: number) => left + (days.length <= 1 ? 0 : (i / (days.length - 1)) * plotW);
  const navPath = `M${navTotals.map((v, i) => `${NX(i).toFixed(1)},${(navH - (v / navMax) * (navH - 6)).toFixed(1)}`).join("L")}L${NX(days.length - 1)},${navH}L${NX(0)},${navH}Z`;
  const dragNav = (kind: "l" | "r" | "m", startX: number, start: [number, number]) => (e: PointerEvent) => {
    const dx = e.clientX - startX;
    const di = Math.round((dx / plotW) * (days.length - 1));
    const last = days.length - 1;
    if (kind === "l") setRange([Math.max(0, Math.min(start[1] - 2, start[0] + di)), start[1]]);
    else if (kind === "r") setRange([start[0], Math.min(last, Math.max(start[0] + 2, start[1] + di))]);
    else {
      const len = start[1] - start[0];
      const lo = Math.max(0, Math.min(last - len, start[0] + di));
      setRange([lo, lo + len]);
    }
  };
  const startDrag = (kind: "l" | "r" | "m") => (e: React.PointerEvent) => {
    e.preventDefault();
    const move = dragNav(kind, e.clientX, range);
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  if (!days.length || !series.length) return <p className="px-5 py-16 text-center text-[13px] text-ink3">No data in this period yet.</p>;

  return (
    <div ref={wrap} className="sl-chart" data-testid={testid}>
      <div ref={view} className="relative">
        <Watermark />
        <svg
          height={height}
          viewBox={`0 0 ${w} ${height}`}
          role="img"
          aria-label={`${series.length} series over ${days.length} days, ${dayLong(days[0])} to ${dayLong(days[days.length - 1])}`}
          tabIndex={0}
          onPointerMove={(e) => onMove(e.clientX, e.currentTarget.getBoundingClientRect())}
          onPointerLeave={() => setHover(null)}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") setHover((h) => Math.min(b, (h ?? a - 1) + 1));
            if (e.key === "ArrowLeft") setHover((h) => Math.max(a, (h ?? b + 1) - 1));
            if (e.key === "Escape") setHover(null);
          }}
        >
          <g className="sl-grid">
            {yt.map((t) => (
              <line key={t} x1={left} x2={left + plotW} y1={Y(t)} y2={Y(t)} />
            ))}
            {xLabels.map((i) => (
              <line key={`x${i}`} x1={X(i)} x2={X(i)} y1={top} y2={top + plotH} />
            ))}
          </g>
          <g className="sl-axis">
            {yt.map((t) => (
              <text key={t} x={left - 12} y={Y(t) + 4} textAnchor="end">
                {fmt(t)}
              </text>
            ))}
            {xLabels.map((i) => (
              <text key={i} x={X(i)} y={height - 8} textAnchor="middle">
                {dayShort(days[i])}
              </text>
            ))}
          </g>
          <g className={animate ? (seen ? "sl-draw" : "opacity-0") : undefined}>
            {mode === "stack"
              ? stacks.map((st, k) => {
                  const idx = series.indexOf(visible[k]);
                  return <path key={visible[k].key} d={area(st)} fill={color(idx)} fillOpacity={0.85} stroke={color(idx)} strokeWidth={1} />;
                })
              : stacks.map((st, k) => {
                  const idx = series.indexOf(visible[k]);
                  const out = [];
                  for (let i = a; i <= b; i++) {
                    const [lo, hi] = st[i];
                    if (hi === lo) continue;
                    out.push(<rect key={i} x={X(i) - barW / 2} width={barW} y={Y(hi)} height={Math.max(0.5, Y(lo) - Y(hi))} fill={color(idx)} />);
                  }
                  return <g key={visible[k].key}>{out}</g>;
                })}
            {y0 < 0 ? <line x1={left} x2={left + plotW} y1={Y(0)} y2={Y(0)} stroke="#5a6f8f" strokeWidth={1} /> : null}
          </g>
          {hover !== null ? <line x1={X(hover)} x2={X(hover)} y1={top} y2={top + plotH} stroke="#5a6f8f" strokeWidth={1} /> : null}
        </svg>
        {hover !== null ? (
          <div className="sl-tip" style={{ left: Math.min(Math.max(0, X(hover) + 12), w - 200), top: 16 }} data-testid={`${testid}-tip`}>
            <p className="mb-1 font-medium">{dayLong(days[hover])} (UTC)</p>
            {visible
              .map((s) => ({ s, v: s.values[hover] }))
              .filter((x) => x.v !== 0)
              .sort((x, y) => Math.abs(y.v) - Math.abs(x.v))
              .slice(0, 8)
              .map(({ s, v }) => (
                <p key={s.key} className="flex items-center gap-2">
                  <i className="inline-block h-2 w-2 rounded-full" style={{ background: color(series.indexOf(s)) }} />
                  <span className="flex-1">{s.label}</span>
                  <span className="sl-num">{fmt(v)}</span>
                </p>
              ))}
            <p className="mt-1 flex border-t border-line pt-1 font-medium">
              <span className="flex-1">Total shown</span>
              <span>{fmt(total(hover))}</span>
            </p>
          </div>
        ) : null}
      </div>
      {days.length > 6 ? (
        <svg height={navH + 4} viewBox={`0 0 ${w} ${navH + 4}`} className="mt-1" aria-label="Pick the days shown: drag the window or its edges">
          <rect x={left} y={0} width={plotW} height={navH} fill="#f8fbff" stroke="#dae2f0" />
          <path d={navPath} fill="rgb(144 186 255 / 0.45)" stroke="#90baff" strokeWidth={1} />
          <rect x={NX(a)} y={0} width={Math.max(4, NX(b) - NX(a))} height={navH} fill="rgb(144 186 255 / 0.15)" stroke="#3b82f6" strokeOpacity={0.4} style={{ cursor: "grab" }} onPointerDown={startDrag("m")} />
          {[a, b].map((i, k) => (
            <rect key={k} x={NX(i) - 4} y={8} width={8} height={navH - 16} rx={2} fill="#fff" stroke="#5a6f8f" style={{ cursor: "ew-resize" }} onPointerDown={startDrag(k === 0 ? "l" : "r")} />
          ))}
        </svg>
      ) : null}
      <div className="sl-legend">
        {series.map((s, i) => (
          <button
            key={s.key}
            type="button"
            aria-pressed={!hidden.has(s.key)}
            onClick={() =>
              setHidden((h) => {
                const nh = new Set(h);
                if (nh.has(s.key)) nh.delete(s.key);
                else nh.add(s.key);
                return nh;
              })
            }
          >
            <i style={{ background: color(i) }} />
            <span className="truncate">{s.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
