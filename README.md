<p align="center">
  <a href="https://save-becky.vercel.app"><img src="docs/media/title.jpg" alt="Save Becky: the hospital where the pulse is the price" width="820" /></a>
</p>

<h1 align="center">Save Becky</h1>

<p align="center">
  <b>The hospital where the pulse is the price.</b><br/>
  <a href="https://save-becky.vercel.app">Live app</a> ·
  <a href="https://save-becky-production.up.railway.app/api/markets">Rounds (JSON)</a> ·
  <a href="https://save-becky-production.up.railway.app/api/ledger">Ranking (JSON)</a> ·
  <a href="https://explorer.solana.com/address/CjyABmcJQEqMjwhiRGoWU5pw7hnY9192VPX2hwZ8vx7f?cluster=devnet">The keeper on Solana Explorer</a>
</p>

<p align="center">
  <a href="https://save-becky.vercel.app"><img src="docs/media/patients.jpg" alt="Patient select: Becky (SOL), Sats (BTC), Pepito (ETH), Hatty (HYPE) and Shibo (DOGE), each with a live price and survival odds" width="820" /></a>
</p>

**A satirical, PS2-style hospital ward on Solana where every patient's heartbeat is a live price feed, and you bet on whether they make it.** Each patient is a 15-minute prediction market on the pm-AMM: *will SOL end at or above the line?* SAVE the patient (YES) or PULL THE PLUG (NO). Prices come from Pyth, the keeper settles every round with the evidence written on-chain, and winners decorate their patient's room.

Built at the Solana Perps & Prediction Markets hackathon (December 2026).

