import type { Abi } from "viem";
import bookAbi from "@/lib/contracts/book-abi.json";
import bytecode from "@/lib/contracts/bytecode.json";

/** StockLedgerBook, from the forge build (scripts/contracts-artifacts.mjs). */
export const BOOK_ABI = bookAbi as Abi;
/** Creation code + its sha256, shown on /evidence and /api/proof; verify-deployment compares the creation tx with it. */
export const BOOK_BYTECODE = bytecode as { StockLedgerBook: `0x${string}`; sha256: string };
