import { test } from "node:test";
import assert from "node:assert/strict";
import { CONTRACTS, DEPLOYED, bookLive, bookSentence } from "../config/contracts";

test("the mainnet StockLedgerBook deployment is complete and drives the site's deploy state", () => {
  assert.match(DEPLOYED.book, /^0x[0-9a-f]{40}$/);
  assert.match(DEPLOYED.deployTx, /^0x[0-9a-f]{64}$/);
  assert.ok(Number.isInteger(DEPLOYED.deployBlock) && DEPLOYED.deployBlock > 0);
  assert.equal(CONTRACTS.book, DEPLOYED.book);
  assert.equal(CONTRACTS.deployBlock, DEPLOYED.deployBlock);
  assert.equal(bookLive(), true);
  assert.doesNotMatch(bookSentence(), /not deployed/);
});
