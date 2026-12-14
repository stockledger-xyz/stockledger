"use client";

import { useState } from "react";
import { encodeAbiParameters } from "viem";
import { explorerAddress } from "@/config/brand";
import { PARAMS } from "@/config/contracts";
import { useWallet } from "@/components/wallet/WalletProvider";
import { useWalletModal } from "@/components/wallet/WalletButton";
import { explain, waitForReceipt } from "@/lib/client";
import bytecode from "@/lib/contracts/bytecode.json";

export function DeployPanel() {
  const w = useWallet();
  const modal = useWalletModal();
  const [msg, setMsg] = useState("");
  const [addr, setAddr] = useState<string | null>(null);
  async function deploy() {
    if (!w.address) return modal.open();
    try {
      const args = encodeAbiParameters([{ type: "address" }, { type: "address" }, { type: "address" }, { type: "uint64" }], [PARAMS.factory, PARAMS.referenceToken, PARAMS.referenceFeed, BigInt(PARAMS.minGap)]);
      const data = (bytecode as { StockLedgerBook: string }).StockLedgerBook + args.slice(2);
      setMsg("Estimating gas…");
      const hash = await w.sendTransaction({ data });
      setMsg(`Sent ${hash}. Waiting for the block…`);
      const r = await waitForReceipt(hash, 300_000);
      setAddr(r.contractAddress);
      setMsg(r.ok ? `Deployed in block ${r.blockNumber}, tx ${hash}` : `Failed on chain, tx ${hash}`);
    } catch (e) {
      setMsg(explain(e));
    }
  }
  return (
    <div className="mt-6 grid gap-3">
      <button type="button" className="sl-primary justify-self-start" onClick={deploy} data-testid="deploy-btn">
        {w.address ? "Deploy StockLedgerBook" : "Connect a wallet"}
      </button>
      {msg ? <p className="text-[13px] text-ink3" data-testid="deploy-status">{msg}</p> : null}
      {addr ? (
        <a className="sl-link sl-mono" href={explorerAddress(addr)} target="_blank" rel="noreferrer" data-testid="deploy-address">
          {addr}
        </a>
      ) : null}
    </div>
  );
}
