"use client";

import { useLayoutEffect, useRef, useState } from "react";

/* Segmented control: a white chip slides under the chosen option (MOTION 10). */
export function Segmented<T extends string>({ options, value, onChange, label }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [chip, setChip] = useState<{ x: number; w: number } | null>(null);
  useLayoutEffect(() => {
    const el = box.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]');
    if (el) setChip({ x: el.offsetLeft, w: el.offsetWidth });
  }, [value]);
  return (
    <div ref={box} className="sl-seg" role="group" aria-label={label}>
      {chip ? <span className="sl-seg-chip" style={{ left: 0, width: chip.w, transform: `translateX(${chip.x}px)` }} /> : null}
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)} style={!chip && o.value === value ? { background: "#fff" } : undefined}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