| | |
|---|---|
| Repository | https://github.com/dexalien/save-becky |
| Network | Solana devnet |
| Live app | https://save-becky.vercel.app |
| Market program (pm-AMM) | [`GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`](https://explorer.solana.com/address/GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y?cluster=devnet) |
| Keeper (opens and settles rounds) | [`CjyABmcJQEqMjwhiRGoWU5pw7hnY9192VPX2hwZ8vx7f`](https://explorer.solana.com/address/CjyABmcJQEqMjwhiRGoWU5pw7hnY9192VPX2hwZ8vx7f?cluster=devnet) |
| Test USDC (devnet) | [`3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ`](https://explorer.solana.com/address/3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ?cluster=devnet) |
| A round settled from the Pyth on-chain account | [Becky, SOL ≥ $59.02](https://explorer.solana.com/tx/hTa7w4VKQHrENJxbSC56Z8URvZ32tEXcoPkeNRLg2y8VFKJ1FpDb38H5z1kwjkz9cqpwxqrtxWQjQkUBq57xNaY?cluster=devnet): closed at $58.95, PULL THE PLUG won |
| A round settled from Pyth Pro | [Shibo, DOGE ≥ $0.04808](https://explorer.solana.com/tx/3w19FChQh2FusZ9L7EVgzbT7L2cwXN71szbouPXpzza1PACoJyBbMVxYF1weG7nZECxdHTTBFwnSS7psQccadyFt?cluster=devnet): closed at $0.04816, SAVE won |

## At a glance

- **What it is.** A browser game on top of real prediction markets: five patients, five price feeds, a new 15-minute round for each one, all on Solana devnet.
- **Who it's for.** Someone who has never used a prediction market. One question per round, a heartbeat anyone can read, and no wallet setup to start.
- **How a round is decided.** The line is the live Pyth price when the round opens. At the close, the first Pyth price published at or after the end decides it, and the keeper writes that price, its publish time and its source in a Memo in the settlement transaction.
- **Why come back.** Every win lets you add an item to your patient's room; a losing streak slowly turns the room into a horror set; the ranking lets you visit other players' rooms. All of it is rebuilt from transaction history, with no database.
- **How to try it.** Open the live app and press START. You get a guest wallet with test USDC and a little SOL for fees; a short walkthrough points at each control. Phantom, Solflare or any Wallet Standard wallet also works (set it to devnet).
- **What is not real.** The money: it is test USDC on devnet. Prices, markets, bets, settlements and the ranking are real. See [the table below](#what-is-real-and-what-is-simulated).

## The problem

Prediction markets are one of the clearest uses of a blockchain, yet most people bounce off them before their first bet:

- **Too much to read.** Order books, share prices, slippage and resolution rules come before any fun.
- **Slow feedback.** Most markets settle in days or months, so a first bet teaches nothing for a long time.
- **Setup first.** An extension, a seed phrase, a bridge and gas, just to try.

Save Becky turns one market into something anyone can read at a glance: a patient on a monitor. The odds are the patient's health, the round lasts 15 minutes, and the first visit needs nothing installed.

## Words used here

| Word | Meaning |
|---|---|
| Patient | A price feed with a face: Becky (SOL), Sats (BTC), Pepito (ETH), Hatty (HYPE), Shibo (DOGE) |
| Ward | Where patients are grouped: the general ward (SOL, BTC, ETH) and the alt ward (HYPE, DOGE) |
| Round | One prediction market, 15 minutes long: `Becky lives if SOL >= $59.02` |
| The line | The price when the round opened. The patient lives if the price ends at or above it |
| SAVE / PULL THE PLUG | Buy YES / buy NO on the round's pm-AMM market |
| Survival odds | The market's YES price. The monitor's heart rate follows it |
| Keeper | The service that opens rounds, settles them from Pyth, rebuilds the ranking and sponsors devnet fees |
| Room | The patient's room as you see it: the items you won, or the marks of a losing streak |
| Held round | A round the keeper could not settle with a price published close enough to the end; it is never settled with a later price |

## How a round works

```mermaid
flowchart TD
  O[Keeper reads the live Pyth price] --> M[Opens a pm-AMM market<br/>'Becky lives if SOL >= $59.02'<br/>seeded 50/50, 15 minutes]
  M --> B[Players buy SAVE - YES<br/>or PULL THE PLUG - NO]
  B --> E[Round ends]
  E --> P{First Pyth price published<br/>at or after the end}
  P -- on-chain account, within 60 s --> R[Settle the market<br/>+ Memo with price, publish time, source]
  P -- account moved past the close --> H[Pyth Pro history:<br/>exact price at the close]
  H --> R
  R --> C[Winners claim 1 USDC per winning token<br/>and pick an item for their room]
```

1. **Open.** The keeper reads the live price and opens a market whose line is that price, seeded with 100 test USDC at 50/50.
2. **Bet.** Players buy SAVE or PULL THE PLUG with 1, 5 or 25 USDC. The bedside monitor draws the live price against the line; its heart rate is the survival odds.
3. **Settle.** At the end, the keeper takes the first Pyth price published at or after the end time: from the Pyth on-chain account for SOL and BTC, from Pyth Pro for ETH, HYPE and DOGE. It withdraws its seed just before settling and redeems it afterwards, so each round's seed is reused.
4. **Evidence.** The settlement transaction carries a Memo with the market, the line, the closing price, its publish time, the source and how late it was. Anyone can check how each round was decided.
5. **Never a later price.** If the price the keeper can read was published more than 60 seconds after the end, it looks up the exact closing price in Pyth Pro history. Without that, the round is held, shown as *under review*, and settled with reviewed evidence recorded as a manual resolution.

A settlement Memo, as written on-chain:

```json
{
  "market": "4spLV9nvqHj2TdGjJSodZGHLMWj1a3U1hdUVtnhPaHZY",
  "name": "Shibo lives if DOGE >= $0.04808",
  "endTs": 1796749376, "price": 0.0481591, "publishTime": 1796749376,
  "source": "pyth-pro", "feedId": 13, "lateBy": 0, "side": "yes", "v": 1
}
```

## The ward

<p align="center">
  <img src="docs/media/room.jpg" alt="Pepito's room: the 3D ward, the ECG monitor with the line, the live ETH price against it, and the SAVE / PULL THE PLUG buttons" width="820" />
</p>

| Patient | Feed | Price source | Ward |
|---|---|---|---|
| Becky | SOL/USD | Pyth `PriceUpdateV2` account on Solana | General |
| Sats | BTC/USD | Pyth `PriceUpdateV2` account on Solana | General |
| Pepito | ETH/USD | Pyth Pro, relayed by the keeper | General |
| Hatty | HYPE/USD | Pyth Pro, relayed by the keeper | Alt |
| Shibo | DOGE/USD | Pyth Pro, relayed by the keeper | Alt |

- **The monitor.** The ECG draws the live price; the dashed yellow line is the round's line; the big block under it says how far above or below the line the price is right now.
- **The room.** Each patient has their own face, their own lines of dialogue and their own reactions when the price drops below the line or recovers.
- **First visit.** A seven-step walkthrough points at the monitor, the line, the clock, the stake, the two bets, the room and the beds. It can be skipped and replayed from *how to play*.

## Ranking and rooms

- **Ranking.** The keeper rebuilds every player's record from on-chain history alone. For each transaction that touched a ward round, the fee payer's USDC, SAVE and PLUG balance changes show what they did. A settled round is a win if the player held more of the winning side. P&L, wins, losses and streaks come from that. `GET /api/ledger` serves the result.
- **Items.** Each round you win offers three cosmetic items for your patient's room (flowers, a CRT, a console, a trophy…). The three are fixed per wallet and round, so they cannot be re-rolled. Your pick is a Memo signed by your wallet, in the claim transaction or a later one that touches the round, and it counts only if that wallet won that round.
- **Losing streaks** never take items away, but the room shows them: flies, wilted flowers and a flickering light, then a get-well card. One win cleans it up.
- **Visiting.** From the ranking you can open anyone's room.

## Architecture

```mermaid
flowchart LR
  U[Browser<br/>Vite + Three.js] -->|bets, claims, item Memos| AMM[pm-AMM program<br/>Solana devnet]
  U -->|/api/markets · /api/ledger · /api/prices| K[Keeper<br/>Node, on Railway]
  U -->|SOL, BTC prices| PY[Pyth accounts<br/>on Solana]
  K -->|open, settle, redeem seed| AMM
  K -->|reads at the close| PY
  K -->|ETH, HYPE, DOGE<br/>and prices at a close| PRO[Pyth Pro]
  K -->|rebuilds ranking and rooms| RPC[Transaction history<br/>Helius RPC]
  K -->|fees and test USDC<br/>for new wallets| U
```

**No database.** Rounds are read from the program, filtered to markets created by the keeper's authority, so lookalike markets are ignored. The ranking, stats and rooms come from transaction history.

**Cost control.** Each round locks about 0.028 SOL of rent. The keeper opens new rounds only while someone has the game open, and the ETH, HYPE and DOGE patients only while someone is at their bed.

| Path | Contents |
|---|---|
| [`src/main.ts`](src/main.ts) | App wiring: price and market polling, betting panel, claims, beds |
| [`src/scene.ts`](src/scene.ts) | The 3D ward at 320×240, nearest-neighbor upscaling, per-patient heads |
| [`src/monitor.ts`](src/monitor.ts) | Bedside ECG monitor: live price, the line, survival odds |
| [`src/menus.ts`](src/menus.ts), [`src/portraits.ts`](src/portraits.ts) | Title screen, patient select with live vitals, ranking |
| [`src/tutorial.ts`](src/tutorial.ts) | The first-visit walkthrough |
| [`src/subtitles.ts`](src/subtitles.ts) | Game-style subtitles and each patient's lines |
| [`src/items.ts`](src/items.ts), [`src/decor.ts`](src/decor.ts), [`src/itemview.ts`](src/itemview.ts) | Room items, the three-item offer per wallet and round, nicknames, 3D item previews |
| [`src/markets.ts`](src/markets.ts), [`src/player.ts`](src/player.ts) | Reading ward markets; guest or connected wallet, bets, positions, claims |
| [`src/pyth.ts`](src/pyth.ts) | `PriceUpdateV2` decoder and the keeper's relayed prices |
| [`src/vendor/`](src/vendor) | pm-AMM helpers and burner wallet kit (MIT, unmodified) |
| [`scripts/keeper.ts`](scripts/keeper.ts) | Opens and settles rounds, serves the API, sponsors devnet fees and test USDC |
| [`scripts/pythpro.ts`](scripts/pythpro.ts) | Pyth Pro: latest prices and the exact price at a close |
| [`scripts/ledger.ts`](scripts/ledger.ts) | Rebuilds the ranking and rooms from transactions |
| [`scripts/resolve-held.ts`](scripts/resolve-held.ts) | Settles a held round with reviewed evidence |
| [`scripts/recycle.ts`](scripts/recycle.ts) | Sweeps the keeper's seed liquidity back from old rounds |

## Why Solana

- **15-minute rounds need transactions that cost a fraction of a cent.** Every round costs the keeper an open, a settlement, a seed withdrawal and a redemption, and each player pays for a bet and a claim. On Solana a 1 USDC bet on a 15-minute market is viable, and a player can play several rounds in one visit.
- **A bet confirms in about a second**, so it feels like pressing a button, not submitting a form.
- **The oracle is on the same chain.** The keeper reads Pyth accounts directly at the close, and the settlement transaction carries the evidence.
- **Transaction history is the database.** Ranking, rooms and items are derived from it.

## Why the pm-AMM

A price feed behaves like a random walk, which is the case the pm-AMM (Paradigm, 2024) was designed for: liquidity decays as the round approaches expiry, so prices stay meaningful until the last minute instead of being picked off. Short rounds on a live feed are where a constant-product AMM or an order book would struggle.

## Try it

1. Open https://save-becky.vercel.app and press **START**.
2. Pick a patient. On the first visit, the walkthrough explains each control; **skip** closes it.
3. Choose a stake and press **SAVE** if you think the price ends above the line, **PULL THE PLUG** if below.
4. Watch the monitor until the round ends. If you won, press **CLAIM** and pick an item for the room.
5. Press **🏆** to see the ranking and visit other players' rooms.

The guest wallet lives in the browser. To keep your rank and room across devices, press **CONNECT WALLET** and use Phantom, Solflare or any Wallet Standard wallet set to devnet.

## Three-minute walkthrough

| # | Time | On screen | What to say |
|---|---|---|---|
| 1 | 0:00–0:20 | Title screen → patient select | Every patient's heartbeat is a live price. Becky is SOL, Sats is BTC, Pepito is ETH, Hatty is HYPE, Shibo is DOGE |
| 2 | 0:20–0:50 | Becky's room: the monitor, the line, the NOW block | Each round asks one thing: will SOL end above the line in 15 minutes? The line is the Pyth price when the round opened |
| 3 | 0:50–1:20 | Pick 5 USDC → SAVE BECKY → the transaction confirms, the odds and heart rate move | One tap, no setup: a guest wallet with test USDC, fees sponsored. The odds are a real pm-AMM market |
| 4 | 1:20–1:50 | A finished round: verdict, CLAIM, pick an item, the item appears in the room | Winners claim and decorate the room. The item is a Memo signed by the winner's wallet |
| 5 | 1:50–2:30 | Solana Explorer: the settlement transaction and its Memo | The keeper settles with the first Pyth price at or after the close, and writes the price, its publish time and its source on-chain |
| 6 | 2:30–3:00 | Ranking → visit a full room, then a cursed one | Ranking and rooms come from transaction history alone. Win and the room fills up; lose in a row and it shows |

## Run it locally

Tested with Node 24.

```bash
npm install
npm run dev            # http://localhost:3000, devnet by default
```

The dev server proxies `/api` to a keeper on `localhost:8787`. To run one next to the live keeper without opening or settling anything:

```bash
KEEPER_KEYPAIR=path/to/keypair.json READ_ONLY=1 npm run keeper
```

To run your own keeper, fund its keypair with devnet SOL and test USDC, then drop `READ_ONLY` (`DRY_RUN=1` logs without sending). In dev, `?decor=all&streak=3` previews every item and the losing-streak effects.

| Variable | Default | Meaning |
|---|---|---|
| `CLUSTER` | `devnet` | `devnet` or `mainnet-beta` |
| `RPC_URL` | public endpoint | Solana RPC |
| `KEEPER_KEYPAIR` / `KEEPER_SECRET` | — | Keeper keypair file, or its JSON contents (for hosts) |
| `ROUND_SECS` | `900` | Round length (program minimum: 300) |
| `SEED_USDC` | `100` | Liquidity seeded into each new round |
| `MAX_LATE_SECS` | `60` | Latest a closing price may be published after the end and still settle automatically |
| `IDLE_SECS` | `900` | New rounds open only if someone opened the game within this time |
| `PYTH_PRO_KEY` | — | Pyth Pro API key: enables the ETH, HYPE and DOGE patients and settles from Pyth Pro history when the on-chain account has moved past the close |
| `LEDGER_GAP_MS` | `400` | Pause between transaction reads for the ranking; lower it with a dedicated RPC |
| `DRY_RUN` | — | `1` to log without sending transactions |
| `READ_ONLY` | — | `1` to only serve the API, next to a live keeper |
| `SPONSOR_PORT` | `8787` (or `PORT`) | Keeper API: `GET /api/markets`, `GET /api/ledger`, `GET /api/prices`, `POST /api/sponsor` |

### Deploying

The frontend is a static Vite build (Vercel) that rewrites `/api/*` to the keeper ([`vercel.json`](vercel.json)). The keeper is one Node process (Railway): set `KEEPER_SECRET`, `RPC_URL`, `ROUND_SECS` and `PYTH_PRO_KEY`. New players get 0.01 SOL for fees and, when the pm-AMM faucet cannot fund them, 50 test USDC from the keeper, which keeps 600 USDC back for seeding rounds.

## What is real and what is simulated

| Real | Simulated |
|---|---|
| Prices: Pyth on-chain accounts (SOL, BTC) and Pyth Pro (ETH, HYPE, DOGE) | The money: test USDC on Solana devnet |
| Markets, bets, claims and settlements on the pm-AMM program | Five demo players run by the team, to show the ranking and rooms with activity; they bet with the same rules and test money as anyone |
| The evidence Memo in every settlement | |
| Ranking, items and rooms, rebuilt from transaction history | |

## What comes next

| Today | Next |
|---|---|
| Devnet, test USDC | Mainnet with real USDC and spending limits per wallet |
| Five patients, 15-minute rounds | Patients and round lengths chosen by a community, more wards |
| Low-poly heads | Full 3D character models |
| Cosmetic items | Items as collectibles a player owns |

## Credits

- [pm-AMM](https://github.com/sparkfun-labs/pm-amm): helpers and burner wallet kit vendored under MIT
- [Pyth Network](https://pyth.network/): on-chain price accounts and Pyth Pro
- [Helius](https://www.helius.dev/): RPC
- [Wallet Standard](https://github.com/wallet-standard/wallet-standard): wallet connection

## Stack

Vite · TypeScript · Three.js · Solana web3.js · Anchor · pm-AMM SDK · Pyth · Node
