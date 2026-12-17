import { test } from "node:test";
import assert from "node:assert/strict";
import { BRAND, DOMAIN_LIVE, TOKEN, hasGithub } from "../config/brand";

test("brand basics", () => {
  assert.equal(BRAND.name, "Stock Ledger");
  assert.equal(BRAND.symbol, "$STLG");
  assert.equal(BRAND.url, "https://stockledger.xyz");
});

test("launch state: CA live; X and repository point at the confirmed accounts; domain live", () => {
  assert.equal(TOKEN.isLive, true);
  assert.equal(BRAND.hasX, true);
  assert.equal(BRAND.x, "https://x.com/stockledgerxyz");
  assert.equal(BRAND.xHandle, "@stockledgerxyz");
  assert.equal(hasGithub, true);
  assert.equal(BRAND.github, "https://github.com/stockledger-xyz/stockledger");
  assert.equal(DOMAIN_LIVE, true);
});
