#!/usr/bin/env node
// Builds the supply ledger snapshot the site starts from: every mint (Transfer from 0x0) and burn (Transfer to 0x0) of every
// official Robinhood stock token over the last DAYS days, read from the official RPC and folded into hourly totals per token.
//
//   node scripts/index-ledger.mjs [--days 30]       resumable; progress in ../referensi/index-cache/ledger-progress.json
//   node scripts/write-snapshot.mjs                 writes data/ledger.json.gz from the progress file
//
// Official = listed by Robinhood's token factory (its deploy events) AND the factory answers tokenAddress(uid) == token AND the
// runtime code hash is Robinhood's stock-token proxy hash: the same rule StockLedgerBook applies on chain.
// Hours: the node leaves blockTimestamp empty in logs, so each log's time is interpolated between the times of the two window
// edges it sits in (windows of 100,000 blocks, about 3 hours). Measured block time varies by about 5% between windows.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { decodeAbiParameters, decodeFunctionResult, encodeFunctionData, keccak256, parseAbi } from "viem";
import { paced, eachLogs } from "./rhlogs.mjs";
import { FACTORY, DEPLOYED_TOPIC, PROXY_CODEHASH, TRANSFER_TOPIC, ZERO_TOPIC, MULTICALL3, FEED_DIRECTORY, FEED_FORMS } from "./ledger-config.mjs";

const args = process.argv.slice(2);
const DAYS = Number(args[args.indexOf("--days") + 1] || 30) || 30;
const WINDOW = 100_000; // the node refuses multi-address getLogs over more than 100,000 blocks
const dir = process.env.INDEX_CACHE_DIR ? process.env.INDEX_CACHE_DIR.replace(/\/?$/, "/") : fileURLToPath(new URL("../../referensi/index-cache/", import.meta.url));
mkdirSync(dir, { recursive: true });
const PROGRESS = `${dir}ledger-progress.json`;
const hx = (n) => "0x" + n.toString(16);
const mcAbi = parseAbi(["function aggregate3((address target,bool allowFailure,bytes callData)[] calls) payable returns ((bool success,bytes returnData)[])"]);
const tokAbi = parseAbi(["function totalSupply() view returns (uint256)", "function symbol() view returns (string)", "function name() view returns (string)", "function uiMultiplier() view returns (uint256)", "function decimals() view returns (uint8)", "function uid() view returns (bytes32)"]);
const facAbi = parseAbi(["function tokenAddress(bytes32) view returns (address)"]);
const feedAbi = parseAbi(["function description() view returns (string)", "function owner() view returns (address)", "function decimals() view returns (uint8)", "function latestRoundData() view returns (uint80,int256,uint256,uint256,uint80)"]);

async function multicall(calls, block = "latest") {
  const out = [];
  for (let i = 0; i < calls.length; i += 200) {
    const part = calls.slice(i, i + 200);
    const data = encodeFunctionData({ abi: mcAbi, functionName: "aggregate3", args: [part.map((c) => ({ target: c.target, allowFailure: true, callData: c.data }))] });
    const res = decodeFunctionResult({ abi: mcAbi, functionName: "aggregate3", data: await paced("eth_call", [{ to: MULTICALL3, data }, block]) });
    res.forEach((r, k) => {
      const c = part[k];
      let v = null;
      if (r.success && r.returnData !== "0x") {
        try { v = decodeFunctionResult({ abi: c.abi, functionName: c.fn, data: r.returnData }); } catch { v = null; }
      }
      out.push(v);
    });
  }
  return out;
}

