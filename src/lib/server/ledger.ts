import "server-only";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { decodeFunctionResult, encodeFunctionData, parseAbi } from "viem";
import { MULTICALL3, MULTI_ADDRESS_SPAN, TRANSFER_TOPIC, ZERO_TOPIC } from "@/config/chainfacts";
import { rpc } from "@/lib/feeds/rpc";
import type { HourRow } from "@/lib/ledger-math";

/*
 * The supply ledger held by this server process. It starts from data/ledger.json.gz (scripts/index-ledger.mjs +
 * scripts/write-snapshot.mjs) and a background timer extends it from the chain: new mint/burn events of the official stock
 * tokens (address-filtered getLogs, windows of 100,000 blocks), then totalSupply(), uiMultiplier() and the bound Chainlink
 * answers at the block the events end on. Each extension also checks itself: the supply read now must equal the last supply read
 * plus the mints minus the burns seen in between, for every token; disagreements are counted and shown on /evidence.
 * One copy per process on globalThis, so route handlers and pages share it.
 */

export type FeedInfo = { feed: string; description: string; answer: string; updatedAt: number };
export type TokenInfo = {
  a: string;
  uid: string;
  created: number;
  tx: string;
  symbol: string;
  name: string;
  decimals: number;
  supply: string;
  multiplier: string;
  official: boolean;
  feed: FeedInfo | null;
};
export type TopEvent = [block: number, tx: string, kind: "m" | "b", value: string, who: string, time: number];

type Snapshot = {
  v: number;
  chainId: number;
  builtAt: string;
  days: number;
  startBlock: number;
  startTime: number;
  cursor: number;
  anchor: [number, number];
  supplyBlock: number;
  counts: { mints: number; burns: number };
  feedReference: { owner: string | null; codehash: string | null };
  tokens: TokenInfo[];
  hourly: Record<string, [number, number, string, number, string][]>;
  top: Record<string, TopEvent[]>;
  sameTx: [tx: string, token: string, block: number, mint: string, burn: string][];
};

export type Ledger = {
  snapshotBuiltAt: string;
  startBlock: number;
  startTime: number;
  cursor: number;
  anchor: [number, number];
  supplyBlock: number;
  supplyTime: number;
  tokens: TokenInfo[];
  byAddress: Map<string, TokenInfo>;
  bySymbol: Map<string, TokenInfo>;
  hourly: Map<string, Map<number, HourRow>>;
  top: Map<string, TopEvent[]>;
  sameTx: Snapshot["sameTx"];
  counts: { mints: number; burns: number };
  feedReference: Snapshot["feedReference"];
  /** Mints minus burns seen per token since supplyBlock (reset when supply is read again). */
  netSince: Map<string, bigint>;
  checks: { rounds: number; tokensAgreed: number; tokensDisagreed: { token: string; block: number; expected: string; read: string }[] };
  refreshedAt: number;
  lastError: string | null;
  refreshing: Promise<void> | null;
};

const G = globalThis as unknown as { __stockLedger?: Ledger; __stockLedgerTimer?: ReturnType<typeof setInterval> };
const hx = (n: number) => `0x${n.toString(16)}`;

function load(): Ledger {
  let snap: Snapshot;
  try {
    snap = JSON.parse(gunzipSync(readFileSync(join(process.cwd(), "data", "ledger.json.gz"))).toString("utf8"));
  } catch {
    snap = {
      v: 1, chainId: 4663, builtAt: "", days: 0, startBlock: 0, startTime: 0, cursor: 0, anchor: [0, 0], supplyBlock: 0,
      counts: { mints: 0, burns: 0 }, feedReference: { owner: null, codehash: null }, tokens: [], hourly: {}, top: {}, sameTx: [],
    };
  }
  const hourly = new Map<string, Map<number, HourRow>>();
  for (const [a, rows] of Object.entries(snap.hourly)) {
    hourly.set(a, new Map(rows.map(([h, mc, ms, bc, bs]) => [h, [h, mc, BigInt(ms), bc, BigInt(bs)] as HourRow])));
  }
  const tokens = snap.tokens.filter((t) => t.official);
  return {
    snapshotBuiltAt: snap.builtAt,
    startBlock: snap.startBlock,
    startTime: snap.startTime,
    cursor: snap.cursor,
    anchor: snap.anchor,
    supplyBlock: snap.supplyBlock,
    supplyTime: snap.anchor[1],
    tokens,
    byAddress: new Map(tokens.map((t) => [t.a, t])),
    bySymbol: new Map(tokens.map((t) => [t.symbol.toUpperCase(), t])),
    hourly,
    top: new Map(Object.entries(snap.top)),
    sameTx: snap.sameTx,
    counts: snap.counts,
    feedReference: snap.feedReference,
    netSince: new Map(),
    checks: { rounds: 0, tokensAgreed: 0, tokensDisagreed: [] },
    refreshedAt: 0,
    lastError: null,
    refreshing: null,
  };
}

