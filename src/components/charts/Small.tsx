"use client";

import { useState } from "react";
import { color, ticks, useInView, useWidth, Watermark } from "@/components/charts/common";
import { dayShort, day as dayLong, int, usd } from "@/lib/fmt";

const fmtOf = (unit: "usd" | "count" | "tokens") => (v: number) => (unit === "usd" ? usd(v, Math.abs(v) >= 1e6 ? 1 : 0) : unit === "count" ? int(Math.round(v)) : v.toLocaleString("en-US", { maximumFractionDigits: 1 }));

/** Donut with the total in the middle; slices grow in on first view (MOTION 4). */
export function Donut({ parts, unit = "usd", label }: { parts: { label: string; value: number }[]; unit?: "usd" | "count"; label: string }) {
  const { ref, seen, animate } = useInView<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const total = parts.reduce((s, p) => s + Math.max(0, p.value), 0) || 1;
  const fmt = fmtOf(unit);
  const R = 80;
  const r = 52;
  const starts = parts.reduce<number[]>((acc, p) => [...acc, acc[acc.length - 1] + (Math.max(0, p.value) / total) * Math.PI * 2], [-Math.PI / 2]);
  const arcs = parts.map((p, i) => {
    const a0 = starts[i];
    const a1 = starts[i + 1];
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const pt = (rad: number, ang: number) => `${100 + rad * Math.cos(ang)},${100 + rad * Math.sin(ang)}`;
    const d = `M${pt(R, a0)}A${R},${R} 0 ${large} 1 ${pt(R, a1 - 0.0001)}L${pt(r, a1 - 0.0001)}A${r},${r} 0 ${large} 0 ${pt(r, a0)}Z`;
    return <path key={p.label} d={d} fill={color(i)} stroke="#fff" strokeWidth={1} opacity={hover === null || hover === i ? 1 : 0.45} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} />;
  });
  const h = hover !== null ? parts[hover] : null;
  return (
    <div ref={ref} className="grid justify-items-center gap-3">
      <svg viewBox="0 0 200 200" width="220" height="220" role="img" aria-label={label} style={animate ? { transform: seen ? "rotate(0deg) scale(1)" : "rotate(-60deg) scale(0.9)", opacity: seen ? 1 : 0, transition: "transform 1s cubic-bezier(.4,0,.2,1), opacity .6s" } : undefined}>
        {arcs}
        <text x="100" y="96" textAnchor="middle" fontSize="11" fill="#5a6f8f">
          {h ? h.label : "Total"}
        </text>
        <text x="100" y="116" textAnchor="middle" fontSize="16" fill="#131e2e">
          {fmt(h ? h.value : total)}
        </text>
      </svg>
    </div>
  );
}

