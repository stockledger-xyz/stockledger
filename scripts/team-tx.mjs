#!/usr/bin/env node
// Writes ../referensi/TEAM-TX-1412.txt: the team's first transactions on StockLedgerBook, prepared and never sent. Calldata
// does not depend on the book's address, so it is final now; only the `to` address is filled in after deploy.
// Source: data/ledger.json.gz (official tokens with supply, feeds that pass the bindFeed rule, read on chain by the indexer).
//   node scripts/team-tx.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { encodeFunctionData } from "viem";
import { ABI, PARAMS } from "./book-config.mjs";

const snap = JSON.parse(gunzipSync(readFileSync(new URL("../data/ledger.json.gz", import.meta.url))).toString("utf8"));
const tokens = snap.tokens.filter((t) => t.official && BigInt(t.supply) > 0n);
const feeds = tokens.filter((t) => t.feed);
const L = [];
L.push("Stock Ledger: prepared team transactions on StockLedgerBook (Robinhood Chain 4663). PREPARED, NOT SENT.");
L.push(`Generated ${new Date().toISOString()} from data/ledger.json.gz (snapshot built ${snap.builtAt}, supply read at block ${snap.supplyBlock}).`);
L.push("to = the StockLedgerBook address after deploy (DEPLOYED.book). value = 0. From any wallet with a little ETH for gas.");
L.push("The keeper (node keeper/record-daily.mjs) builds the same calls from the chain at run time; this file is the reviewed first run.");
L.push(`Constructor (for reference): factory ${PARAMS.factory}, referenceToken ${PARAMS.referenceToken}, referenceFeed ${PARAMS.referenceFeed}, minGap ${PARAMS.minGap}.`);
L.push("Gas measured on a mainnet fork (not real txs): bindFeed ~112k-115k, record ~176k-193k first reading, recordMany of 3 ~371k.");
L.push("");
L.push(`== Step 1: bind ${feeds.length} Chainlink feeds (one tx each; each feed was checked with the contract's own rule by the indexer) ==`);
feeds.forEach((t, i) => {
  L.push(`${String(i + 1).padStart(2, "0")}. bindFeed ${t.symbol}  token ${t.a}  feed ${t.feed.feed}  "${t.feed.description}"`);
  L.push(`    data ${encodeFunctionData({ abi: ABI, functionName: "bindFeed", args: [t.a, t.feed.feed] })}`);
});
L.push("");
const BATCH = 64;
const batches = [];
for (let i = 0; i < tokens.length; i += BATCH) batches.push(tokens.slice(i, i + BATCH));
L.push(`== Step 2: first reading of all ${tokens.length} official stock tokens with supply, in ${batches.length} recordMany calls of at most ${BATCH} ==`);
L.push("Send after step 1 so the first readings carry the feed answers. Repeat once a day (keeper) for at least 7 days.");
batches.forEach((b, i) => {
  L.push(`${i + 1}. recordMany ${b.length} tokens: ${b.map((t) => t.symbol).join(", ")}`);
  L.push(`    data ${encodeFunctionData({ abi: ABI, functionName: "recordMany", args: [b.map((t) => t.a)] })}`);
});
L.push("");
L.push("== After sending ==");
L.push("Add each hash to EVIDENCE_TXS in src/config/contracts.ts with one line on what it proves; /evidence then lists them.");
writeFileSync(new URL("../../referensi/TEAM-TX-1412.txt", import.meta.url), L.join("\n") + "\n");
console.log(`TEAM-TX-1412.txt: ${feeds.length} bindFeed + ${batches.length} recordMany`);
