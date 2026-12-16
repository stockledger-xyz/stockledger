/*
 * The Stock Ledger mark: the owner's own file (a ring holding three ledger lines), converted to public/brand/stockledger-mark.webp
 * by scripts/make-assets.mjs --from. A plain <img>, not next/image: at 26 to 48 px the optimizer adds nothing.
 */
export function Mark({ size = 30, className = "" }: { size?: number; className?: string }) {
  return (
    <img src="/brand/stockledger-mark.webp" width={size} height={size} alt="" aria-hidden="true" className={className} style={{ display: "block", flex: "none" }} />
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