/** Official stock tokens: factory deploy events, each confirmed by tokenAddress(uid) and the proxy code hash. */
export async function readOfficials(head) {
  const deployed = [];
  await eachLogs({ address: FACTORY, topics: [DEPLOYED_TOPIC] }, 0, head, (logs) => {
    for (const l of logs) {
      const [token, name, symbol] = decodeAbiParameters([{ type: "address" }, { type: "string" }, { type: "string" }], l.data);
      deployed.push({ a: token.toLowerCase(), uid: l.topics[1], name, symbol, created: parseInt(l.blockNumber, 16), tx: l.transactionHash });
    }
  });
  const fns = ["totalSupply", "symbol", "name", "uiMultiplier", "decimals"];
  const calls = deployed.flatMap((d) => [
    ...fns.map((fn) => ({ target: d.a, abi: tokAbi, fn, data: encodeFunctionData({ abi: tokAbi, functionName: fn }) })),
    { target: FACTORY, abi: facAbi, fn: "tokenAddress", data: encodeFunctionData({ abi: facAbi, functionName: "tokenAddress", args: [d.uid] }) },
  ]);
  const res = await multicall(calls, hx(head));
  const out = [];
  for (let i = 0; i < deployed.length; i++) {
    const d = deployed[i];
    const r = res.slice(i * 6, i * 6 + 6);
    const code = await paced("eth_getCode", [d.a, hx(head)]);
    const listed = (r[5] ?? "").toLowerCase() === d.a;
    const codeOk = keccak256(code) === PROXY_CODEHASH;
    out.push({
      a: d.a, uid: d.uid, created: d.created, tx: d.tx,
      symbol: r[1] ?? d.symbol, name: r[2] ?? d.name, decimals: r[4] ?? 18,
      supply: (r[0] ?? 0n).toString(), multiplier: (r[3] ?? 0n).toString(),
      official: listed && codeOk,
    });
  }
  return out;
}

/** Candidate feeds from Chainlink's public directory, each checked on chain with StockLedgerBook's own feed rule. */
export async function readFeeds(tokens, referenceFeed, head) {
  let list = [];
  try {
    const r = await fetch(FEED_DIRECTORY, { signal: AbortSignal.timeout(20000) });
    list = await r.json();
  } catch (e) {
    console.error("feed directory unavailable:", e.message);
    return { feeds: {}, referenceOwner: null };
  }
  const refCode = keccak256(await paced("eth_getCode", [referenceFeed, hx(head)]));
  const [refOwner] = await multicall([{ target: referenceFeed, abi: feedAbi, fn: "owner", data: encodeFunctionData({ abi: feedAbi, functionName: "owner" }) }], hx(head));
  const feeds = {};
  for (const f of list) {
    const a = String(f.proxyAddress ?? "").toLowerCase();
    if (!/^0x[0-9a-f]{40}$/.test(a)) continue;
    const code = await paced("eth_getCode", [a, hx(head)]);
    if (keccak256(code) !== refCode) continue;
    const [owner, desc, dec, round] = await multicall(
      ["owner", "description", "decimals", "latestRoundData"].map((fn) => ({ target: a, abi: feedAbi, fn, data: encodeFunctionData({ abi: feedAbi, functionName: fn }) })),
      hx(head),
    );
    if (!owner || owner.toLowerCase() !== refOwner.toLowerCase() || dec !== 8 || !round || round[1] <= 0n) continue;
    for (const t of tokens) {
      if (!t.official) continue;
      if (FEED_FORMS(t.symbol).includes(desc)) feeds[t.a] = { feed: a, description: desc, answer: round[1].toString(), updatedAt: Number(round[3]) };
    }
  }
  return { feeds, referenceOwner: refOwner.toLowerCase(), referenceCodehash: refCode };
}

async function blockTime(n) {
  const b = await paced("eth_getBlockByNumber", [hx(n), false]);
  return parseInt(b.timestamp, 16);
}

