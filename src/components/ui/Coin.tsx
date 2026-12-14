/* Round company mark of an official stock token (public/stocks, scripts/make-stock-logos.mjs); initials when there is none. */
export function Coin({ symbol, hasLogo, size = 28 }: { symbol: string; hasLogo: boolean; size?: number }) {
  return (
    <span className="sl-coin" style={{ width: size, height: size, fontSize: Math.max(7, size * 0.32) }} aria-hidden="true">
      {hasLogo ? (
        <img src={`/stocks/${symbol.toLowerCase()}.webp`} alt="" width={size} height={size} loading="lazy" decoding="async" />
      ) : (
        symbol.slice(0, 4)
      )}
    </span>
  );
}