/** Vertical bars per day (positive up, negative down), one colour or by sign. */
export function DayBars({ days, values, unit, signed = false, height = 260, testid }: { days: number[]; values: number[]; unit: "usd" | "count" | "tokens"; signed?: boolean; height?: number; testid?: string }) {
  const { ref: wrap, w } = useWidth<HTMLDivElement>(600);
  const { ref, seen, animate } = useInView<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const fmt = fmtOf(unit);
  if (!days.length) return <p className="px-5 py-12 text-center text-[13px] text-ink3">No data yet.</p>;
  const left = 64;
  const top = 10;
  const bottom = 26;
  const plotW = w - left - 8;
  const plotH = height - top - bottom;
  const yt = ticks(Math.min(0, ...values), Math.max(0, ...values) || 1, 4);
  const y0 = yt[0];
  const y1 = yt[yt.length - 1];
  const Y = (v: number) => top + plotH - ((v - y0) / (y1 - y0 || 1)) * plotH;
  const step = plotW / days.length;
  const bw = Math.max(2, step * 0.62);
  const every = Math.max(1, Math.ceil(days.length / Math.max(2, Math.floor(plotW / 80))));
  return (
    <div ref={wrap} className="sl-chart" data-testid={testid}>
      <div ref={ref} className="relative">
        <Watermark />
        <svg height={height} viewBox={`0 0 ${w} ${height}`} role="img" aria-label={`Daily bars, ${dayLong(days[0])} to ${dayLong(days[days.length - 1])}`} onPointerLeave={() => setHover(null)}>
          <g className="sl-grid">
            {yt.map((t) => (
              <line key={t} x1={left} x2={left + plotW} y1={Y(t)} y2={Y(t)} />
            ))}
          </g>
          <g className="sl-axis">
            {yt.map((t) => (
              <text key={t} x={left - 10} y={Y(t) + 4} textAnchor="end">
                {fmt(t)}
              </text>
            ))}
            {days.map((d, i) =>
              i % every === 0 ? (
                <text key={d} x={left + step * i + step / 2} y={height - 6} textAnchor="middle">
                  {dayShort(d)}
                </text>
              ) : null,
            )}
          </g>
          {values.map((v, i) => {
            const yTop = Y(Math.max(0, v));
            const hgt = Math.max(v === 0 ? 0 : 1, Math.abs(Y(v) - Y(0)));
            return (
              <rect
                key={i}
                x={left + step * i + (step - bw) / 2}
                y={yTop}
                width={bw}
                height={hgt}
                rx={1.5}
                fill={signed ? (v >= 0 ? "#05417a" : "#ff4500") : "#05417a"}
                opacity={hover === null || hover === i ? 1 : 0.55}
                style={animate ? { transformOrigin: `0 ${Y(0)}px`, transform: seen ? "scaleY(1)" : "scaleY(0)", transition: `transform .7s cubic-bezier(.4,0,.2,1) ${Math.min(0.5, i * 0.015)}s` } : undefined}
                onPointerEnter={() => setHover(i)}
              />
            );
          })}
          {y0 < 0 ? <line x1={left} x2={left + plotW} y1={Y(0)} y2={Y(0)} stroke="#5a6f8f" /> : null}
        </svg>
        {hover !== null ? (
          <div className="sl-tip" style={{ left: Math.min(left + step * hover + 10, w - 190), top: 8 }}>
            <p className="font-medium">{dayLong(days[hover])} (UTC)</p>
            <p>{fmt(values[hover])}</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** Several lines over the same days (top stocks' supply, indexed to 100 at the first day), legend toggles. */
export function MultiLine({ days, series, height = 300, testid }: { days: number[]; series: { key: string; label: string; values: number[] }[]; height?: number; testid?: string }) {
  const { ref: wrap, w } = useWidth<HTMLDivElement>(600);
  const { ref, seen, animate } = useInView<HTMLDivElement>();
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [hover, setHover] = useState<number | null>(null);
  if (!days.length || !series.length) return <p className="px-5 py-12 text-center text-[13px] text-ink3">No data yet.</p>;
  const shown = series.filter((s) => !hidden.has(s.key));
  const left = 52;
  const top = 10;
  const bottom = 26;
  const plotW = w - left - 8;
  const plotH = height - top - bottom;
  const all = shown.flatMap((s) => s.values);
  const lo = Math.min(...all, 100);
  const hi = Math.max(...all, 100);
  const yt = ticks(Math.floor(lo - 1), Math.ceil(hi + 1), 4);
  const y0 = yt[0];
  const y1 = yt[yt.length - 1];
  const X = (i: number) => left + (days.length <= 1 ? 0 : (i / (days.length - 1)) * plotW);
  const Y = (v: number) => top + plotH - ((v - y0) / (y1 - y0 || 1)) * plotH;
  const every = Math.max(1, Math.ceil(days.length / Math.max(2, Math.floor(plotW / 80))));
  return (
    <div ref={wrap} className="sl-chart" data-testid={testid}>
      <div ref={ref} className="relative">
        <Watermark />
        <svg
          height={height}
          viewBox={`0 0 ${w} ${height}`}
          role="img"
          aria-label="Supply indexed to 100 on the first day"
          onPointerMove={(e) => {
            const x = e.clientX - e.currentTarget.getBoundingClientRect().left - left;
            setHover(Math.max(0, Math.min(days.length - 1, Math.round((x / plotW) * (days.length - 1)))));
          }}
          onPointerLeave={() => setHover(null)}
        >
          <g className="sl-grid">
            {yt.map((t) => (
              <line key={t} x1={left} x2={left + plotW} y1={Y(t)} y2={Y(t)} />
            ))}
          </g>
          <g className="sl-axis">
            {yt.map((t) => (
              <text key={t} x={left - 10} y={Y(t) + 4} textAnchor="end">
                {t}
              </text>
            ))}
            {days.map((d, i) =>
              i % every === 0 ? (
                <text key={d} x={X(i)} y={height - 6} textAnchor="middle">
                  {dayShort(d)}
                </text>
              ) : null,
            )}
          </g>
          {shown.map((s) => {
            const idx = series.indexOf(s);
            const d = s.values.map((v, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join("");
            return <path key={s.key} d={d} fill="none" stroke={color(idx)} strokeWidth={2} pathLength={1} style={animate ? { strokeDasharray: 1, strokeDashoffset: seen ? 0 : 1, transition: "stroke-dashoffset 1.2s cubic-bezier(.4,0,.2,1)" } : undefined} />;
          })}
          {hover !== null ? <line x1={X(hover)} x2={X(hover)} y1={top} y2={top + plotH} stroke="#5a6f8f" /> : null}
        </svg>
        {hover !== null ? (
          <div className="sl-tip" style={{ left: Math.min(X(hover) + 10, w - 190), top: 8 }}>
            <p className="font-medium">{dayLong(days[hover])} (UTC)</p>
            {shown.map((s) => (
              <p key={s.key} className="flex gap-2">
                <i className="mt-1.5 inline-block h-2 w-2 rounded-full" style={{ background: color(series.indexOf(s)) }} />
                <span className="flex-1">{s.label}</span>
                <span>{s.values[hover].toFixed(2)}</span>
              </p>
            ))}
          </div>
        ) : null}
      </div>
      <div className="sl-legend">
        {series.map((s, i) => (
          <button key={s.key} type="button" aria-pressed={!hidden.has(s.key)} onClick={() => setHidden((h) => { const n = new Set(h); if (n.has(s.key)) n.delete(s.key); else n.add(s.key); return n; })}>
            <i style={{ background: color(i) }} />
            <span className="truncate">{s.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Tiny supply line for table rows (no axes). */
export function Spark({ values, w = 96, h = 28 }: { values: number[]; w?: number; h?: number }) {
  if (values.length < 2) return null;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const up = values[values.length - 1] >= values[0];
  const d = values.map((v, i) => `${i ? "L" : "M"}${((i / (values.length - 1)) * w).toFixed(1)},${(h - 2 - ((v - lo) / (hi - lo || 1)) * (h - 4)).toFixed(1)}`).join("");
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <path d={d} fill="none" stroke={hi === lo ? "#5a6f8f" : up ? "#00c951" : "#fb2c36"} strokeWidth={1.5} />
    </svg>
  );
}
