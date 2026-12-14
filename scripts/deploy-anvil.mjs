#!/usr/bin/env node
// Local chain only: deploys StockLedgerBook to an anvil node that forks Robinhood Chain (anvil --chain-id 4663 --fork-url …),
// with the mainnet constructor arguments from src/config/contracts.ts, and prints address, tx, block and gas as JSON.
// Uses anvil's well-known public dev key 0; refuses any RPC that is not on localhost.
// --min-gap <blocks> replaces only the reading gap (end-to-end runs use a short gap so they mine a few hundred blocks
// instead of 30,000; every other argument stays the mainnet value).
//   node scripts/deploy-anvil.mjs http://127.0.0.1:7201 [--min-gap 100]
import { createPublicClient, createWalletClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { ABI, ART, ARGS } from "./book-config.mjs";

const url = process.argv[2] ?? "http://127.0.0.1:7201";
const gapAt = process.argv.indexOf("--min-gap");
const gap = gapAt > 0 ? Number(process.argv[gapAt + 1]) : null;
if (gap !== null && !(Number.isInteger(gap) && gap > 0)) throw new Error("--min-gap needs a positive whole number of blocks");
const args = gap === null ? ARGS : [...ARGS.slice(0, 3), BigInt(gap)];
if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(url)) throw new Error("local RPC only");
const KEY0 = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80"; // printed by anvil itself
const chain = { id: 4663, name: "anvil-4663", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [url] } } };
const account = privateKeyToAccount(KEY0);
const pub = createPublicClient({ chain, transport: http(url) });
const wallet = createWalletClient({ chain, transport: http(url), account });

const hash = await wallet.deployContract({ abi: ABI, bytecode: ART.StockLedgerBook, args });
const r = await pub.waitForTransactionReceipt({ hash });
if (r.status !== "success") throw new Error("deploy failed");
console.log(JSON.stringify({ book: r.contractAddress.toLowerCase(), deployTx: hash, deployBlock: Number(r.blockNumber), deployGas: Number(r.gasUsed), args: args.map(String) }));
