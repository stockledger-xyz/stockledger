// Browser end-to-end run against a local build (needs playwright and a local Chrome; run from a folder that has playwright).
// 1. node scripts/rpc-relay.mjs 47201 ; anvil --port 7201 --chain-id 4663 --fork-url http://127.0.0.1:47201
// 2. node scripts/e2e-setup.mjs http://127.0.0.1:7201 > e2e.json
//    (deploys StockLedgerBook with a 100-block reading gap, writes two NVDA readings with a real mint by Robinhood's minter
//    in between)
// 3. build and start the site with NEXT_PUBLIC_ROBINHOOD_RPC_URL=ROBINHOOD_RPC_URL=http://127.0.0.1:7201 and
//    NEXT_PUBLIC_STOCKLEDGER_LOCAL_BOOK / NEXT_PUBLIC_STOCKLEDGER_LOCAL_BLOCK from e2e.json (process environment, not an env file)
// 4. node e2e-browser.mjs e2e.json [http://localhost:7200] [--shots <dir>]
// A fake EIP-6963 MetaMask (forwarding to anvil, which signs for an impersonated account) and a fake Phantom are injected.
import { chromium } from "playwright";
import { mkdirSync, readFileSync } from "node:fs";

const E = JSON.parse(readFileSync(process.argv[2] ?? "e2e.json", "utf8"));
const BASE = process.argv.slice(3).find((a) => a.startsWith("http")) ?? "http://localhost:7200";
const SHOTS = process.argv.includes("--shots") ? process.argv[process.argv.indexOf("--shots") + 1] : null;
const ANVIL = "http://127.0.0.1:7201";
const results = [];
const ok = (name, cond, detail = "") => {
  results.push([cond ? "PASS" : "FAIL", name, detail]);
  console.log(cond ? "PASS" : "FAIL", name, detail);
};
const rpc = async (method, params = []) =>
  (await fetch(ANVIL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }).then((r) => r.json())).result;

const wallet = (acct) => `(() => {
  const ANVIL = ${JSON.stringify(ANVIL)}; const acct = ${JSON.stringify(acct)};
  let chain = "0x1"; const listeners = {};
  const emit = (ev, v) => (listeners[ev] || []).forEach((f) => f(v));
  const fwd = async (method, params) => { const r = await fetch(ANVIL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }).then((x) => x.json()); if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code, data: r.error.data }); return r.result; };
  const mm = { isMetaMask: true, on(ev, f) { (listeners[ev] = listeners[ev] || []).push(f); }, removeListener() {}, async request({ method, params }) {
    if (method === "eth_requestAccounts" || method === "eth_accounts") return [acct];
    if (method === "eth_chainId") return chain;
    if (method === "wallet_switchEthereumChain") { if (params[0].chainId !== "0x1237" || !window.__added) throw Object.assign(new Error("Unrecognized chain"), { code: 4902 }); chain = "0x1237"; emit("chainChanged", chain); return null; }
    if (method === "wallet_addEthereumChain") { window.__added = params[0]; chain = params[0].chainId; emit("chainChanged", chain); return null; }
    if (method === "wallet_revokePermissions") return null;
    if (method === "wallet_getCapabilities") throw Object.assign(new Error("not supported"), { code: 4200 });
    if (method === "eth_sendTransaction") { window.__sent = (window.__sent || 0) + 1; return fwd(method, [{ ...params[0], from: acct }]); }
    return fwd(method, params || []);
  } };
  const ph = { isPhantom: true, on() {}, removeListener() {}, async request() { throw new Error("no"); } };
  const icon = "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>";
  const announce = () => {
    window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info: { uuid: "1", name: "MetaMask", icon, rdns: "io.metamask" }, provider: mm }) }));
    window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info: { uuid: "2", name: "Phantom", icon, rdns: "app.phantom" }, provider: ph }) }));
  };
  window.addEventListener("eip6963:requestProvider", announce); announce();
})();`;

const snapshot = await rpc("evm_snapshot");
await rpc("anvil_setBalance", [E.wallet, "0x8ac7230489e80000"]); // 10 ETH for gas
await rpc("anvil_impersonateAccount", [E.wallet]);

