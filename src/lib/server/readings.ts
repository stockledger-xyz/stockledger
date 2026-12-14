import "server-only";
import { decodeEventLog } from "viem";
import { CONTRACTS, bookLive } from "@/config/contracts";
import { SINGLE_ADDRESS_SPAN } from "@/config/chainfacts";
import { BOOK_ABI } from "@/lib/abi";
import { rpc } from "@/lib/feeds/rpc";

/*
 * Readings written on StockLedgerBook (Supply events) and feed bindings (FeedBound), read from the chain with address-filtered
 * getLogs from the deploy block. Cached in this process for 60 s, single-flight. Empty while the book is not deployed.
 */

export type Reading = {
  token: string;
  supply: string;
  feedAnswer: string;
  feedUpdatedAt: number;
  block: number;
  multiplier: string;
  previousSupply: string;
  previousBlock: number;
  recorder: string;
  tx: string;
  logIndex: number;
  txIndex: number;
};
export type Binding = { token: string; feed: string; previous: string; by: string; block: number; tx: string };

type Log = { address: string; topics: `0x${string}`[]; data: `0x${string}`; blockNumber: string; transactionHash: string; logIndex: string; transactionIndex: string; removed?: boolean };
const G = globalThis as unknown as { __slReadings?: { at: number; head: number; readings: Reading[]; bindings: Binding[]; error: string | null }; __slReadingsP?: Promise<void> | null };
const hx = (n: number) => `0x${n.toString(16)}`;

async function load() {
  const head = Number(BigInt(await rpc<string>("eth_blockNumber", [])));
  const readings: Reading[] = [];
  const bindings: Binding[] = [];
  for (let lo = CONTRACTS.deployBlock; lo <= head; lo += SINGLE_ADDRESS_SPAN) {
    const hi = Math.min(lo + SINGLE_ADDRESS_SPAN - 1, head);
    const logs = await rpc<Log[]>("eth_getLogs", [{ address: CONTRACTS.book, fromBlock: hx(lo), toBlock: hx(hi) }]);
    if (!Array.isArray(logs)) throw new Error("log read failed");
    for (const log of logs) {
      if (log.removed) continue;
      try {
        const d = decodeEventLog({ abi: BOOK_ABI, data: log.data, topics: log.topics as [`0x${string}`, ...`0x${string}`[]] }) as unknown as { eventName: string; args: Record<string, unknown> };
        if (d.eventName === "Supply") {
          const a = d.args;
          readings.push({
            token: String(a.token).toLowerCase(),
            supply: String(a.totalSupply),
            feedAnswer: String(a.feedAnswer),
            feedUpdatedAt: Number(a.feedUpdatedAt),
            block: Number(a.blockNumber),
            multiplier: String(a.uiMultiplier),
            previousSupply: String(a.previousSupply),
            previousBlock: Number(a.previousBlock),
            recorder: String(a.recorder).toLowerCase(),
            tx: log.transactionHash,
            logIndex: Number(BigInt(log.logIndex)),
            txIndex: Number(BigInt(log.transactionIndex)),
          });
        } else if (d.eventName === "FeedBound") {
          const a = d.args;
          bindings.push({ token: String(a.token).toLowerCase(), feed: String(a.feed).toLowerCase(), previous: String(a.previousFeed).toLowerCase(), by: String(a.by).toLowerCase(), block: Number(BigInt(log.blockNumber)), tx: log.transactionHash });
        }
      } catch {
        // not one of the book's events
      }
    }
  }
  G.__slReadings = { at: Date.now(), head, readings, bindings, error: null };
}

export async function readings(): Promise<{ head: number; readings: Reading[]; bindings: Binding[]; error: string | null; live: boolean }> {
  if (!bookLive()) return { head: 0, readings: [], bindings: [], error: null, live: false };
  const cached = G.__slReadings;
  if (!cached || Date.now() - cached.at > 60_000) {
    G.__slReadingsP ??= load()
      .catch(() => {
        // A fixed category only: upstream error text can carry the RPC URL or key.
        G.__slReadings = { at: Date.now(), head: cached?.head ?? 0, readings: cached?.readings ?? [], bindings: cached?.bindings ?? [], error: "read failed" };
      })
      .finally(() => {
        G.__slReadingsP = null;
      });
    if (!cached) await G.__slReadingsP;
  }
  const r = G.__slReadings!;
  return { ...r, live: true };
}

export async function readingsOf(token: string) {
  const r = await readings();
  return { ...r, readings: r.readings.filter((x) => x.token === token.toLowerCase()) };
}
