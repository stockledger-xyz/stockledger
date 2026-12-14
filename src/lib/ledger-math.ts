/*
 * Pure arithmetic over the ledger (no I/O), shared by the server views and tests.
 * Units: raw token amounts are bigint (18 decimals); views use numbers in whole tokens.
 */

export type HourRow = [hour: number, mintCount: number, mintRaw: bigint, burnCount: number, burnRaw: bigint];

export const DECIMALS = 18n;
export const ONE = 10n ** DECIMALS;

/** Raw amount (18 decimals) as a number of whole tokens. Precise to well below a cent for supplies of this size. */
export function toTokens(raw: bigint): number {
  const neg = raw < 0n;
  const a = neg ? -raw : raw;
  const whole = Number(a / ONE);
  const frac = Number(a % ONE) / 1e18;
  return (neg ? -1 : 1) * (whole + frac);
}

/** Feed answer with 8 decimals as a number. */
export const price8 = (answer: bigint | string | null | undefined) => (answer == null ? null : Number(BigInt(answer)) / 1e8);

/** Sum of mints, burns and counts for hours in [fromHour, toHour). */
export function sumHours(rows: HourRow[], fromHour: number, toHour: number) {
  let mintCount = 0;
  let burnCount = 0;
  let mintRaw = 0n;
  let burnRaw = 0n;
  for (const [h, mc, mr, bc, br] of rows) {
    if (h < fromHour || h >= toHour) continue;
    mintCount += mc;
    burnCount += bc;
    mintRaw += mr;
    burnRaw += br;
  }
  return { mintCount, burnCount, mintRaw, burnRaw, netRaw: mintRaw - burnRaw };
}

/**
 * Supply at the end of each UTC day in [firstDay, lastDay], walking back from the supply known at `nowHour`:
 * supply(end of day d) = supplyNow - net of every hour after day d up to nowHour.
 */
export function dailySupply(rows: HourRow[], supplyNowRaw: bigint, nowHour: number, firstDay: number, lastDay: number): bigint[] {
  const netByDay = new Map<number, bigint>();
  for (const [h, , mr, , br] of rows) {
    if (h > nowHour) continue;
    const d = Math.floor(h / 24);
    netByDay.set(d, (netByDay.get(d) ?? 0n) + mr - br);
  }
  const out: bigint[] = [];
  let supply = supplyNowRaw;
  // hours after lastDay's end up to now
  for (const [d, n] of netByDay) if (d > lastDay) supply -= n;
  for (let d = lastDay; d >= firstDay; d--) {
    out.unshift(supply);
    supply -= netByDay.get(d) ?? 0n;
  }
  return out;
}

/** Net change per UTC day in [firstDay, lastDay]. */
export function dailyNet(rows: HourRow[], firstDay: number, lastDay: number): { mint: bigint; burn: bigint; mintCount: number; burnCount: number }[] {
  const out = Array.from({ length: lastDay - firstDay + 1 }, () => ({ mint: 0n, burn: 0n, mintCount: 0, burnCount: 0 }));
  for (const [h, mc, mr, bc, br] of rows) {
    const d = Math.floor(h / 24);
    if (d < firstDay || d > lastDay) continue;
    const o = out[d - firstDay];
    o.mint += mr;
    o.burn += br;
    o.mintCount += mc;
    o.burnCount += bc;
  }
  return out;
}

/** Counts by UTC weekday (0 = Sunday) x hour of day. */
export function weekHourGrid(rows: HourRow[], fromHour: number, toHour: number) {
  const mints = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
  const burns = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
  for (const [h, mc, , bc] of rows) {
    if (h < fromHour || h >= toHour) continue;
    const date = new Date(h * 3600 * 1000);
    mints[date.getUTCDay()][date.getUTCHours()] += mc;
    burns[date.getUTCDay()][date.getUTCHours()] += bc;
  }
  return { mints, burns };
}

/** Percent change of supply over a period given the net change in it; null when the start supply is zero. */
export function pctChange(supplyNow: bigint, net: bigint): number | null {
  const start = supplyNow - net;
  if (start <= 0n) return null;
  return (toTokens(net) / toTokens(start)) * 100;
}

/**
 * The check the rebuild runs: the change of supply between two points must equal the mints minus the burns emitted between
 * them. Returns the gap (reading difference minus event net); zero means they agree to the last unit.
 */
export function reconcile(supplyBefore: bigint, supplyAfter: bigint, events: { kind: "mint" | "burn"; value: bigint }[]) {
  let mint = 0n;
  let burn = 0n;
  for (const e of events) {
    if (e.kind === "mint") mint += e.value;
    else burn += e.value;
  }
  const net = mint - burn;
  const gap = supplyAfter - supplyBefore - net;
  return { mint, burn, net, gap, agrees: gap === 0n };
}
