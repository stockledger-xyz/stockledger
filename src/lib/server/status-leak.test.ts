import { test } from "node:test";
import assert from "node:assert/strict";

// A ledger refresh and a readings read that fail with upstream text carrying an RPC URL and key: the public status and the
// API answers carry only fixed words.
const SECRET_URL = "https://x.alchemy.com/v2/SECRETKEY123456789012345";
process.env.STOCKLEDGER_NO_LIVE = "1";
process.env.ROBINHOOD_RPC_URL = "http://127.0.0.1:9/v2/SECRETKEY123456789012345";

test("status() and /api/board, /api/proof never carry upstream error text", async () => {
  const logged = console.error;
  const lines: string[] = [];
  console.error = (...a: unknown[]) => void lines.push(a.map(String).join(" "));
  try {
    const { ledger, refresh } = await import("./ledger");
    const l = ledger();
    // give the ledger one token so refresh() runs and fails against the dead RPC
    l.tokens.push({ a: "0xd0601ce157db5bdc3162bbac2a2c8af5320d9eec", uid: "0x00", created: 1, tx: "0x00", symbol: "NVDA", name: "NVIDIA", decimals: 18, supply: "0", multiplier: "0", official: true, feed: null });
    l.cursor = 1;
    l.anchor = [0, 0];
    await refresh();
    assert.equal(l.lastError, "refresh failed");
    l.lastError = `boom ${SECRET_URL}`; // even if raw text ever got in, status() must not pass it on
    const { status } = await import("./views");
    assert.equal(status(l).lastError, "a refresh failed; the ledger keeps the last good state");
    for (const path of ["board", "proof", "health"]) {
      const { GET } = await import(`../../app/api/${path}/route`);
      const text = await (await GET(new Request(`http://localhost/api/${path}`))).text();
      for (const leak of ["alchemy", "SECRET", "/v2/", "127.0.0.1:9", "boom"]) assert.equal(text.includes(leak), false, `"${leak}" in /api/${path}`);
    }
    for (const line of lines) for (const leak of ["alchemy", "SECRET", "/v2/"]) assert.equal(line.includes(leak), false, line);
  } finally {
    console.error = logged;
  }
});
