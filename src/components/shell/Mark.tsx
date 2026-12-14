/*
 * The Stock Ledger mark, drawn in code (the owner will replace it with his own file later; scripts/make-assets.mjs renders the
 * same shape into the icons and the share image): a ring holding three ledger lines of different length, the middle one
 * stepped up like a supply line.
 */
export function Mark({ size = 30, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true" className={className}>
      <circle cx="16" cy="16" r="14" stroke="currentColor" strokeWidth="2.4" />
      <path d="M8.5 11.5h15" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M8.5 16.5h5l2.5-3 2.5 3h5" stroke="#3b82f6" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M8.5 21.5h10" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

export function Wordmark({ compact = false }: { compact?: boolean }) {
  return (
    <span className="sl-logo">
      <Mark size={compact ? 26 : 30} />
      <span>stockledger</span>
      {compact ? null : <small>.xyz</small>}
    </span>
  );
}
