"use client";

import { useState } from "react";
import { BRAND, TOKEN, explorerToken } from "@/config/brand";

/* The $STLG address with a copy button. Before launch it says TBA and there is nothing to copy. */
export function CopyCa() {
  const [done, setDone] = useState(false);
  if (!TOKEN.isLive)
    return (
      <div className="sl-pill-yellow max-w-[520px]" data-testid="copy-ca">
        <span>{BRAND.symbol} contract address</span>
        <span className="sl-mono">TBA</span>
        <span className="chip">NOT LAUNCHED</span>
      </div>
    );
  return (
    <div className="sl-pill-yellow max-w-[620px]" data-testid="copy-ca">
      <span className="shrink-0">{BRAND.symbol}</span>
      <a className="sl-mono min-w-0 truncate" href={explorerToken(BRAND.ca)} target="_blank" rel="noreferrer">
        {BRAND.ca}
      </a>
      <button type="button" className="chip" onClick={() => navigator.clipboard?.writeText(BRAND.ca).then(() => (setDone(true), setTimeout(() => setDone(false), 1500)))}>
        {done ? "COPIED" : "COPY"}
      </button>
    </div>
  );
}
