"use client";

import { useEffect, useRef, useState } from "react";
import { Mark } from "@/components/shell/Mark";

/** The reference's category colours, in its legend order (SECTIONS.txt PALETTE). */
export const COLORS = ["#05417a", "#daa520", "#4682b4", "#ff4500", "#6b8e23", "#c71585", "#8a2be2", "#ffd700", "#bdecb6", "#0d00ff", "#b0c4de", "#d2691e", "#228b22"];
export const color = (i: number) => COLORS[i % COLORS.length];

/** True once the element has been on screen (charts draw then: MOTION 2-4). Under reduced motion it is true at once. */
export function useInView<T extends Element>() {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  const [animate, setAnimate] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce || document.visibilityState === "hidden") {
      const id = requestAnimationFrame(() => setSeen(true));
      return () => cancelAnimationFrame(id);
    }
    const id = requestAnimationFrame(() => setAnimate(true));
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) {
        setSeen(true);
        io.disconnect();
      }
    });
    io.observe(el);
    return () => {
      cancelAnimationFrame(id);
      io.disconnect();
    };
  }, []);
  return { ref, seen, animate };
}

/** Width of an element, followed on resize. */
export function useWidth<T extends HTMLElement>(initial = 800) {
  const ref = useRef<T>(null);
  const [w, setW] = useState(initial);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(260, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return { ref, w };
}

/** Round axis ticks between 0 (or min) and max. */
export function ticks(min: number, max: number, n = 5): number[] {
  if (max === min) return [min, max + 1];
  const span = max - min;
  const raw = span / n;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => span / s <= n) ?? mag * 10;
  const out: number[] = [];
  for (let v = Math.floor(min / step) * step; v <= max + step * 0.001; v += step) out.push(Number(v.toFixed(10)));
  if (out[out.length - 1] < max) out.push(out[out.length - 1] + step);
  return out;
}

export function Watermark() {
  return (
    <div className="sl-watermark" aria-hidden="true">
      <Mark size={48} />
      <span>stockledger</span>
    </div>
  );
}
