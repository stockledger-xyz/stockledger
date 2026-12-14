#!/usr/bin/env node
// Checks a StockLedgerBook deployment against this repository, using only the chain:
//   node scripts/verify-deployment.mjs --book 0x… --tx 0x…
// 1. chain id is 4663; 2. the creation transaction carries this repository's compiled StockLedgerBook creation code followed by
// constructor arguments, and created exactly that address; 3. the arguments equal src/config/contracts.ts PARAMS and read back
// from the contract (FACTORY, MIN_GAP, PROXY_CODEHASH, FEED_OWNER); 4. the deployed runtime code equals what this repository's
// creation code produces with those arguments (an eth_call of the creation code); 5. the reference token is official
// (officialReason = 0) and a known look-alike is not; 6. the contract holds no ETH.
// RPC: VERIFY_RPC_URL if set (any URL), otherwise the official Robinhood Chain RPC resolved over DNS-over-HTTPS.
// Exit code 0 only when every check passes.
import { decodeAbiParameters, decodeFunctionResult, encodeAbiParameters, encodeFunctionData, getAddress, keccak256 } from "viem";
import { rpc as rhRpc } from "./rhrpc.mjs";
import { ABI, ART, ARG_TYPES, ARGS, PARAMS } from "./book-config.mjs";

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, v, i, all) => (v.startsWith("--") ? [...acc, [v.slice(2), all[i + 1]]] : acc), []));
const URL_ = process.env.VERIFY_RPC_URL;
const rpc = URL_
  ? async (method, params = []) => {
      const r = await fetch(URL_, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }).then((x) => x.json());
      if (r.error) throw new Error(r.error.message);
      return r.result;
    }
  : rhRpc;
const LOOK_ALIKE = "0xa0f54f4de786c0210f08478fc6c15ab57da0d9a7"; // calls itself NVDA, not deployed by the factory (read on chain)

let failed = 0;
const check = (label, ok, detail = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
};
const book = args.book && getAddress(args.book);
if (!book || !args.tx) {
  console.log("usage: verify-deployment.mjs --book 0x… --tx 0x…");
  process.exit(2);
}
const read = async (fn, a = []) => decodeFunctionResult({ abi: ABI, functionName: fn, data: await rpc("eth_call", [{ to: book, data: encodeFunctionData({ abi: ABI, functionName: fn, args: a }) }, "latest"]) });

const chainId = Number(BigInt(await rpc("eth_chainId")));
check("chain id 4663 (Robinhood Chain)", chainId === 4663, `got ${chainId}`);
const deployed = (await rpc("eth_getCode", [book, "latest"])) ?? "0x";
check("StockLedgerBook has code", deployed.length > 2);
const tx = await rpc("eth_getTransactionByHash", [args.tx]);
const rc = await rpc("eth_getTransactionReceipt", [args.tx]);
check("creation tx created this address", !!rc && rc.status === "0x1" && rc.contractAddress && getAddress(rc.contractAddress) === book, rc?.contractAddress ?? "no receipt");
if (rc) console.log(`      deploy gas used: ${Number(BigInt(rc.gasUsed)).toLocaleString("en-US")}`);
const code = ART.StockLedgerBook.toLowerCase();
const input = (tx?.input ?? "").toLowerCase();
check("creation code equals this repository's StockLedgerBook", input.startsWith(code), `${(code.length - 2) / 2} bytes, sha256 ${ART.sha256}`);
if (input.startsWith(code)) {
  const [factory, reference, feed, gap] = decodeAbiParameters(ARG_TYPES, `0x${input.slice(code.length)}`);
  check(
    "constructor arguments equal src/config/contracts.ts",
    factory.toLowerCase() === PARAMS.factory && reference.toLowerCase() === PARAMS.referenceToken && feed.toLowerCase() === PARAMS.referenceFeed && Number(gap) === PARAMS.minGap,
    `${factory} ${reference} ${feed} ${gap}`,
  );
}
check("FACTORY and MIN_GAP read back", String(await read("FACTORY")).toLowerCase() === PARAMS.factory && Number(await read("MIN_GAP")) === PARAMS.minGap);
check("PROXY_CODEHASH equals the site's", String(await read("PROXY_CODEHASH")).toLowerCase() === PARAMS.proxyCodehash);
check("FEED_OWNER equals the site's", String(await read("FEED_OWNER")).toLowerCase() === PARAMS.feedOwner);
const runtime = await rpc("eth_call", [{ data: code + encodeAbiParameters(ARG_TYPES, ARGS).slice(2) }, "latest"]).catch(() => null);
check("runtime code equals what this repository's creation code produces", !!runtime && keccak256(runtime) === keccak256(deployed), runtime ? keccak256(deployed) : "creation eth_call failed");
check("reference token is official (officialReason 0)", Number(await read("officialReason", [PARAMS.referenceToken])) === 0);
check("a known look-alike is not", Number(await read("officialReason", [LOOK_ALIKE])) !== 0);
check("holds no ETH", BigInt(await rpc("eth_getBalance", [book, "latest"])) === 0n);
console.log(failed ? `\n${failed} check(s) failed` : "\nAll checks passed");
process.exit(failed ? 1 : 0);
