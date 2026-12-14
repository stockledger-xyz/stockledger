/* White bordered card with the reference's title row (20 px title, optional info tip and right-side slot). */
export function Card({ title, info, right, children, id, className = "", testid }: { title?: React.ReactNode; info?: string; right?: React.ReactNode; children: React.ReactNode; id?: string; className?: string; testid?: string }) {
  return (
    <section id={id} className={`sl-card min-w-0 ${className}`} data-testid={testid}>
      {title ? (
        <div className="sl-card-head">
          <h2 className="sl-card-title">
            {title}
            {info ? <Info text={info} /> : null}
          </h2>
          {right ? <div className="ml-auto flex items-center gap-2">{right}</div> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function Info({ text }: { text: string }) {
  return (
    <span className="group relative inline-flex" tabIndex={0} aria-label={text}>
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="#5a6f8f" strokeWidth="1.3" aria-hidden="true">
        <circle cx="8" cy="8" r="6.2" />
        <path d="M8 7.2v4M8 4.9v.01" strokeLinecap="round" />
      </svg>
      <span role="tooltip" className="pointer-events-none absolute left-1/2 top-6 z-20 hidden w-[260px] -translate-x-1/2 rounded-md border border-line bg-white p-2.5 text-[12px] font-normal leading-[18px] text-ink2 shadow-md group-hover:block group-focus:block">
        {text}
      </span>
    </span>
  );
}

export function Kpi({ label, value, delta, info, testid }: { label: string; value: React.ReactNode; delta?: { v: number | null; note: string }; info?: string; testid?: string }) {
  return (
    <div className="min-w-0" data-testid={testid}>
      <p className="sl-kpi-label">
        {label}
        {info ? <Info text={info} /> : null}
      </p>
      <p className="sl-kpi-value">{value}</p>
      {delta ? (
        <p className="sl-delta">
          {delta.v === null ? (
            <span>—</span>
          ) : (
            <span className={delta.v >= 0 ? "sl-up" : "sl-down"}>
              {delta.v >= 0 ? "▲" : "▼"} {Math.abs(delta.v).toFixed(2)}%
            </span>
          )}{" "}
          {delta.note}
        </p>
      ) : null}
    </div>
  );
}