export function ledger(): Ledger {
  if (!G.__stockLedger) {
    G.__stockLedger = load();
    startTimer();
  }
  return G.__stockLedger;
}

/** Rows of one token, sorted by hour. */
export function rowsOf(l: Ledger, a: string): HourRow[] {
  const m = l.hourly.get(a);
  return m ? [...m.values()].sort((x, y) => x[0] - y[0]) : [];
}

// ------------------------------------------------------------------ live extension

const REFRESH_MS = 90_000;
const MAX_WINDOWS = 3;
const mcAbi = parseAbi(["function aggregate3((address target,bool allowFailure,bytes callData)[] calls) payable returns ((bool success,bytes returnData)[])"]);
const readAbi = parseAbi([
  "function totalSupply() view returns (uint256)",
  "function uiMultiplier() view returns (uint256)",
  "function latestRoundData() view returns (uint80,int256,uint256,uint256,uint80)",
]);

function startTimer() {
  if (G.__stockLedgerTimer || process.env.NEXT_PHASE === "phase-production-build" || process.env.STOCKLEDGER_NO_LIVE === "1") return;
  G.__stockLedgerTimer = setInterval(() => void refresh().catch(() => {}), REFRESH_MS);
  G.__stockLedgerTimer.unref?.();
  setTimeout(() => void refresh().catch(() => {}), 2_000).unref?.();
}

type Log = { address: string; topics: string[]; data: string; blockNumber: string; transactionHash: string; removed?: boolean };

async function blockTime(n: number): Promise<number> {
  const b = await rpc<{ timestamp: string } | null>("eth_getBlockByNumber", [hx(n), false]);
  if (!b) throw new Error("block not found");
  return Number(BigInt(b.timestamp));
}

/** Extends the ledger by at most MAX_WINDOWS windows; single-flight. */
export function refresh(): Promise<void> {
  const l = ledger();
  if (l.refreshing) return l.refreshing;
  if (!l.tokens.length) return Promise.resolve();
  l.refreshing = (async () => {
    try {
      const head = Number(BigInt(await rpc<string>("eth_blockNumber", [])));
      const addresses = l.tokens.map((t) => t.a);
      for (let w = 0; w < MAX_WINDOWS && l.cursor <= head; w++) {
        const lo = l.cursor;
        const hi = Math.min(lo + MULTI_ADDRESS_SPAN - 1, head);
        const [aBlock, aTime] = l.anchor;
        const tHi = await blockTime(hi);
        const span = Math.max(1, hi - aBlock);
        const at = (b: number) => aTime + ((b - aBlock) / span) * (tHi - aTime);
        const [mints, burns] = await Promise.all([
          rpc<Log[]>("eth_getLogs", [{ address: addresses, topics: [TRANSFER_TOPIC, ZERO_TOPIC], fromBlock: hx(lo), toBlock: hx(hi) }]),
          rpc<Log[]>("eth_getLogs", [{ address: addresses, topics: [TRANSFER_TOPIC, null, ZERO_TOPIC], fromBlock: hx(lo), toBlock: hx(hi) }]),
        ]);
        if (!Array.isArray(mints) || !Array.isArray(burns)) throw new Error("log read failed");
        apply(l, mints, "m", at);
        apply(l, burns, "b", at);
        // A mint and a burn of the same token in one transaction: kept apart and counted (see /evidence).
        const perTx = new Map<string, { m: bigint; b: bigint; block: number }>();
        for (const [kind, logs] of [["m", mints], ["b", burns]] as const) {
          for (const log of logs) {
            const key = `${log.transactionHash}|${log.address.toLowerCase()}`;
            const s = perTx.get(key) ?? { m: 0n, b: 0n, block: Number(BigInt(log.blockNumber)) };
            s[kind] += BigInt(log.data);
            perTx.set(key, s);
          }
        }
        for (const [key, s] of perTx) if (s.m > 0n && s.b > 0n) l.sameTx.push([key.split("|")[0], key.split("|")[1], s.block, s.m.toString(), s.b.toString()]);
        l.cursor = hi + 1;
        l.anchor = [hi, tHi];
      }
      if (l.cursor > head) await readSupplies(l, head);
      l.refreshedAt = Date.now();
      l.lastError = null;
    } catch (e) {
      // A fixed category only: upstream error text can carry the RPC URL or key, and status() is public.
      l.lastError = "refresh failed";
      console.error(`[stockledger] ledger refresh failed (${e instanceof Error ? e.name : "error"})`);
    } finally {
      l.refreshing = null;
    }
  })();
  return l.refreshing;
}

