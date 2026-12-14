import Link from "next/link";

/* Breadcrumb strip (reference: chevron crumbs under the ticker) + light h1 + intro. */
export function Crumbs({ items }: { items: [string, string | null][] }) {
  return (
    <nav className="sl-crumbs" aria-label="Breadcrumb">
      {items.map(([label, href], i) =>
        href ? (
          <Link key={i} href={href} className={i === 0 ? "bg-white text-ink3 hover:text-accent" : "bg-white text-ink3 hover:text-accent"}>
            {label}
          </Link>
        ) : (
          <span key={i} aria-current="page" className="bg-tint text-ink">
            {label}
          </span>
        ),
      )}
    </nav>
  );
}

export function PageHead({ title, children, right }: { title: React.ReactNode; children?: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-start gap-4">
      <div className="min-w-0 flex-1">
        <h1 className="sl-h1">{title}</h1>
        {children ? <div className="sl-intro">{children}</div> : null}
      </div>
      {right}
    </div>
  );
}
