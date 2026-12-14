#!/usr/bin/env node
// Writes data/ledger.json.gz (the snapshot the server starts from) out of the index progress file.
//   node scripts/write-snapshot.mjs
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";

const dir = process.env.INDEX_CACHE_DIR ? process.env.INDEX_CACHE_DIR.replace(/\/?$/, "/") : fileURLToPath(new URL("../../referensi/index-cache/", import.meta.url));
const p = JSON.parse(readFileSync(`${dir}ledger-progress.json`, "utf8"));
if (!p.tokens || !p.supplyAt) throw new Error("the index run has not finished (no supply read yet)");

const hourly = {};
for (const [key, h] of Object.entries(p.hourly)) {
  const [a, hour] = key.split("|");
  (hourly[a] ??= []).push([Number(hour), h[0], h[1], h[2], h[3]]);
}
for (const rows of Object.values(hourly)) rows.sort((x, y) => x[0] - y[0]);

const snapshot = {
  v: 1,
  chainId: 4663,
  builtAt: new Date().toISOString(),
  days: p.days,
  startBlock: p.startBlock,
  startTime: p.anchors[0][1],
  cursor: p.cursor,
  anchor: p.anchors.at(-1),
  supplyBlock: p.supplyBlock,
  counts: p.counts,
  feedReference: p.feedReference,
  tokens: p.tokens.map((t) => ({ ...t, supply: p.supplyAt[t.a] ?? t.supply, feed: p.feeds[t.a] ?? null })),
  hourly,
  top: p.top,
  sameTx: p.sameTx,
};
mkdirSync(fileURLToPath(new URL("../data/", import.meta.url)), { recursive: true });
const body = gzipSync(JSON.stringify(snapshot), { level: 9 });
writeFileSync(fileURLToPath(new URL("../data/ledger.json.gz", import.meta.url)), body);
console.log(`data/ledger.json.gz ${(body.length / 1024).toFixed(0)} KB: ${snapshot.tokens.length} tokens, blocks ${p.startBlock}..${p.cursor - 1}, ${p.counts.mints} mints / ${p.counts.burns} burns, ${Object.keys(p.feeds).length} feeds, ${p.sameTx.length} same-transaction pairs`);
