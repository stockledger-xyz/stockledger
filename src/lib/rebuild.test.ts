import { test } from "node:test";
import assert from "node:assert/strict";
import { between, rebuildBetween, rebuildGenesis, roundTrips, tally, toMoves, windows, type RawLog, type Rpc } from "./rebuild";
import { TRANSFER_TOPIC, ZERO_TOPIC } from "@/config/chainfacts";

const E18 = 10n ** 18n;
const log = (block: number, logIndex: number, value: bigint, tx = `0x${block.toString(16)}${logIndex}`): RawLog => ({
  blockNumber: `0x${block.toString(16)}`,
  logIndex: `0x${logIndex.toString(16)}`,
  transactionHash: tx,
  data: `0x${value.toString(16).padStart(64, "0")}`,
  topics: [],
});

/** A tiny chain: mints and burns of one token by block, totalSupply at any block = what they add up to. */
function fakeChain(events: { kind: "mint" | "burn"; block: number; logIndex: number; value: bigint; tx?: string }[], head: number, opts: { refuseAbove?: number; supplyOffset?: bigint } = {}): Rpc {
  return async <T,>(method: string, params: unknown[]): Promise<T> => {
    if (method === "eth_blockNumber") return `0x${head.toString(16)}` as T;
    if (method === "eth_getBlockByNumber") return { timestamp: `0x${(1_700_000_000 + Number(BigInt(params[0] as string))).toString(16)}` } as T;
    if (method === "eth_call") {
      const at = Number(BigInt(params[1] as string));
      let s = opts.supplyOffset ?? 0n;
      for (const e of events) if (e.block <= at) s += e.kind === "mint" ? e.value : -e.value;
      return `0x${s.toString(16)}` as T;
    }
    if (method === "eth_getLogs") {
      const f = params[0] as { topics: (string | null)[]; fromBlock: string; toBlock: string };
      const a = Number(BigInt(f.fromBlock));
      const b = Number(BigInt(f.toBlock));
      if (opts.refuseAbove && b - a + 1 > opts.refuseAbove) throw new Error("query returned more than 10000 results");
      assert.equal(f.topics[0], TRANSFER_TOPIC);
      const kind = f.topics.length === 2 ? "mint" : "burn";
      if (kind === "mint") assert.equal(f.topics[1], ZERO_TOPIC);
      else assert.equal(f.topics[2], ZERO_TOPIC);
      return events.filter((e) => e.kind === kind && e.block >= a && e.block <= b).map((e) => log(e.block, e.logIndex, e.value, e.tx)) as T;
    }
    throw new Error(`unexpected ${method}`);
  };
}

test("windows cover the range in spans of at most 10,000,000 blocks", () => {
  assert.deepEqual(windows(5, 25, 10), [[5, 14], [15, 24], [25, 25]]);
  assert.deepEqual(windows(0, 9_999_999), [[0, 9_999_999]]);
});

test("between keeps moves after the first reading and before the second, by block and log index", () => {
  const moves = toMoves([log(10, 1, 1n), log(10, 5, 2n), log(20, 3, 4n), log(20, 9, 8n)], "mint");
  const kept = between(moves, [10, 2], [20, 4]);
  assert.deepEqual(kept.map((m) => m.value), [2n, 4n]);
});

test("a mint and a burn in one transaction is a round trip: counted in the supply, left out of the day's figures", () => {
  const moves = [...toMoves([log(1, 0, 5n, "0xaa"), log(2, 0, 7n, "0xbb")], "mint"), ...toMoves([log(1, 1, 5n, "0xaa")], "burn")];
  const trips = roundTrips(moves);
  assert.deepEqual([...trips], ["0xaa"]);
  assert.deepEqual(tally(moves, trips), { mint: 7n, burn: 0n, mintCount: 1, burnCount: 0 });
  const all = tally(moves);
  assert.equal(all.mint - all.burn, 7n);
});

test("genesis: the sum of mints minus burns equals totalSupply at the same block", async () => {
  const ev = [
    { kind: "mint" as const, block: 100, logIndex: 0, value: 10n * E18 },
    { kind: "mint" as const, block: 12_000_000, logIndex: 2, value: 3n * E18 },
    { kind: "burn" as const, block: 15_000_000, logIndex: 1, value: 4n * E18 },
    { kind: "burn" as const, block: 25_000_000, logIndex: 0, value: 1n * E18 },
  ];
  const r = await rebuildGenesis(fakeChain(ev, 25_000_010), "0x1", 50);
  assert.equal(r.atBlock, 25_000_008);
  assert.equal(r.supplyAtBlock, 8n * E18);
  assert.equal(r.all.mintCount, 2);
  assert.equal(r.all.burnCount, 2);
  assert.equal(r.gap, 0n);
  assert.ok(r.agrees);
  assert.equal(r.day.tally.burnCount, 1, "only the last day's burn");
});

test("genesis reports a gap when supply moved without a logged mint or burn", async () => {
  const ev = [{ kind: "mint" as const, block: 100, logIndex: 0, value: 10n * E18 }];
  const r = await rebuildGenesis(fakeChain(ev, 1_000, { supplyOffset: 1n }), "0x1", 50);
  assert.equal(r.gap, 1n);
  assert.equal(r.agrees, false);
});

test("a window the RPC refuses as too large is split until it answers", async () => {
  const ev = [
    { kind: "mint" as const, block: 10, logIndex: 0, value: 5n },
    { kind: "mint" as const, block: 9_000_000, logIndex: 0, value: 6n },
    { kind: "burn" as const, block: 4_000_000, logIndex: 0, value: 2n },
  ];
  const r = await rebuildGenesis(fakeChain(ev, 9_500_000, { refuseAbove: 1_500_000 }), "0x1", 0);
  assert.equal(r.supplyAtBlock, 9n);
  assert.ok(r.agrees);
});

test("readings form: events strictly between two readings explain the supply change", async () => {
  const ev = [
    { kind: "mint" as const, block: 100, logIndex: 1, value: 4n },
    { kind: "mint" as const, block: 100, logIndex: 7, value: 3n },
    { kind: "burn" as const, block: 150, logIndex: 0, value: 1n },
    { kind: "mint" as const, block: 200, logIndex: 2, value: 9n },
    { kind: "mint" as const, block: 200, logIndex: 8, value: 50n },
  ];
  const rpc = fakeChain(ev, 300);
  // reading 1 at block 100 log 5 saw supply 4; reading 2 at block 200 log 5 saw 4 + 3 - 1 + 9 = 15
  const r = await rebuildBetween(rpc, "0x1", { supply: "4", block: 100, logIndex: 5, tx: "0x1" }, { supply: "15", block: 200, logIndex: 5, tx: "0x2" });
  assert.equal(r.supplyChange, 11n);
  assert.equal(r.events.mintCount, 2);
  assert.equal(r.events.burnCount, 1);
  assert.ok(r.agrees);
  const bad = await rebuildBetween(rpc, "0x1", { supply: "4", block: 100, logIndex: 5, tx: "0x1" }, { supply: "16", block: 200, logIndex: 5, tx: "0x2" });
  assert.equal(bad.gap, 1n);
});