function apply(l: Ledger, logs: Log[], kind: "m" | "b", at: (b: number) => number) {
  for (const log of logs) {
    if (log.removed) continue;
    const a = log.address.toLowerCase();
    if (!l.byAddress.has(a)) continue;
    const block = Number(BigInt(log.blockNumber));
    const value = BigInt(log.data);
    const time = at(block);
    const hour = Math.floor(time / 3600);
    let m = l.hourly.get(a);
    if (!m) l.hourly.set(a, (m = new Map()));
    const row = m.get(hour) ?? ([hour, 0, 0n, 0, 0n] as HourRow);
    if (kind === "m") {
      row[1]++;
      row[2] += value;
      l.counts.mints++;
    } else {
      row[3]++;
      row[4] += value;
      l.counts.burns++;
    }
    m.set(hour, row);
    l.netSince.set(a, (l.netSince.get(a) ?? 0n) + (kind === "m" ? value : -value));
    const who = `0x${(kind === "m" ? log.topics[2] : log.topics[1]).slice(26)}`;
    const top = l.top.get(a) ?? [];
    top.push([block, log.transactionHash, kind, value.toString(), who, Math.round(time)]);
    top.sort((x, y) => (BigInt(y[3]) > BigInt(x[3]) ? 1 : BigInt(y[3]) < BigInt(x[3]) ? -1 : 0));
    l.top.set(a, top.slice(0, 12));
  }
}

async function multicall(calls: { target: string; data: string }[], block: string) {
  const out: (`0x${string}` | null)[] = [];
  for (let i = 0; i < calls.length; i += 150) {
    const part = calls.slice(i, i + 150);
    const data = encodeFunctionData({ abi: mcAbi, functionName: "aggregate3", args: [part.map((c) => ({ target: c.target as `0x${string}`, allowFailure: true, callData: c.data as `0x${string}` }))] });
    const raw = await rpc<`0x${string}`>("eth_call", [{ to: MULTICALL3, data }, block]);
    const res = decodeFunctionResult({ abi: mcAbi, functionName: "aggregate3", data: raw }) as readonly { success: boolean; returnData: `0x${string}` }[];
    for (const r of res) out.push(r.success && r.returnData.length > 2 ? r.returnData : null);
  }
  return out;
}

/** Reads supply, multiplier and feed answers at `head` and checks supply against the events seen since the last read. */
async function readSupplies(l: Ledger, head: number) {
  const supplyData = encodeFunctionData({ abi: readAbi, functionName: "totalSupply" });
  const multData = encodeFunctionData({ abi: readAbi, functionName: "uiMultiplier" });
  const feedData = encodeFunctionData({ abi: readAbi, functionName: "latestRoundData" });
  const calls = l.tokens.flatMap((t) => [{ target: t.a, data: supplyData }, { target: t.a, data: multData }]);
  const feeds = l.tokens.filter((t) => t.feed);
  for (const t of feeds) calls.push({ target: t.feed!.feed, data: feedData });
  const res = await multicall(calls, hx(head));
  let agreed = 0;
  l.tokens.forEach((t, i) => {
    const s = res[i * 2];
    const m = res[i * 2 + 1];
    if (s) {
      const read = BigInt(s);
      const expected = BigInt(t.supply) + (l.netSince.get(t.a) ?? 0n);
      if (read === expected) agreed++;
      else l.checks.tokensDisagreed = [{ token: t.symbol, block: head, expected: expected.toString(), read: read.toString() }, ...l.checks.tokensDisagreed].slice(0, 50);
      t.supply = read.toString();
    }
    if (m) t.multiplier = BigInt(m).toString();
  });
  feeds.forEach((t, k) => {
    const r = res[l.tokens.length * 2 + k];
    if (!r) return;
    const d = decodeFunctionResult({ abi: readAbi, functionName: "latestRoundData", data: r }) as readonly [bigint, bigint, bigint, bigint, bigint];
    t.feed = { ...t.feed!, answer: d[1].toString(), updatedAt: Number(d[3]) };
  });
  l.checks.rounds++;
  l.checks.tokensAgreed = agreed;
  l.netSince.clear();
  l.supplyBlock = head;
  l.supplyTime = l.anchor[1];
}
