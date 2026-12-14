"use client";

import { useEffect, useState } from "react";
import { rpc } from "@/lib/rpc";
import { rebuildBetween, rebuildGenesis, type GenesisResult, type ReadingRef, type ReadingsResult } from "@/lib/rebuild";
import { exact, int, short, utc } from "@/lib/fmt";
import { explorerTx } from "@/config/brand";
import { Coin } from "@/components/ui/Coin";

export type RebuildToken = { a: string; symbol: string; company: string; created: number; hasLogo: boolean };
type Pair = { from: ReadingRef; to: ReadingRef } | null;

/*
 * "Rebuild the last 24 hours" (MAPPING: the hero card). Without a wallet, the browser reads one stock token's mints and burns
 * from the chain and checks them against its supply: between the two latest readings on StockLedgerBook a day apart when they
 * exist, otherwise from the token's creation to the latest block. The result says plainly whether the numbers agree.
 */
export function RebuildRunner({ tokens, initial, compact = false, bookLive }: { tokens: RebuildToken[]; initial?: string; compact?: boolean; bookLive: boolean }) {
  const [sym, setSym] = useState(initial ?? tokens[0]?.symbol ?? "");
  const [state, setState] = useState<"idle" | "run" | "done" | "fail">("idle");
  const [step, setStep] = useState<{ done: number; total: number; label: string } | null>(null);
  const [g, setG] = useState<GenesisResult | null>(null);
  const [r, setR] = useState<ReadingsResult | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pairOf, setPairOf] = useState<{ a: string; pair: Pair }>({ a: "", pair: null });
  const token = tokens.find((t) => t.symbol === sym) ?? tokens[0];
  const pair = token && pairOf.a === token.a ? pairOf.pair : null;

  useEffect(() => {
    if (!bookLive || !token) return;
    let off = false;
    fetch(`/api/readings?token=${token.a}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((j: { pair?: Pair } | null) => !off && setPairOf({ a: token.a, pair: j?.pair ?? null }))
      .catch(() => {});
    return () => {
      off = true;
    };
  }, [bookLive, token]);

  if (!token) return <p className="text-[13px] text-ink3">No official stock token has been read yet.</p>;

  const run = async () => {
    setState("run");
    setErr(null);
    setG(null);
    setR(null);
    try {
      if (pair) setR(await rebuildBetween(rpc, token.a, pair.from, pair.to, setStep));
      else setG(await rebuildGenesis(rpc, token.a, token.created, setStep));
      setState("done");
    } catch (e) {
      setErr(e instanceof Error ? e.message.slice(0, 160) : "The chain read failed.");
      setState("fail");
    } finally {
      setStep(null);
    }
  };

  return (
    <div className="grid gap-3" data-testid="rebuild">
      <div className="flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor={`rb-${compact ? "c" : "f"}`}>
          Stock token
        </label>
        <span className="inline-flex items-center">
          <Coin symbol={token.symbol} hasLogo={token.hasLogo} size={24} />
        </span>
        <select
          id={`rb-${compact ? "c" : "f"}`}
          value={sym}
          onChange={(e) => (setSym(e.target.value), setState("idle"), setG(null), setR(null))}
          disabled={state === "run"}
          className="h-8 min-w-0 max-w-[220px] flex-1 rounded-md border border-line bg-white px-2 text-[13px]"
          data-testid="rebuild-token"
        >
          {tokens.map((t) => (
            <option key={t.a} value={t.symbol}>
              {t.symbol} · {t.company}
            </option>
          ))}
        </select>
        <button type="button" className="sl-blue" onClick={run} disabled={state === "run"} data-testid="rebuild-run">
          {state === "run" ? "Reading the chain…" : state === "done" || state === "fail" ? "Run again" : "Rebuild"}
        </button>
      </div>
      <p className="text-[12px] leading-[18px] text-ink3">
        {pair
          ? `Between two readings on StockLedgerBook (blocks ${int(pair.from.block)} and ${int(pair.to.block)}): every mint and burn logged in between must explain the change in recorded supply.`
          : "Every mint and burn since the factory created this token, added up in your browser, must equal its totalSupply() at the same block. Then the last 24 hours are shown on their own."}{" "}
        No wallet; reads go through this site&apos;s read-only relay.
      </p>
      {step ? (
        <div aria-live="polite" className="grid gap-1">
          <div className="h-1.5 overflow-hidden rounded bg-subtle">
            <div className="h-full bg-accent transition-[width] duration-150" style={{ width: `${Math.round((step.done / Math.max(1, step.total)) * 100)}%` }} />
          </div>
          <p className="text-[12px] text-ink3">
            {step.label} ({step.done}/{step.total})
          </p>
        </div>
      ) : null}
      {state === "fail" && err ? (
        <p className="sl-alert" role="status">
          The read stopped: {err}. Nothing was concluded; try again in a minute.
        </p>
      ) : null}
      {g ? <GenesisView g={g} sym={token.symbol} compact={compact} /> : null}
      {r ? <ReadingsView r={r} sym={token.symbol} /> : null}
    </div>
  );
}

function Verdict({ agrees, gap, sym }: { agrees: boolean; gap: bigint; sym: string }) {
  return agrees ? (
    <p className="sl-ok-box" role="status" data-testid="rebuild-verdict" data-agrees="true">
      <b>The numbers agree.</b> The logged mints and burns explain the supply exactly, to the last unit. That is a check of the
      ledger, not a safety guarantee.
    </p>
  ) : (
    <p className="sl-alert" role="status" data-testid="rebuild-verdict" data-agrees="false">
      <b>The numbers do not agree.</b> Supply differs from the logged mints and burns by {exact(gap)} {sym}. This day is flagged
      (a split, a rebase or a change the token did without a Transfer log can cause it).
    </p>
  );
}

function Row({ k, v, strong }: { k: string; v: React.ReactNode; strong?: boolean }) {
  return (
    <div className={`flex items-baseline justify-between gap-4 py-1.5 ${strong ? "font-medium" : ""}`}>
      <dt className="text-ink3">{k}</dt>
      <dd className="sl-num min-w-0 [overflow-wrap:anywhere]">{v}</dd>
    </div>
  );
}

function GenesisView({ g, sym, compact }: { g: GenesisResult; sym: string; compact: boolean }) {
  const d = g.day.tally;
  return (
    <div className="grid gap-3" data-testid="rebuild-result">
      <Verdict agrees={g.agrees} gap={g.gap} sym={sym} />
      <dl className="divide-y divide-line text-[13px]">
        <Row k={`totalSupply() at block ${int(g.atBlock)}`} v={exact(g.supplyAtBlock)} strong />
        <Row k={`${int(g.all.mintCount)} mints since block ${int(g.createdBlock)}`} v={`+${exact(g.all.mint)}`} />
        <Row k={`${int(g.all.burnCount)} burns`} v={`−${exact(g.all.burn)}`} />
        <Row k="Difference" v={exact(g.gap)} strong />
      </dl>
      <div className="rounded-md bg-subtle px-3 py-2 text-[13px]">
        <p className="font-medium">Last 24 hours of chain time</p>
        <p className="text-[12px] text-ink3">
          {utc(g.day.fromTime)} to {utc(g.atTime)}, blocks {int(g.day.fromBlock)}–{int(g.atBlock)}
        </p>
        <dl className="mt-1">
          <Row k={`${int(d.mintCount)} mints`} v={`+${exact(d.mint)}`} />
          <Row k={`${int(d.burnCount)} burns`} v={`−${exact(d.burn)}`} />
          <Row k="Net supply change" v={`${g.day.net >= 0n ? "+" : ""}${exact(g.day.net)} ${sym}`} strong />
        </dl>
        <p className="mt-1 text-[12px] text-ink3">
          {g.day.roundTrips
            ? `${g.day.roundTrips} same-transaction round trip${g.day.roundTrips === 1 ? "" : "s"} (a mint and a burn in one transaction) left out of the mint and burn counts; the net change includes them.`
            : "No same-transaction round trips in this day."}
        </p>
      </div>
      {compact ? null : <p className="text-[12px] text-ink3">{int(g.calls)} reads from your browser. Mints and burns are movements between the chain and the issuer, not exchange trades.</p>}
    </div>
  );
}

function ReadingsView({ r, sym }: { r: ReadingsResult; sym: string }) {
  return (
    <div className="grid gap-3" data-testid="rebuild-result">
      <Verdict agrees={r.agrees} gap={r.gap} sym={sym} />
      <dl className="divide-y divide-line text-[13px]">
        <Row k={`Reading at block ${int(r.from.block)}`} v={<a className="sl-link" href={explorerTx(r.from.tx)} target="_blank" rel="noreferrer">{exact(r.from.supply)} · {short(r.from.tx)}</a>} />
        <Row k={`Reading at block ${int(r.to.block)}`} v={<a className="sl-link" href={explorerTx(r.to.tx)} target="_blank" rel="noreferrer">{exact(r.to.supply)} · {short(r.to.tx)}</a>} />
        <Row k="Recorded supply change" v={exact(r.supplyChange)} strong />
        <Row k={`${int(r.events.mintCount)} mints in between`} v={`+${exact(r.events.mint)}`} />
        <Row k={`${int(r.events.burnCount)} burns in between`} v={`−${exact(r.events.burn)}`} />
        <Row k="Difference" v={exact(r.gap)} strong />
      </dl>
      <p className="text-[12px] text-ink3">
        {r.roundTrips ? `${r.roundTrips} same-transaction round trips left out of the counts shown on the board; included here.` : "No same-transaction round trips in this span."} {int(r.calls)} reads from your browser.
      </p>
    </div>
  );
}
