# Stock Ledger

Every official Robinhood stock token on Robinhood Chain is minted when people move shares in and burned when they move out. That supply change is a real measure of interest, and nobody shows it. Stock Ledger reads every mint and burn of every official stock token from the chain and shows the supply changing, stock by stock and day by day, with a one-click rebuild that lets anyone check the numbers in their own browser.

Every stock token on Robinhood Chain is minted and burned as people move in and out. Stock Ledger shows that supply changing, stock by stock and day by day, straight from the chain.

## Read this before anything else

This repository (https://github.com/stockledger-xyz/stockledger) is the working code behind https://stockledger.xyz. Project account on X: https://x.com/stockledgerxyz.

- **What runs today:** the supply board (every official stock token with supply, Chainlink value and 1, 7 and 30-day net change), a page per stock (daily mints and burns, 30-day supply, largest moves, weekday × hour pattern, facts), the mint window page, and the one-click rebuild.
- **Where the data comes from:** Robinhood Chain itself. A token counts only when Robinhood's stock-token factory deployed it and still lists it (`tokenAddress(uid()) == token`) and its code is the stock-token proxy; the ticker is never the test. Mints are Transfer logs from address 0, burns Transfer logs to address 0, supply is `totalSupply()`, prices are Chainlink feeds on the same chain.
- **The rebuild checks, it does not trust:** in your browser, every mint and burn of one token since its creation is added up and compared with `totalSupply()` at the same block; once two on-chain readings exist, the events between them are compared with the change in recorded supply. It reports agreement to the last unit, or the difference.
- **The contract:** `StockLedgerBook` lets anyone write a supply reading for any official stock token (the contract reads the supply itself) and bind a Chainlink feed that passes a fixed rule. It is deployed on Robinhood Chain at `0xe96285d5c514bfb41cadbb8fcd2a42d7dc27de24` (block 139,619,656) and verified on the explorer. Binding the Chainlink feeds and daily readings for every token are **planned**; no reading has been written by the team yet.
- **What nothing here claims:** a mint or a burn is shares moving between the chain and the issuer, not a trade on an exchange and not a price signal. No figure is a safety guarantee. $STLG has no promised value. Data, not advice.

## Layout

| Path | What it is |
|---|---|
| `src/app/` | Pages and API routes (Next.js App Router). |
| `src/components/` | Interface: the dashboard shell, charts (plain SVG), ledger components, wallet dialog. |
| `src/config/` | `brand.ts` (name, ticker, token address, links), `chainfacts.ts` (addresses read on chain), `contracts.ts` (StockLedgerBook parameters and deployment). |
| `src/lib/` | Rebuild logic, ledger arithmetic, the read-only RPC relay rules, rate limits, and the server ledger (`src/lib/server/`). |
| `contracts/` | `StockLedgerBook.sol` and Foundry tests (unit, hostile inputs, fuzz, invariants, mainnet fork). |
| `scripts/` | Indexer and snapshot writer, contract artifacts, local deploy, `verify-deployment`, explorer kit, team transactions, asset generator, browser E2E run. |
| `keeper/` | Daily reading script (dry run by default). |
| `data/` | `ledger.json.gz`: the 30-day mint and burn snapshot the server starts from. |
| `public/` | Stock logos, wallet logos, brand art, share image. |

## Run the tests

Node.js 20 or newer.

```
npm install
npm run typecheck
npm test
```

Contracts use [Foundry](https://book.getfoundry.sh/):

```
cd contracts
bash setup.sh
forge test
```

Mainnet fork tests (record real stock tokens, bind their real Chainlink feeds, mint to the book and burn from it with Robinhood's real minter and burner):

```
node scripts/rpc-relay.mjs 7201
cd contracts && forge test --fork-url http://127.0.0.1:7201 --evm-version cancun --match-contract Fork
```

### What was checked for this snapshot

Checked on 14 December 2026 on this snapshot:

- `npm run typecheck` and `npm run lint`: clean. `npm test`: 45 tests, 45 passed.
- `forge test`: 22 unit and hostile tests plus 4 invariants passed (512 fuzz runs per fuzz test, 64 invariant runs); the fork
  suite is skipped without a fork URL. With `--fork-url` through `scripts/rpc-relay.mjs` (current Robinhood Chain head):
  5 of 5 fork tests passed, recording real stock tokens, binding their real Chainlink feeds, a batch `recordMany`, and a mint
  to the book and a burn from it with Robinhood's real minter and burner that reconcile with the recorded supply.
- Local end-to-end run (anvil forking mainnet, chain id 4663, injected test wallets, real Chrome): 32 of 32 checks passed,
  including the rebuild between two on-chain readings agreeing to the last unit with a real mint in between, `record` and
  `bindFeed` written from the wallet, and no sideways scroll at 360 to 1440 pixels before and after connecting. The local
  book uses a 100-block reading gap instead of 30,000 so the run stays short; every other constructor argument is the
  mainnet value.
- `verify-deployment` against a local deploy with the mainnet constructor arguments: 12 of 12 checks passed. Against the
  mainnet deployment (16 December 2026): 12 of 12 checks passed, deploy gas used 1,500,680.
- Measured gas: deploying StockLedgerBook 1,500,680; a first `record` 176,005 and a later one 80,538 (local chain);
  `bindFeed` 112,044 to 114,951 (fork).
- Snapshot in `data/ledger.json.gz`, built from the chain on 14 December 2026: 30 days (blocks 114,700,000 to 137,453,026),
  220 official stock tokens, 40,832 mint and 104,586 burn transfers.
- Not run for this snapshot: the keeper has not sent any transaction and no feed has been bound on mainnet yet.

## Look at the site

```
npm install
npm run build
npm start
```

Open http://localhost:7200. Everything works with no configuration: the server reads Robinhood Chain's public RPC and keeps rate limits in memory. Without `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` (32 hex characters) the wallet dialog shows WalletConnect as "Not configured on this site yet"; browser wallets still connect.

## Contracts

| Contract | Address | Explorer |
|---|---|---|
| StockLedgerBook | `0xe96285d5c514bfb41cadbb8fcd2a42d7dc27de24` (block 139,619,656, tx `0x0bf6abcaf05c4a67c4498ce9f157f3b72f85a86c849ebd0c656312121584fae9`) | [Blockscout, verified](https://robinhoodchain.blockscout.com/address/0xe96285d5c514bfb41cadbb8fcd2a42d7dc27de24?tab=contract) |

`StockLedgerBook` keeps supply readings of official Robinhood stock tokens. `record(token)` (or `recordMany` for up to 64) checks that the token is official (proxy code hash and the factory's own list), reads `totalSupply()`, the display multiplier and the bound Chainlink answer itself, and emits a `Supply` event with the previous reading's supply and block; at most one reading per token per 30,000 blocks. `bindFeed(token, feed)` accepts only a feed with the code hash and owner of the Chainlink ETH / USD proxy, 8 decimals and a description naming the token's own symbol; a working binding cannot be replaced. Constructor: `(factory, referenceToken, referenceFeed, minGap)`. It has no owner, no admin, no fee, no pause, no upgrade, and holds no funds.

## Verify a deployment

```
npm run verify-deployment -- --book 0xe96285d5c514bfb41cadbb8fcd2a42d7dc27de24 --tx 0x0bf6abcaf05c4a67c4498ce9f157f3b72f85a86c849ebd0c656312121584fae9
```

The script checks the chain id, that the creation transaction carries this repository's creation code and the constructor arguments in `src/config/contracts.ts`, that the immutables read back, that the deployed runtime equals what this creation code produces, and that the reference token is official and a known look-alike is not. It prints PASS or FAIL per check.

## Add the network to your wallet

| Field | Value |
|---|---|
| Network | Robinhood Chain |
| Chain ID | 4663 |
| Currency | ETH |
| RPC | https://rpc.mainnet.chain.robinhood.com |
| Explorer | https://robinhoodchain.blockscout.com |

The site offers to add it when you connect.

## Data sources and limits

- **Robinhood Chain RPC:** factory deploy events, Transfer logs, `totalSupply()`, `uiMultiplier()`, Chainlink `latestRoundData()`. The server starts from `data/ledger.json.gz` and extends it every 90 seconds; at every refresh it checks that the supply read now equals the last reading plus the mints minus the burns seen in between, and logs any disagreement on `/evidence`.
- **Chainlink feed directory** (public JSON) is used only to find candidate feeds; each one is then checked on chain with the contract's own rule.
- **Past supply:** the public RPC keeps no historical state, so each day's closing supply is rebuilt backwards from the current supply and the logged events.
- **Times:** logs carry no timestamp; event times are interpolated between read block timestamps (a few minutes at most). Days and hours are UTC.
- **USD:** supply × the token's Chainlink answer; tokens without a feed that passes the rule show "—" and are left out of USD totals. Daily USD series hold today's price still.
- **Rate limits:** every API route is limited per network and site-wide; the browser relay only forwards read calls the site itself makes.

## Token

$STLG is the Stock Ledger token on Robinhood Chain. Contract address on Robinhood Chain: `0x707ebcaff267fcc7e3773408794888079c8e2050`, the only one (also on https://stockledger.xyz/token). It has no promised value. Token features (alerts for large mints and burns, a higher-volume data API) are a Concept and not built; the board, the rebuild and recording readings stay free.

## Deploy your own

1. Import the repository into a Next.js host (preset Next.js, root `./`) or build the included `Dockerfile`.
2. Optional environment variables (names and formats only):

| Variable | What it is for | Format |
|---|---|---|
| `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` | WalletConnect in the wallet dialog | 32 hex characters |
| `NEXT_PUBLIC_ROBINHOOD_RPC_URL` | RPC for the browser (build time) and server | `https://…` |
| `ROBINHOOD_RPC_URL` | server-only RPC | `https://…` |
| `KV_REST_API_URL` + `KV_REST_API_TOKEN` | shared store for rate limits | URL + token |
| `REDIS_URL` | the same over TCP | `redis://` or `rediss://` |
| `STORE_KEY_PREFIX` | key prefix in a shared Redis | text, default `stockledger:` |
| `TRUST_PROXY_HEADERS` | read the client IP from proxy headers (not on Vercel) | `1` |

3. After the deploy: `/` answers 200, `/api/health` shows `"ok": true` and `"chainId": 4663`, `/api/proof` shows the ledger range and self-check.
4. Contract: deploy `StockLedgerBook` with the constructor arguments in `src/config/contracts.ts` (`PARAMS`), put the address, block and transaction in `DEPLOYED`, run `npm run verify-deployment`, then run `node keeper/record-daily.mjs` (dry run) and with `--send` once a day; it reads the signing key from the file named by `STOCKLEDGER_KEEPER_KEY_FILE`.

## Contributing

Fork the repository, branch from `main`, and run `npm run typecheck`, `npm test` and `npm run build`, and `bash setup.sh && forge test` in `contracts/` before opening a pull request. For a bug, open an issue with the expected and actual behavior and minimal steps. Keep private keys, seed phrases and environment values out of issues.

## Security

Please do not open a public issue for a suspected vulnerability. Use GitHub private vulnerability reporting: open the **Security** tab of this repository (https://github.com/stockledger-xyz/stockledger/security) and choose **Report a vulnerability**. The contract, the API routes, the RPC relay and transaction building are in scope; wallets, RPC providers, explorers and launchpads are not. There is no bug bounty.

## Notices and license

This project's original code is released under the [MIT License](LICENSE). Self-hosted fonts: Inter and JetBrains Mono under the SIL Open Font License (`src/fonts/OFL-*.txt`). Wallet logos belong to their projects and only identify the wallet; company logos on stock tokens belong to their owners and only label the token that tracks them. Stock tokens are issued by Robinhood; this project is not affiliated with Robinhood or Chainlink. The Stock Ledger name, logo and artwork belong to the project and are not licensed for reuse as a brand.