async function main() {
  const head = parseInt(await paced("eth_blockNumber", []), 16);
  let p = existsSync(PROGRESS) ? JSON.parse(readFileSync(PROGRESS, "utf8")) : null;
  if (!p) {
    const headTime = await blockTime(head);
    // estimate the first block of the window from the measured block time over the last 1,000,000 blocks
    const t1 = await blockTime(head - 1_000_000);
    const perBlock = (headTime - t1) / 1_000_000;
    const start = Math.floor((head - Math.ceil((DAYS * 86400) / perBlock)) / WINDOW) * WINDOW;
    p = { version: 1, days: DAYS, startBlock: start, cursor: start, anchors: [[start, await blockTime(start)]], hourly: {}, top: {}, sameTx: [], counts: { mints: 0, burns: 0 } };
    console.log(`new index from block ${start} (${DAYS} days, ${perBlock.toFixed(4)} s per block)`);
  }
  const tokens = await readOfficials(head);
  const official = tokens.filter((t) => t.official).map((t) => t.a);
  console.log(`officials: ${official.length} of ${tokens.length} factory deploys`);
  const { feeds, referenceOwner, referenceCodehash } = await readFeeds(tokens, "0x78f3556b67e17df817d51ef5a990cdaf09e8d3a9", head);
  console.log(`feeds bound by the on-chain rule: ${Object.keys(feeds).length}`);
  let tip = head;
  for (;;) {
    if (p.cursor > tip) {
      // catch up to the newest block once more, so the supply read below sits on the block the events end on
      tip = parseInt(await paced("eth_blockNumber", []), 16);
      if (p.cursor > tip) break;
    }
    const head = tip;
    const lo = p.cursor, hi = Math.min(lo + WINDOW - 1, head);
    const [tLo] = p.anchors.at(-1);
    if (tLo !== lo) throw new Error("anchor mismatch");
    const timeHi = await blockTime(Math.min(hi + 1, head));
    const timeLo = p.anchors.at(-1)[1];
    const at = (b) => timeLo + ((b - lo) / (hi + 1 - lo)) * (timeHi - timeLo);
    const mints = await paced("eth_getLogs", [{ address: official, topics: [TRANSFER_TOPIC, ZERO_TOPIC], fromBlock: hx(lo), toBlock: hx(hi) }]);
    const burns = await paced("eth_getLogs", [{ address: official, topics: [TRANSFER_TOPIC, null, ZERO_TOPIC], fromBlock: hx(lo), toBlock: hx(hi) }]);
    const perTx = new Map();
    for (const [kind, logs] of [["m", mints], ["b", burns]]) {
      for (const l of logs) {
        if (l.removed) continue;
        const a = l.address.toLowerCase();
        const block = parseInt(l.blockNumber, 16);
        const value = BigInt(l.data);
        const hour = Math.floor(at(block) / 3600);
        const key = `${a}|${hour}`;
        const h = (p.hourly[key] ??= [0, "0", 0, "0"]);
        if (kind === "m") { h[0]++; h[1] = (BigInt(h[1]) + value).toString(); p.counts.mints++; } else { h[2]++; h[3] = (BigInt(h[3]) + value).toString(); p.counts.burns++; }
        const who = kind === "m" ? "0x" + l.topics[2].slice(26) : "0x" + l.topics[1].slice(26);
        const top = (p.top[a] ??= []);
        top.push([block, l.transactionHash, kind, value.toString(), who, Math.round(at(block))]);
        top.sort((x, y) => (BigInt(y[3]) > BigInt(x[3]) ? 1 : BigInt(y[3]) < BigInt(x[3]) ? -1 : 0));
        if (top.length > 12) top.length = 12;
        const tk = `${l.transactionHash}|${a}`;
        const s = perTx.get(tk) ?? { m: 0n, b: 0n, block };
        s[kind] += value;
        perTx.set(tk, s);
      }
    }
    // A mint and a burn of the same token in one transaction: counted, and shown apart (they move no supply when equal).
    for (const [tk, s] of perTx) if (s.m > 0n && s.b > 0n) p.sameTx.push([tk.split("|")[0], tk.split("|")[1], s.block, s.m.toString(), s.b.toString()]);
    p.cursor = hi + 1;
    p.anchors.push([hi + 1, timeHi]);
    writeFileSync(PROGRESS, JSON.stringify(p));
    console.log(`  ${lo}..${hi}  mints ${mints.length}  burns ${burns.length}  total ${p.counts.mints}/${p.counts.burns}`);
  }
  // supply at the head block the last window ends on (the node keeps recent state only, so this is read right away)
  const head2 = p.cursor - 1;
  const supplies = await multicall(official.map((a) => ({ target: a, abi: tokAbi, fn: "totalSupply", data: encodeFunctionData({ abi: tokAbi, functionName: "totalSupply" }) })), hx(head2));
  p.tokens = tokens;
  p.feeds = feeds;
  p.feedReference = { owner: referenceOwner, codehash: referenceCodehash };
  p.supplyBlock = head2;
  p.supplyAt = Object.fromEntries(official.map((a, i) => [a, (supplies[i] ?? 0n).toString()]));
  p.head = head2;
  writeFileSync(PROGRESS, JSON.stringify(p));
  console.log("done");
}

if (fileURLToPath(import.meta.url) === resolve(process.argv[1] ?? "")) main().catch((e) => { console.error(e); process.exit(1); });
