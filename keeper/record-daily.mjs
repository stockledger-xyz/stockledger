#!/usr/bin/env node
/*
 * Daily keeper for StockLedgerBook: writes one supply reading for every official stock token with supply (recordMany, 64 per
 * transaction) and binds the Chainlink feed of every token that has none yet (bindFeed). Anyone can do the same from their own
 * wallet; the keeper has no extra power on the contract.
 *
 *   node keeper/record-daily.mjs              dry run (default): reads the chain, simulates every call, sends nothing
 *   node keeper/record-daily.mjs --send       signs and sends, with the key read from the file named below
 *
 * Environment (names only; the owner sets the values on the machine that runs it, never in the repository):
 *   STOCKLEDGER_KEEPER_KEY_FILE   path to a file holding the keeper's private key (0x + 64 hex). Only read with --send.
 *   KEEPER_RPC_URL                optional RPC URL; default: the official Robinhood Chain RPC (resolved over DNS-over-HTTPS)
 *   STOCKLEDGER_BOOK              optional book address; default: DEPLOYED.book in src/config/contracts.ts
 *
 * Before the book is deployed, the dry run simulates against a copy of the book placed at a spare address with an eth_call
 * state override (runtime code produced from this repository's creation code), so the plan and the count are real chain reads.
 */
import { readFileSync } from "node:fs";
import { decodeFunctionResult, encodeAbiParameters, encodeFunctionData, keccak256 } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { rpc as rhRpc } from "../scripts/rhrpc.mjs";
import { ABI, ART, ARG_TYPES, ARGS, PARAMS } from "../scripts/book-config.mjs";
import { readFeeds, readOfficials } from "../scripts/index-ledger.mjs";

const SEND = process.argv.includes("--send");
const BATCH = 64;
const VIRTUAL = "0x00000000000000000000000000000000005b0015";
const url = process.env.KEEPER_RPC_URL;
const rpc = url
  ? async (method, params = []) => {
      const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }).then((x) => x.json());
      if (r.error) throw new Error(`${method}: ${r.error.code} ${String(r.error.message).slice(0, 120)}`);
      return r.result;
    }
  : rhRpc;
const cfg = readFileSync(new URL("../src/config/contracts.ts", import.meta.url), "utf8");
const deployedBook = (/book: "(0x[0-9a-fA-F]{40})"/.exec(cfg) ?? [])[1] ?? "";
const book = (process.env.STOCKLEDGER_BOOK || deployedBook).toLowerCase();
const log = (...a) => console.log(new Date().toISOString(), ...a);

const head = Number(BigInt(await rpc("eth_blockNumber")));
log(`head ${head}${book ? `, book ${book}` : ", book not deployed: simulating a copy"}`);
let target = book;
let override;
if (!book) {
  if (SEND) throw new Error("--send needs a deployed book (DEPLOYED.book or STOCKLEDGER_BOOK)");
  const runtime = await rpc("eth_call", [{ data: ART.StockLedgerBook + encodeAbiParameters(ARG_TYPES, ARGS).slice(2) }, "latest"]);
  target = VIRTUAL;
  override = { [VIRTUAL]: { code: runtime } };
  log(`copy runtime ${runtime.length / 2 - 1} bytes, keccak ${keccak256(runtime).slice(0, 18)}…`);
}
const call = async (fn, args, from) => {
  const data = encodeFunctionData({ abi: ABI, functionName: fn, args });
  const params = [{ to: target, data, ...(from ? { from } : {}) }, "latest"];
  if (override) params.push(override);
  return decodeFunctionResult({ abi: ABI, functionName: fn, data: await rpc("eth_call", params) });
};

const tokens = (await readOfficials(head)).filter((t) => t.official && BigInt(t.supply) > 0n);
log(`${tokens.length} official stock tokens with supply`);
const due = [];
for (const t of tokens) {
  const next = Number(await call("nextRecordBlock", [t.a]));
  if (next <= head + 1) due.push(t);
}
log(`${due.length} due for a reading`);

const { feeds } = await readFeeds(tokens, PARAMS.referenceFeed, head);
const binds = [];
for (const t of tokens) {
  const f = feeds[t.a];
  if (!f) continue;
  const bound = String(await call("feedOf", [t.a])).toLowerCase();
  if (bound !== "0x0000000000000000000000000000000000000000") continue;
  const reason = Number(await call("feedReason", [t.a, f.feed]));
  if (reason === 0) binds.push({ token: t, feed: f.feed, description: f.description });
  else log(`skip ${t.symbol}: feed ${f.feed} reason ${reason}`);
}
log(`${binds.length} feeds to bind`);

const txs = [];
for (const b of binds) txs.push({ what: `bindFeed ${b.token.symbol} ${b.feed} (${b.description})`, data: encodeFunctionData({ abi: ABI, functionName: "bindFeed", args: [b.token.a, b.feed] }), fn: "bindFeed", args: [b.token.a, b.feed] });
for (let i = 0; i < due.length; i += BATCH) {
  const part = due.slice(i, i + BATCH).map((t) => t.a);
  txs.push({ what: `recordMany ${part.length} tokens (${due.slice(i, i + BATCH).map((t) => t.symbol).slice(0, 6).join(", ")}…)`, data: encodeFunctionData({ abi: ABI, functionName: "recordMany", args: [part] }), fn: "recordMany", args: [part] });
}

if (!SEND) {
  for (const tx of txs) {
    const res = await call(tx.fn, tx.args);
    log(`DRY ${tx.what}${tx.fn === "recordMany" ? ` -> would write ${res}` : " -> accepted"}`);
  }
  log(`dry run done: ${txs.length} transactions planned, nothing sent`);
  process.exit(0);
}

const keyFile = process.env.STOCKLEDGER_KEEPER_KEY_FILE;
if (!keyFile) throw new Error("STOCKLEDGER_KEEPER_KEY_FILE is not set");
const key = readFileSync(keyFile, "utf8").trim();
if (!/^0x[0-9a-fA-F]{64}$/.test(key)) throw new Error("the key file must hold 0x + 64 hex characters");
const account = privateKeyToAccount(key);
const chainId = Number(BigInt(await rpc("eth_chainId")));
if (chainId !== 4663) throw new Error(`expected chain 4663, got ${chainId}`);
let nonce = Number(BigInt(await rpc("eth_getTransactionCount", [account.address, "pending"])));
for (const tx of txs) {
  const base = { from: account.address, to: target, data: tx.data };
  const gas = (BigInt(await rpc("eth_estimateGas", [base])) * 130n) / 100n;
  const block = await rpc("eth_getBlockByNumber", ["latest", false]);
  const maxPriorityFeePerGas = 1_000_000n;
  const maxFeePerGas = BigInt(block.baseFeePerGas) * 2n + maxPriorityFeePerGas;
  const raw = await account.signTransaction({ chainId, type: "eip1559", to: target, data: tx.data, gas, maxFeePerGas, maxPriorityFeePerGas, nonce: nonce++, value: 0n });
  const hash = await rpc("eth_sendRawTransaction", [raw]);
  log(`SENT ${tx.what} ${hash}`);
  for (let k = 0; k < 60; k++) {
    const rc = await rpc("eth_getTransactionReceipt", [hash]);
    if (rc) {
      log(`${rc.status === "0x1" ? "OK" : "FAILED"} block ${Number(BigInt(rc.blockNumber))} gas ${Number(BigInt(rc.gasUsed))}`);
      break;
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
}
log("done");
