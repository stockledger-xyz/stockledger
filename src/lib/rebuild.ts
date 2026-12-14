/*
 * The one-click rebuild, run in the visitor's browser. Nothing here trusts the server's figures: every number is read from the
 * chain through the read-only relay (or the chain's public RPC when the relay is unreachable).
 *
 * Two forms:
 *   - "genesis": every mint (Transfer from address 0) and every burn (Transfer to address 0) of one stock token from the block
 *     its factory created it up to block H, added up, must equal totalSupply() read at block H. Works without the book.
 *   - "readings": two Supply readings written on StockLedgerBook for the same token. The mints minus the burns logged after the
 *     first reading and before the second (ordered by block and log index) must equal the second reading's supply minus the
 *     first's.
 * Same-transaction round trips (a mint and a burn of the same token in one transaction) are counted inside the reconciliation
 * (supply moves with them) and left out of the day's mint and burn figures, with their number shown.
 */
import { SINGLE_ADDRESS_SPAN, TRANSFER_TOPIC, ZERO_TOPIC, SECONDS_PER_BLOCK } from "@/config/chainfacts";

export type RawLog = { blockNumber: string; logIndex: string; transactionHash: string; data: string; topics: string[]; removed?: boolean };
export type Move = { kind: "mint" | "burn"; value: bigint; block: number; logIndex: number; tx: string };

export type Rpc = <T>(method: string, params: unknown[]) => Promise<T>;
export type Progress = (p: { done: number; total: number; label: string }) => void;

const hx = (n: number) => `0x${n.toString(16)}`;
export const DAY_BLOCKS = Math.round(86_400 / SECONDS_PER_BLOCK);

export function toMoves(logs: RawLog[], kind: "mint" | "burn"): Move[] {
  const out: Move[] = [];
  for (const l of logs) {
    if (l.removed) continue;
    out.push({ kind, value: BigInt(l.data === "0x" ? 0 : l.data), block: Number(BigInt(l.blockNumber)), logIndex: Number(BigInt(l.logIndex)), tx: l.transactionHash.toLowerCase() });
  }
  return out;
}

/** Keeps moves strictly after (fromBlock, fromLog) and strictly before (toBlock, toLog), in chain order. */
export function between(moves: Move[], from: [number, number], to: [number, number]): Move[] {
  const after = (m: Move) => m.block > from[0] || (m.block === from[0] && m.logIndex > from[1]);
  const before = (m: Move) => m.block < to[0] || (m.block === to[0] && m.logIndex < to[1]);
  return moves.filter((m) => after(m) && before(m)).sort((a, b) => a.block - b.block || a.logIndex - b.logIndex);
}

/** Transactions holding both a mint and a burn of this token. */
export function roundTrips(moves: Move[]): Set<string> {
  const kinds = new Map<string, number>();
  for (const m of moves) kinds.set(m.tx, (kinds.get(m.tx) ?? 0) | (m.kind === "mint" ? 1 : 2));
  return new Set([...kinds].filter(([, k]) => k === 3).map(([tx]) => tx));
}

export type Tally = { mint: bigint; burn: bigint; mintCount: number; burnCount: number };
export function tally(moves: Move[], skip: Set<string> = new Set()): Tally {
  const t: Tally = { mint: 0n, burn: 0n, mintCount: 0, burnCount: 0 };
  for (const m of moves) {
    if (skip.has(m.tx)) continue;
    if (m.kind === "mint") {
      t.mint += m.value;
      t.mintCount++;
    } else {
      t.burn += m.value;
      t.burnCount++;
    }
  }
  return t;
}

/** Block windows of at most `span` blocks covering [from, to]. */
export function windows(from: number, to: number, span = SINGLE_ADDRESS_SPAN): [number, number][] {
  const out: [number, number][] = [];
  for (let lo = from; lo <= to; lo += span) out.push([lo, Math.min(to, lo + span - 1)]);
  return out;
}

// The relay answers every refused query with the same fixed words, so a refused window is split in half and retried (the
// public RPC's own "too many results" words are matched too). Reads are sequential, so a dead RPC fails after a few calls.
const TOO_MANY = /refused the request|more than|too many|limit|exceed|range|10000|response size/i;

