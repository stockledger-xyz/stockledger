import { test } from "node:test";
import assert from "node:assert/strict";

// STOCKLEDGER_NO_LIVE=1 must keep a page view from reading the chain: no first-view extension, even on a cold process.
process.env.STOCKLEDGER_NO_LIVE = "1";
process.env.ROBINHOOD_RPC_URL = "http://127.0.0.1:9";

test("fresh() serves the snapshot without a chain read when STOCKLEDGER_NO_LIVE=1", async () => {
  const realFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async (...a: Parameters<typeof fetch>) => {
    calls++;
    return realFetch(...a);
  }) as typeof fetch;
  try {
    const { ledger } = await import("./ledger");
    const l = ledger();
    l.tokens.push({ a: "0xd0601ce157db5bdc3162bbac2a2c8af5320d9eec", uid: "0x00", created: 1, tx: "0x00", symbol: "NVDA", name: "NVIDIA", decimals: 18, supply: "0", multiplier: "0", official: true, feed: null });
    l.refreshedAt = 0;
    const { fresh } = await import("./views");
    const t0 = Date.now();
    assert.equal(await fresh(), l);
    assert.equal(calls, 0, "no RPC call");
    assert.equal(l.refreshing, null);
    assert.ok(Date.now() - t0 < 1_000, "no 4 s wait for a refresh");
  } finally {
    globalThis.fetch = realFetch;
  }
});
