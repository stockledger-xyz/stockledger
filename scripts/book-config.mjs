// Constructor arguments of StockLedgerBook, read from src/config/contracts.ts PARAMS (the one place they are written).
import { readFileSync } from "node:fs";

const cfg = readFileSync(new URL("../src/config/contracts.ts", import.meta.url), "utf8");
const pick = (k) => new RegExp(`${k}: "(0x[0-9a-fA-F]+)"`).exec(cfg)[1].toLowerCase();
const minGap = Number(/minGap: ([0-9_]+)/.exec(cfg)[1].replace(/_/g, ""));
export const PARAMS = { factory: pick("factory"), referenceToken: pick("referenceToken"), referenceFeed: pick("referenceFeed"), minGap, proxyCodehash: pick("proxyCodehash"), feedOwner: pick("feedOwner") };
export const ARG_TYPES = [{ type: "address" }, { type: "address" }, { type: "address" }, { type: "uint64" }];
export const ARGS = [PARAMS.factory, PARAMS.referenceToken, PARAMS.referenceFeed, BigInt(PARAMS.minGap)];
export const ART = JSON.parse(readFileSync(new URL("../src/lib/contracts/bytecode.json", import.meta.url), "utf8"));
export const ABI = JSON.parse(readFileSync(new URL("../src/lib/contracts/book-abi.json", import.meta.url), "utf8"));
