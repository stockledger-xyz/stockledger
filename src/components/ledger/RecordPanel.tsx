"use client";

import { useCallback, useEffect, useState } from "react";
import { encodeFunctionData } from "viem";
import { CONTRACTS, bookLive, PARAMS } from "@/config/contracts";
import { explorerTx } from "@/config/brand";
import { BOOK_ABI } from "@/lib/abi";
import { explain, readMany, rpcCall, waitForReceipt } from "@/lib/client";
import { useWallet } from "@/components/wallet/WalletProvider";
import { useWalletModal } from "@/components/wallet/WalletButton";
import { exact, int, short } from "@/lib/fmt";

type Preview = { reason: number; supply: bigint; next: bigint; head: number; feed: string };
const ZERO = "0x0000000000000000000000000000000000000000";

/*
 * Write to StockLedgerBook from the visitor's own wallet: a supply reading (record) and, when the token has no feed bound yet,
 * the Chainlink feed this site found for it (bindFeed). The contract decides everything; the page reads preview() first and
 * explains a refusal in plain words before the wallet opens. While the book is not deployed the buttons are disabled.
 */
export function RecordPanel({ token, symbol, feedCandidate }: { token: string; symbol: string; feedCandidate: string | null }) {
  const w = useWallet();
  const modal = useWalletModal();
  const [p, setP] = useState<Preview | null>(null);
  const [msg, setMsg] = useState<{ text: string; tx?: string; ok?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const live = bookLive();

  const load = useCallback(async () => {
    if (!live) return;
    try {
      const [pv, feed] = await readMany([
        { to: CONTRACTS.book, abi: BOOK_ABI, fn: "preview", args: [token] },
        { to: CONTRACTS.book, abi: BOOK_ABI, fn: "feedOf", args: [token] },
      ]);
      const head = Number(BigInt(await rpcCall<string>("eth_blockNumber", [])));
      const v = pv as readonly [number, bigint, bigint, bigint, bigint, bigint] | null;
      if (v) setP({ reason: Number(v[0]), supply: v[1], next: v[5], head, feed: String(feed ?? ZERO).toLowerCase() });
    } catch {
      // shown as "not read yet"
    }
  }, [live, token]);
  useEffect(() => {
    // load() only sets state after its chain reads resolve
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const send = async (data: `0x${string}`, what: string) => {
    if (!w.address) return modal.open();
    setBusy(true);
    setMsg({ text: `Preparing ${what}…` });
    try {
      const hash = await w.sendTransaction({ to: CONTRACTS.book, data });
      setMsg({ text: "Sent. Waiting for the block…", tx: hash });
      const r = await waitForReceipt(hash);
      setMsg({ text: r.ok ? `Written in block ${int(r.blockNumber)}.` : "The transaction failed on chain.", tx: hash, ok: r.ok });
      load();
    } catch (e) {
      setMsg({ text: explain(e), ok: false });
    } finally {
      setBusy(false);
    }
  };

  if (!live) {
    return (
      <div className="grid gap-3" data-testid="record-panel">
        <p className="text-[13px] text-ink3">
          StockLedgerBook is written and tested but not deployed yet. Once it is, anyone can write a reading of {symbol}&apos;s supply here
          from their own wallet (the contract reads totalSupply() itself, at most once per {int(PARAMS.minGap)} blocks) and bind its
          Chainlink feed.
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="sl-primary" disabled data-testid="record-btn">
            Write a supply reading
          </button>
          <button type="button" className="sl-outline" disabled>
            Bind the Chainlink feed
          </button>
        </div>
        <p className="sl-note">Disabled: waiting for the owner to deploy the contract.</p>
      </div>
    );
  }

  const canRecord = p ? p.reason === 0 && BigInt(p.head) + 1n >= p.next : true;
  const needsFeed = p && p.feed === ZERO && feedCandidate;
  return (
    <div className="grid gap-3" data-testid="record-panel">
      {p ? (
        <dl className="grid gap-1 text-[13px]">
          <div className="flex justify-between gap-3">
            <dt className="text-ink3">totalSupply() now</dt>
            <dd className="sl-num">{exact(p.supply)}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-ink3">Next reading opens</dt>
            <dd className="sl-num">{p.next <= BigInt(p.head) + 1n ? "now" : `block ${int(Number(p.next))} (${int(Number(p.next) - p.head)} blocks to go)`}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-ink3">Bound feed</dt>
            <dd className="sl-mono">{p.feed === ZERO ? "none yet" : short(p.feed)}</dd>
          </div>
        </dl>
      ) : (
        <p className="text-[13px] text-ink3">Reading the contract…</p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="sl-primary" disabled={busy || !canRecord} onClick={() => send(encodeFunctionData({ abi: BOOK_ABI, functionName: "record", args: [token as `0x${string}`] }), "the reading")} data-testid="record-btn">
          {w.address ? "Write a supply reading" : "Connect to write a reading"}
        </button>
        {needsFeed ? (
          <button type="button" className="sl-outline" disabled={busy} onClick={() => send(encodeFunctionData({ abi: BOOK_ABI, functionName: "bindFeed", args: [token as `0x${string}`, feedCandidate as `0x${string}`] }), "the feed binding")} data-testid="bind-btn">
            Bind feed {short(feedCandidate)}
          </button>
        ) : null}
      </div>
      <p className="sl-note">You pay the gas from your own wallet. The contract reads the supply itself; nobody can type a number in. A reading is a record, not a safety guarantee.</p>
      {msg ? (
        <p className={msg.ok === false ? "sl-alert" : msg.ok ? "sl-ok-box" : "text-[13px] text-ink3"} role="status" data-testid="record-status">
          {msg.text}{" "}
          {msg.tx ? (
            <a className="sl-link" href={explorerTx(msg.tx)} target="_blank" rel="noreferrer">
              {short(msg.tx)}
            </a>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}
