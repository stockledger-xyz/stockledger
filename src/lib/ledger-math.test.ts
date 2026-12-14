import { test } from "node:test";
import assert from "node:assert/strict";
import { ONE, dailyNet, dailySupply, pctChange, reconcile, sumHours, toTokens, weekHourGrid, type HourRow } from "./ledger-math";

const d0 = 20_000; // a UTC day number
const h = (day: number, hour: number) => (d0 + day) * 24 + hour;
const rows: HourRow[] = [
  [h(0, 14), 2, 5n * ONE, 1, 1n * ONE],
  [h(1, 15), 1, 3n * ONE, 0, 0n],
  [h(2, 9), 0, 0n, 2, 4n * ONE],
  [h(2, 20), 1, 1n * ONE, 0, 0n],
];

test("sums count only the hours inside the window", () => {
  const s = sumHours(rows, h(1, 0), h(3, 0));
  assert.deepEqual([s.mintCount, s.burnCount, s.netRaw], [2, 2, 0n]);
});

test("daily supply walks back from the supply now: each day's close minus that day's net gives the day before", () => {
  const now = 100n * ONE;
  const closes = dailySupply(rows, now, h(2, 23), d0, d0 + 2);
  assert.deepEqual(closes, [100n * ONE, 103n * ONE, 100n * ONE]);
  // day 2 net = -4 + 1 = -3 => close day 1 = 100 + 3 = 103; day 1 net = +3 => close day 0 = 100
  const nets = dailyNet(rows, d0, d0 + 2).map((x) => x.mint - x.burn);
  assert.deepEqual(nets, [4n * ONE, 3n * ONE, -3n * ONE]);
  assert.equal(closes[2] - closes[1], nets[2]);
  assert.equal(closes[1] - closes[0], nets[1]);
});

test("events after the last day shown are taken off before walking back", () => {
  const closes = dailySupply(rows, 50n * ONE, h(2, 23), d0, d0 + 1);
  // day 2 net -3 is taken off first (50 + 3 = 53 at the close of day 1), then day 1's +3 (50 at the close of day 0)
  assert.deepEqual(closes, [50n * ONE, 53n * ONE]);
});

test("weekday x hour grid puts counts in UTC cells", () => {
  const g = weekHourGrid(rows, h(0, 0), h(3, 0));
  const wd = new Date(h(0, 14) * 3600_000).getUTCDay();
  assert.equal(g.mints[wd][14], 2);
  assert.equal(g.burns[wd][14], 1);
});

test("percent change and token units", () => {
  assert.equal(pctChange(110n * ONE, 10n * ONE), 10);
  assert.equal(pctChange(5n * ONE, 5n * ONE), null, "no start supply");
  assert.equal(toTokens(-15n * ONE / 10n), -1.5);
});

test("reconcile: zero gap only when the events explain the change exactly", () => {
  assert.ok(reconcile(10n, 12n, [{ kind: "mint", value: 5n }, { kind: "burn", value: 3n }]).agrees);
  assert.equal(reconcile(10n, 13n, [{ kind: "mint", value: 5n }, { kind: "burn", value: 3n }]).gap, 1n);
});