const browser = await chromium.launch({ channel: "chrome" });
async function actor(width = 1280, withWallet = true, height = 900) {
  const ctx = await browser.newContext({ viewport: { width, height }, bypassCSP: true });
  if (withWallet) await ctx.addInitScript(wallet(E.wallet));
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("pageerror", e.message));
  return { ctx, page };
}
const connect = async (page) => {
  await page.waitForSelector("[role=dialog]");
  await page.locator('[data-testid="wallet-io.metamask"]').click();
  await page.waitForFunction(() => !document.querySelector("[role=dialog]"), null, { timeout: 20000 });
};

try {
  // 1. Home without a wallet: board data, KPIs, rebuild between the two on-chain readings.
  {
    const { ctx, page } = await actor(1440, false);
    await page.goto(BASE + "/", { waitUntil: "networkidle" });
    ok("home shows five KPIs", (await page.locator("[data-testid^=kpi-]").count()) === 5);
    ok("home lists stock tokens", (await page.locator("[data-testid=token-table] tbody tr").count()) > 5);
    await page.selectOption("[data-testid=rebuild-token]", "NVDA");
    await page.waitForTimeout(1500); // readings pair fetched
    const t0 = Date.now();
    await page.click("[data-testid=rebuild-run]");
    await page.waitForSelector("[data-testid=rebuild-verdict]", { timeout: 120000 });
    const agrees = await page.locator("[data-testid=rebuild-verdict]").getAttribute("data-agrees");
    const text = await page.locator("[data-testid=rebuild-result]").textContent();
    ok("rebuild between two readings agrees, no wallet", agrees === "true", `${Date.now() - t0} ms`);
    ok("rebuild used the book's readings", /Reading at block/.test(text ?? ""));
    ok("rebuild saw the minter's mint in between", /1 mints in between|[1-9]\d* mints in between/.test(text ?? ""), (text ?? "").slice(0, 160));
    ok("no transaction sent by the rebuild", (await page.evaluate(() => window.__sent ?? 0)) === 0);
    await ctx.close();
  }

  // 2. Wallet dialog, Phantom disabled, add chain, write a reading and bind the NVDA feed from the stock page.
  {
    // one reading gap (e2e.json minGap): the next reading opens
    await rpc("anvil_mine", [`0x${Number(E.minGap ?? E.args[3]).toString(16)}`]);
    const { ctx, page } = await actor(1280);
    await page.goto(`${BASE}/stock/NVDA#readings`, { waitUntil: "networkidle" });
    await page.click("[data-testid=record-btn]");
    await page.waitForSelector("[role=dialog]");
    const phantom = page.locator('[data-testid="wallet-app.phantom"]');
    ok("Phantom listed and disabled", (await phantom.count()) > 0 && (await phantom.first().isDisabled()));
    ok("WalletConnect says not configured", /Not configured on this site yet/.test((await page.locator("[role=dialog]").textContent()) ?? ""));
    await page.locator('[data-testid="wallet-io.metamask"]').click();
    await page.waitForFunction(() => !document.querySelector("[role=dialog]"), null, { timeout: 20000 });
    ok("chain added on connect", await page.evaluate(() => Boolean(window.__added && window.__added.chainId === "0x1237")));
    await page.click("[data-testid=record-btn]");
    await page.waitForFunction(() => /Written|failed|refus|Not|less than/i.test(document.querySelector("[data-testid=record-status]")?.textContent ?? ""), null, { timeout: 120000 });
    const st = await page.locator("[data-testid=record-status]").textContent();
    ok("record(NVDA) written from the wallet", /Written in block/.test(st ?? ""), st ?? "");
    const tooSoonBefore = await page.evaluate(() => window.__sent ?? 0);
    // the panel re-reads the contract after the receipt, so the button turns disabled a moment after "Written"
    const shut = await page.waitForFunction(() => document.querySelector("[data-testid=record-btn]")?.disabled === true, null, { timeout: 15000 }).then(() => true, () => false);
    ok("record button disabled until the next reading opens", shut);
    const bind = page.locator("[data-testid=bind-btn]");
    if (await bind.count()) {
      await bind.click();
      await page.waitForFunction((n) => (window.__sent ?? 0) > n && /Written|failed|refus/i.test(document.querySelector("[data-testid=record-status]")?.textContent ?? ""), tooSoonBefore, { timeout: 120000 });
      const st2 = await page.locator("[data-testid=record-status]").textContent();
      ok("bindFeed(NVDA, RHNVDA / USD) written", /Written in block/.test(st2 ?? ""), st2 ?? "");
    } else ok("bind button offered for NVDA", false, "no bind button");
    const chip = page.locator("[data-testid=account-chip]").first();
    ok("navbar shows the address chip", await chip.isVisible().catch(() => false));
    await chip.click();
    const menu = page.locator("[data-testid=account-menu]");
    ok("account menu opens", await menu.waitFor({ state: "visible", timeout: 5000 }).then(() => true, () => false));
    const menuText = (await menu.textContent()) ?? "";
    ok("menu has copy, explorer and disconnect", /Copy/.test(menuText) && /explorer/i.test(menuText) && /Disconnect/.test(menuText));
    await page.locator("[data-testid=account-disconnect]").click();
    ok("disconnect returns the Connect button", await page.locator("[data-testid=nav-connect]").first().isVisible().catch(() => false));
    await ctx.close();
  }

  // 3. No sideways scroll at 360-1440 before and after connect; the top bar fits.
  for (const w of [360, 390, 768, 1024, 1280, 1440]) {
    const { ctx, page } = await actor(w);
    for (const path of ["/", "/board", "/stock/NVDA", "/window", "/evidence", "/method", "/readings", "/token", "/roadmap"]) {
      await page.goto(BASE + path, { waitUntil: "domcontentloaded" });
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (over > 0) ok(`no sideways scroll ${path} @${w}`, false, `${over}px`);
    }
    const headerOver = await page.evaluate(() => {
      const h = document.querySelector("header");
      return h ? h.scrollWidth - h.clientWidth : 0;
    });
    ok(`pages and top bar fit @${w}`, headerOver <= 0, `${headerOver}px`);
    await page.goto(BASE + "/", { waitUntil: "networkidle" });
    await page.locator("[data-testid=nav-connect]").first().click();
    await connect(page);
    await page.waitForSelector("[data-testid=account-chip]", { timeout: 20000 });
    const after = await page.evaluate(() => {
      const h = document.querySelector("header");
      return Math.max(h ? h.scrollWidth - h.clientWidth : 0, document.documentElement.scrollWidth - document.documentElement.clientWidth);
    });
    ok(`top bar fits after connect @${w}`, after <= 0, `${after}px`);
    await ctx.close();
  }

  // 4. Mobile menu, search, reduced motion and no-JS content.
  {
    const { ctx, page } = await actor(390, false);
    await page.goto(BASE + "/", { waitUntil: "networkidle" });
    await page.click("[data-testid=menu-button]");
    ok("mobile menu opens the sidebar", await page.locator("[data-testid=sidebar].open").isVisible());
    await page.keyboard.press("Escape");
    await page.click("[data-testid=search-open]");
    await page.keyboard.type("nvda");
    await page.keyboard.press("Enter");
    await page.waitForURL(/\/stock\/NVDA/, { timeout: 15000 });
    ok("search finds NVDA and opens its page", page.url().includes("/stock/NVDA"));
    await ctx.close();
    const rm = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
    const p2 = await rm.newPage();
    await p2.goto(BASE + "/", { waitUntil: "networkidle" });
    ok("ticker stands still under reduced motion", (await p2.locator(".sl-ticker-track").evaluate((e) => getComputedStyle(e).animationName)) === "none");
    await rm.close();
    const nojs = await browser.newContext({ javaScriptEnabled: false });
    const p3 = await nojs.newPage();
    await p3.goto(BASE + "/stock/NVDA", { waitUntil: "domcontentloaded" });
    ok("stock page panels readable without JS", (await p3.locator("[data-testid=stock-facts]").isVisible()) && (await p3.locator("[data-testid=stock-net]").isVisible()));
    await nojs.close();
  }

  // 5. Screenshots for the side-by-side comparison with the reference.
  if (SHOTS) {
    mkdirSync(SHOTS, { recursive: true });
    for (const [w, hgt] of [[1440, 900], [390, 844]]) {
      const { ctx, page } = await actor(w, false, hgt);
      for (const [name, path] of [["home", "/"], ["class", "/board"], ["asset", "/stock/NVDA"], ["window", "/window"]]) {
        await page.goto(BASE + path, { waitUntil: "networkidle" });
        await page.waitForTimeout(1500);
        await page.screenshot({ path: `${SHOTS}/ours-${w}-${name}-fold.png` });
        await page.screenshot({ path: `${SHOTS}/ours-${w}-${name}-full.png`, fullPage: true });
      }
      await ctx.close();
    }
  }
} finally {
  await browser.close();
  await rpc("evm_revert", [snapshot]);
}
const failed = results.filter((r) => r[0] === "FAIL");
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
