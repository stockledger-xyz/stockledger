import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

// An upstream RPC whose every error message carries its own URL and key. None of it may reach a relay answer.
const SECRET_URL = "https://x.alchemy.com/v2/SECRETKEY123456789012345";
const NVDA = "0xd0601ce157db5bdc3162bbac2a2c8af5320d9eec";
let server: Server;

before(async () => {
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const body = JSON.parse(raw);
      const one = (c: { id: number; method: string; params: unknown[] }) => {
        const tx = (c.params?.[0] ?? {}) as { data?: string };
        if (c.method === "eth_call" && tx.data === "0xdeadbeef") return { jsonrpc: "2.0", id: c.id, error: { code: 3, message: `execution reverted: ${SECRET_URL}`, data: "0x08c379a0" } };
        if (c.method === "eth_call" && tx.data === "0xbadda7a0") return { jsonrpc: "2.0", id: c.id, error: { code: 3, message: "execution reverted", data: `see ${SECRET_URL}` } };
        if (c.method === "eth_getLogs") return { jsonrpc: "2.0", id: c.id, error: { code: -32005, message: `query returned more than 10000 results (${SECRET_URL})` } };
        return { jsonrpc: "2.0", id: c.id, error: { code: -32000, message: `upstream failure at ${SECRET_URL} internal 10.0.0.7` } };
      };
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify(Array.isArray(body) ? body.map(one) : one(body)));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v2/SECRETKEY0123456789abcdefXYZ`;
  process.env.ROBINHOOD_RPC_URL = url;
  process.env.STOCKLEDGER_NO_LIVE = "1";
});
after(() => server.close());

async function relay(body: unknown) {
  const { POST } = await import("../../app/api/rpc/route");
  const { setOfficialTokens } = await import("../relay");
  setOfficialTokens([NVDA]);
  const text = JSON.stringify(body);
  const res = await POST(new Request("http://localhost/api/rpc", { method: "POST", body: text, headers: { "content-type": "application/json", "content-length": String(text.length) } }));
  return res.text();
}

const FACTORY = "0x4783c67b63de2b358ac5951a7d41f47a38f3c046";
const LEAKS = ["alchemy", "SECRET", "/v2/", "https://", "10.0.0.7", "127.0.0.1"];
const quiet = async <T,>(fn: () => Promise<T>) => {
  const logged = console.error;
  const lines: string[] = [];
  console.error = (...a: unknown[]) => void lines.push(a.map(String).join(" "));
  try {
    return { out: await fn(), lines };
  } finally {
    console.error = logged;
  }
};
const noLeak = (text: string) => {
  for (const leak of LEAKS) assert.equal(text.toLowerCase().includes(leak.toLowerCase()), false, `"${leak}" leaked in ${text}`);
};

test("(1) a revert (code 3) whose message carries an RPC URL: fixed words and its hex data only", async () => {
  const { out } = await quiet(() => relay({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to: FACTORY, data: "0xdeadbeef" }, "latest"] }));
  noLeak(out);
  const j = JSON.parse(out);
  assert.deepEqual(j.error, { code: 3, message: "execution reverted", data: "0x08c379a0" });
});

test("(2) any other upstream error (code -32000 with a URL, a refused estimate, a refused log range): the fixed refusal only", async () => {
  const cases = [
    { jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to: FACTORY, data: "0x97bb3ce9" + "0".repeat(64) }, "latest"] },
    { jsonrpc: "2.0", id: 1, method: "eth_estimateGas", params: [{ to: "0x000000000000000000000000000000000000dEaD", value: "0x1" }] },
    { jsonrpc: "2.0", id: 1, method: "eth_getLogs", params: [{ address: NVDA, topics: ["0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef", "0x0000000000000000000000000000000000000000000000000000000000000000"], fromBlock: "0x1", toBlock: "0x2" }] },
  ];
  for (const c of cases) {
    const { out, lines } = await quiet(() => relay(c));
    noLeak(out);
    for (const line of lines) noLeak(line);
    assert.deepEqual(JSON.parse(out).error, { code: -32000, message: "RPC refused the request" }, c.method);
  }
});

test("(3) revert data that is not well-formed hex is dropped", async () => {
  const { out } = await quiet(() => relay({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to: FACTORY, data: "0xbadda7a0" }, "latest"] }));
  noLeak(out);
  assert.deepEqual(JSON.parse(out).error, { code: 3, message: "execution reverted" });
  const { revertData } = await import("../feeds/rpc");
  assert.equal(revertData("0x123"), null, "odd length");
  assert.equal(revertData("0x" + "ab".repeat(2049)), null, "over 4096 hex characters");
  assert.equal(revertData("0x08c379a0"), "0x08c379a0");
});
