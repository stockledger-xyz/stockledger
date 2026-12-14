import { test } from "node:test";
import assert from "node:assert/strict";
import { STOCK_FACTORY, TRANSFER_TOPIC, ZERO_TOPIC } from "@/config/chainfacts";
import { MAX_CALL_DATA, MAX_FOREIGN_GAS, checkBatch, checkLogFilter, isPlainRead, readTargets, runRelay, setOfficialTokens } from "./relay";

const NVDA = "0xd0601ce157db5bdc3162bbac2a2c8af5320d9eec";
const LOOK_ALIKE = "0xa0f54f4de786c0210f08478fc6c15ab57da0d9a7";
const STRANGER = "0x000000000000000000000000000000000000dead";
setOfficialTokens([NVDA]);
const call = (to: string, data = "0x", extra: Record<string, unknown> = {}) => ({ method: "eth_call", params: [{ to, data, ...extra }, "latest"] });
const logs = (f: Record<string, unknown>) => ({ method: "eth_getLogs", params: [f] });
const mintFilter = (address: string, from = "0x1", to = "0x2") => ({ address, topics: [TRANSFER_TOPIC, ZERO_TOPIC], fromBlock: from, toBlock: to });
const burnFilter = (address: string, from = "0x1", to = "0x2") => ({ address, topics: [TRANSFER_TOPIC, null, ZERO_TOPIC], fromBlock: from, toBlock: to });

test("reads of known contracts are priced; the factory is known", () => {
  assert.ok(readTargets().has(STOCK_FACTORY));
  const out = checkBatch([call(STOCK_FACTORY, "0x97bb3ce9" + "0".repeat(64))]);
  assert.ok("units" in out && out.units > 0);
});

test("mint and burn logs of an official token pass, within 10,000,000 blocks", () => {
  assert.ok("units" in checkBatch([logs(mintFilter(NVDA))]));
  assert.ok("units" in checkBatch([logs(burnFilter(NVDA, "0x0", "0x98967f"))]));
  assert.ok("error" in checkBatch([logs(burnFilter(NVDA, "0x0", "0x989680"))]), "10,000,001 blocks");
});

test("logs of other tokens, other topics, many addresses or open ranges are refused", () => {
  assert.match(checkLogFilter(mintFilter(LOOK_ALIKE)) ?? "", /official/);
  assert.ok(checkLogFilter({ ...mintFilter(NVDA), address: [NVDA] }));
  assert.ok(checkLogFilter({ address: NVDA, topics: [TRANSFER_TOPIC], fromBlock: "0x1", toBlock: "0x2" }));
  assert.ok(checkLogFilter({ address: NVDA, topics: [TRANSFER_TOPIC, ZERO_TOPIC], fromBlock: "0x1" }));
  assert.ok(checkLogFilter({ ...mintFilter(NVDA), blockHash: "0x00" }));
  assert.ok(checkLogFilter({ ...mintFilter(NVDA), fromBlock: "0x5", toBlock: "0x1" }));
  assert.ok("error" in checkBatch([{ method: "eth_getLogs", params: [mintFilter(NVDA), mintFilter(NVDA)] }]));
});

test("unknown calls, state overrides and signed transactions are refused", () => {
  assert.ok("error" in checkBatch([call(STRANGER)]));
  assert.ok("error" in checkBatch([call(STRANGER, "0xa9059cbb" + "0".repeat(128))]));
  assert.ok("error" in checkBatch([{ method: "eth_sendRawTransaction", params: ["0x02f8"] }]));
  assert.ok("error" in checkBatch([{ method: "eth_call", params: [{ to: STOCK_FACTORY, data: "0x" }, "latest", { [STOCK_FACTORY]: { code: "0x00" } }] }]));
  assert.ok("error" in checkBatch([{ method: "eth_getStorageAt", params: [NVDA, "0x0"] }]));
});

test("plain reads of any address get a low gas cap: totalSupply, uiMultiplier, latestRoundData", () => {
  for (const sel of ["0x18160ddd", "0xa60bf13d", "0xfeaf968c", "0x7284e416"]) {
    const tx = { to: STRANGER, data: sel } as Record<string, unknown>;
    assert.ok("units" in checkBatch([{ method: "eth_call", params: [tx, "latest"] }]), sel);
    assert.equal(Number(BigInt(tx.gas as string)), MAX_FOREIGN_GAS);
  }
  assert.ok(isPlainRead("0x18160ddd"));
  assert.ok(!isPlainRead("0x18160ddd00"));
  const tx = { to: STRANGER, data: "0x18160ddd", gas: "0x" + (MAX_FOREIGN_GAS + 1).toString(16) };
  assert.ok("error" in checkBatch([{ method: "eth_call", params: [tx, "latest"] }]));
});

test("input is folded into data, disagreeing fields and odd field names are refused, call data has a cap", () => {
  const tx = { to: STOCK_FACTORY, input: "0x97bb3ce9" + "0".repeat(64) } as Record<string, unknown>;
  assert.ok("units" in checkBatch([{ method: "eth_call", params: [tx, "latest"] }]));
  assert.equal(tx.data, "0x97bb3ce9" + "0".repeat(64));
  assert.ok("error" in checkBatch([call(STOCK_FACTORY, "0x01", { input: "0x02" })]));
  assert.ok("error" in checkBatch([call(STOCK_FACTORY, "0x01", { TO: STRANGER })]));
  assert.ok("error" in checkBatch([call(STOCK_FACTORY, "0x" + "a".repeat(MAX_CALL_DATA))]));
});

test("a refused batch never reaches the chain, and budgets are charged first", async () => {
  let reached = 0;
  const deps = {
    charge: async () => null,
    one: async () => {
      reached++;
      return { result: "0x1" };
    },
    many: async () => {
      reached++;
      return [];
    },
  };
  const bad = await runRelay(logs(mintFilter(LOOK_ALIKE)), deps);
  assert.equal(bad.status, 400);
  assert.equal(reached, 0);
  const limited = await runRelay(logs(mintFilter(NVDA)), { ...deps, charge: async () => "busy" });
  assert.equal(limited.status, 429);
  assert.equal(reached, 0);
  const ok = await runRelay(logs(mintFilter(NVDA)), deps);
  assert.equal(ok.status, 200);
  assert.equal(reached, 1);
});
