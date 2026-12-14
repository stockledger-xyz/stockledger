"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

/*
 * Tabs with a sliding underline (MOTION 11). Every panel is in the server HTML; before hydration (or without JS) all panels
 * show one under another. After hydration only the chosen one shows; the choice follows the URL hash.
 */
export function Tabs({ tabs }: { tabs: { id: string; label: string; panel: React.ReactNode }[] }) {
  const [cur, setCur] = useState<string | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  const [u, setU] = useState<{ x: number; w: number } | null>(null);
  useEffect(() => {
    const h = window.location.hash.slice(1);
    const id = requestAnimationFrame(() => setCur(tabs.some((t) => t.id === h) ? h : tabs[0].id));
    return () => cancelAnimationFrame(id);
  }, [tabs]);
  useLayoutEffect(() => {
    const el = bar.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (el) setU({ x: el.offsetLeft, w: el.offsetWidth });
  }, [cur]);
  const pick = (id: string) => {
    setCur(id);
    history.replaceState(null, "", `#${id}`);
  };
  return (
    <div>
      <div ref={bar} className="sl-tabs" role="tablist">
        {tabs.map((t) => (
          <a
            key={t.id}
            href={`#${t.id}`}
            role="tab"
            aria-selected={(cur ?? tabs[0].id) === t.id}
            onClick={(e) => {
              e.preventDefault();
              pick(t.id);
            }}
            data-testid={`tab-${t.id}`}
          >
            {t.label}
          </a>
        ))}
        {u ? <span className="sl-tab-bar" style={{ left: 0, width: u.w, transform: `translateX(${u.x}px)` }} /> : null}
      </div>
      {tabs.map((t) => (
        <div key={t.id} id={t.id} role="tabpanel" hidden={cur !== null && cur !== t.id} className="pt-6">
          {t.panel}
        </div>
      ))}
    </div>
  );
}
