#!/usr/bin/env node
// Local end-to-end only. On an anvil node forking Robinhood Chain (chain id 4663): deploys StockLedgerBook with the mainnet
// arguments except a short reading gap (scripts/deploy-anvil.mjs --min-gap, default 100 blocks instead of 30,000, so the run
// mines a few hundred blocks and anvil can still revert its snapshot), writes two NVDA readings one gap apart with a mint by
// Robinhood's real minter (impersonated) in between, and prints JSON with the address, block, gas, reading gas and the
// tokens the browser run uses. Refuses any RPC that is not on localhost.
//   node scripts/e2e-setup.mjs http://127.0.0.1:7201 [gap] > e2e.json
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { encodeFunctionData } from "viem";
import { ABI } from "./book-config.mjs";

const url = process.argv[2] ?? "http://127.0.0.1:7201";
if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(url)) throw new Error("local RPC only");
const GAP = Number(process.argv[3] ?? 100);
if (!(Number.isInteger(GAP) && GAP > 0 && GAP <= 30000)) throw new Error("gap must be 1 to 30,000 blocks");
const chainId = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] }) })
  .then((r) => r.json())
  .then((j) => Number(BigInt(j.result)));
if (chainId !== 4663) throw new Error(`expected chain id 4663, got ${chainId}`);
const d = JSON.parse(execFileSync("node", [fileURLToPath(new URL("./deploy-anvil.mjs", import.meta.url)), url, "--min-gap", String(GAP)], { encoding: "utf8" }).trim().split("\n").pop());
const rpc = async (method, params = []) => {
  const j = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }).then((r) => r.json());
  if (j.error) throw new Error(`${method}: ${j.error.message}`);
  return j.result;
};
const NVDA = "0xd0601ce157db5bdc3162bbac2a2c8af5320d9eec";
const MINTER = "0x050fdd80c8841e51ac84b8515fe9a5ce0d84b2cf"; // sent real NVDA mints on mainnet (read on chain)
const KEY0_ADDR = "0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266"; // anvil dev account 0
const pad = (h) => h.replace(/^0x/, "").padStart(64, "0");
const send = async (from, to, data) => {
  const hash = await rpc("eth_sendTransaction", [{ from, to, data, gas: "0x1e8480" }]);
  // a fork reads cold state through the paced relay, so a first transaction can take minutes to mine
  for (let k = 0; k < 600; k++) {
    const r = await rpc("eth_getTransactionReceipt", [hash]);
    if (r) {
      if (r.status !== "0x1") throw new Error(`tx failed ${hash}`);
      return { hash, gas: Number(BigInt(r.gasUsed)), block: Number(BigInt(r.blockNumber)) };
    }
    await new Promise((x) => setTimeout(x, 500));
  }
  throw new Error("no receipt");
};
const rec = encodeFunctionData({ abi: ABI, functionName: "record", args: [NVDA] });
const r1 = await send(KEY0_ADDR, d.book, rec);
await rpc("anvil_mine", [`0x${GAP.toString(16)}`]); // one gap, so the second reading opens
await rpc("anvil_setBalance", [MINTER, "0x8ac7230489e80000"]);
await rpc("anvil_impersonateAccount", [MINTER]);
const minted = await send(MINTER, NVDA, `0x40c10f19${pad("0x000000000000000000000000000000000000beef")}${pad((7n * 10n ** 18n).toString(16))}`);
await rpc("anvil_stopImpersonatingAccount", [MINTER]);
const r2 = await send(KEY0_ADDR, d.book, rec);
console.log(
  JSON.stringify({
    ...d,
    minGap: GAP,
    readings: { first: r1, mint: minted, second: r2 },
    official: { NVDA: "0xd0601ce157db5bdc3162bbac2a2c8af5320d9eec", AAPL: "0xaf3d76f1834a1d425780943c99ea8a608f8a93f9" },
    feeds: { NVDA: "0x379ec4f7c378f34a1b47e4f3cbebcbac3e8e9f15" },
    wallet: "0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65",
  }),
);