/** Mint and burn logs of one token over [from, to]; a window the RPC refuses as too large is split in half and retried. */
export async function readMoves(rpc: Rpc, token: string, from: number, to: number, progress?: Progress): Promise<Move[]> {
  const todo = windows(from, to).flatMap(([a, b]) => [["mint", a, b] as const, ["burn", a, b] as const]);
  const total = todo.length;
  let done = 0;
  const out: Move[] = [];
  const read = async (kind: "mint" | "burn", a: number, b: number, depth = 0): Promise<void> => {
    const topics = kind === "mint" ? [TRANSFER_TOPIC, ZERO_TOPIC] : [TRANSFER_TOPIC, null, ZERO_TOPIC];
    try {
      const logs = await rpc<RawLog[]>("eth_getLogs", [{ address: token, topics, fromBlock: hx(a), toBlock: hx(b) }]);
      if (!Array.isArray(logs)) throw new Error("log read failed");
      out.push(...toMoves(logs, kind));
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (depth < 8 && b > a && TOO_MANY.test(msg)) {
        const mid = Math.floor((a + b) / 2);
        await read(kind, a, mid, depth + 1);
        await read(kind, mid + 1, b, depth + 1);
        return;
      }
      throw e;
    }
  };
  for (const [kind, a, b] of todo) {
    progress?.({ done, total, label: `${kind === "mint" ? "Mints" : "Burns"} in blocks ${a.toLocaleString("en-US")}–${b.toLocaleString("en-US")}` });
    await read(kind, a, b);
    done++;
  }
  progress?.({ done, total, label: "Adding up" });
  return out;
}

const TOTAL_SUPPLY = "0x18160ddd";

export type GenesisResult = {
  token: string;
  createdBlock: number;
  atBlock: number;
  atTime: number;
  supplyAtBlock: bigint;
  all: Tally;
  gap: bigint;
  agrees: boolean;
  day: { fromBlock: number; fromTime: number; tally: Tally; roundTrips: number; net: bigint };
  calls: number;
};

/** Genesis form: every mint minus every burn since creation, against totalSupply() at the same block. */
export async function rebuildGenesis(rpc: Rpc, token: string, createdBlock: number, progress?: Progress): Promise<GenesisResult> {
  let calls = 0;
  const counted: Rpc = (m, p) => (calls++, rpc(m, p));
  const head = Number(BigInt(await counted<string>("eth_blockNumber", [])));
  const H = head - 2;
  const [supplyHex, blockH] = await Promise.all([
    counted<string>("eth_call", [{ to: token, data: TOTAL_SUPPLY }, hx(H)]),
    counted<{ timestamp: string }>("eth_getBlockByNumber", [hx(H), false]),
  ]);
  const moves = await readMoves(counted, token, createdBlock, H, progress);
  const all = tally(moves);
  const supplyAtBlock = BigInt(supplyHex);
  const gap = supplyAtBlock - (all.mint - all.burn);
  // the last day: blocks in the final ~24 h before H (block time measured on this chain, 0.115 s), with the real span read back
  const fromBlock = Math.max(createdBlock, H - DAY_BLOCKS + 1);
  const fromBlk = await counted<{ timestamp: string }>("eth_getBlockByNumber", [hx(fromBlock), false]);
  const dayMoves = moves.filter((m) => m.block >= fromBlock);
  const trips = roundTrips(dayMoves);
  const dayTally = tally(dayMoves, trips);
  const dayAll = tally(dayMoves);
  return {
    token,
    createdBlock,
    atBlock: H,
    atTime: Number(BigInt(blockH.timestamp)),
    supplyAtBlock,
    all,
    gap,
    agrees: gap === 0n,
    day: { fromBlock, fromTime: Number(BigInt(fromBlk.timestamp)), tally: dayTally, roundTrips: trips.size, net: dayAll.mint - dayAll.burn },
    calls,
  };
}

export type ReadingRef = { supply: string; block: number; logIndex: number; tx: string };
export type ReadingsResult = {
  from: ReadingRef;
  to: ReadingRef;
  supplyChange: bigint;
  events: Tally;
  shown: Tally;
  roundTrips: number;
  gap: bigint;
  agrees: boolean;
  calls: number;
};

/** Readings form: the events between two on-chain readings against the change in the recorded supply. */
export async function rebuildBetween(rpc: Rpc, token: string, from: ReadingRef, to: ReadingRef, progress?: Progress): Promise<ReadingsResult> {
  let calls = 0;
  const counted: Rpc = (m, p) => (calls++, rpc(m, p));
  const moves = between(await readMoves(counted, token, from.block, to.block, progress), [from.block, from.logIndex], [to.block, to.logIndex]);
  const events = tally(moves);
  const trips = roundTrips(moves);
  const supplyChange = BigInt(to.supply) - BigInt(from.supply);
  const gap = supplyChange - (events.mint - events.burn);
  return { from, to, supplyChange, events, shown: tally(moves, trips), roundTrips: trips.size, gap, agrees: gap === 0n, calls };
}
