# Save Becky

A satirical, PS2-style hospital ward on Solana where every patient's heartbeat is a live price feed — and you bet on whether they make it.

- **Becky's pulse is SOL/USD.** Each round asks one question: *will SOL be at or above the line when the round ends?*
- **SAVE BECKY** buys YES, **PULL THE PLUG** buys NO, on a [pm-AMM](https://predict-pm-amm.dev/) prediction market.
- **No one picks the ending.** A keeper opens each round at the live Pyth price and resolves it from the Pyth on-chain price account, attaching the evidence (price + publish time) as a Memo in the resolution transaction.
- **One tap to play.** On devnet every visitor gets a browser wallet funded with test USDC, and the keeper tops it up with a little SOL for fees — no extension, no setup. Players who want to keep their rank and room can connect Phantom, Solflare or any Wallet Standard wallet instead.

**Live demo:** https://save-becky.vercel.app (devnet)

## Who it's for
Prediction markets are one of the clearest uses of a blockchain, yet most people bounce off them: order books, share prices, slippage and resolution rules are a lot to take in before a first bet. Save Becky is the first market for someone who has never used one.
- **One question per round:** will the price be at or above the line in 15 minutes? The answer is a heartbeat on a hospital monitor that anyone can read.
- **The odds are the patient's health.** The monitor's heart rate is the market's survival probability, so you watch the market move without reading a chart.
- **No setup:** a funded guest wallet on the first visit, and gas sponsored by the keeper.
- **A reason to come back:** each win lets you add a cosmetic item to your patient's room, a losing streak slowly turns the room into a horror set, and the ranking lets you spy on other players' rooms. All of it is rebuilt from on-chain data.

The same loop works for any asset with a price feed: SOL, BTC, ETH, HYPE and DOGE today, then whatever a community wants to watch together.

## Why Solana
- **15-minute rounds only make sense when transactions cost a fraction of a cent.** Every round costs the keeper an open, a resolution, a seed withdrawal and a claim, and each player pays for a bet and a claim. On Solana that is a rounding error, so a 15-minute market with a 1 USDC bet is viable, and a player can play several rounds in one visit.
- **Fast confirmation keeps it a game:** a bet lands in about a second, so it feels like pressing a button, not submitting a form.
- **The oracle is on the same chain.** Pyth publishes prices to Solana accounts the keeper reads at the close, and the resolution transaction carries that evidence in a Memo, so anyone can check how each round was settled.
- **No backend database:** the ranking, stats and room items come from transaction history. A room item is a Memo signed by the winner's wallet, valid only if that wallet won the round.

## How a round works
1. The keeper reads the live price from Pyth and opens a market: `Becky lives if SOL >= $72.30`, seeded at 50/50, lasting 15 minutes.
2. Players buy SAVE (YES) or PULL THE PLUG (NO). The bedside monitor shows the live price against the line, and its heart rate is the market's survival odds.
3. When the round ends, the keeper reads the first Pyth price published at or after the end time and resolves the market. Winners claim 1 USDC per winning token. The keeper withdraws its seed liquidity just before resolving and redeems it afterwards, so each round's seed is reused.
4. If the keeper missed the close (the price it can read was published more than `MAX_LATE_SECS` after the end), it never resolves with that later price: with `PYTH_PRO_KEY` it takes the exact closing price from Pyth Pro history (also how the ETH, HYPE and DOGE rounds settle), and without it the round is held for review, the app shows it as *under review*, and it is resolved with `npm run resolve-held` and evidence from another source, which is recorded in the Memo as a manual resolution.

## Ranking and rooms
- **Ranking:** the keeper rebuilds every player's record from on-chain history alone. It reads each transaction that touched a ward round, and the fee payer's USDC, SAVE and PLUG balance changes show what they did. A resolved round is a win if the player bought more of the winning side. P&L, wins and losses come from that, with no database. `GET /api/ledger` serves the result.
- **Rooms:** each round you win lets you pick one of three cosmetic items for your patient's room (flowers, a CRT, a console, shades…). The three options are fixed for each wallet and round, so you cannot re-roll them. Your pick is written as a Memo signed by your wallet, in the same transaction as your claim (or in a later one that touches the round). It counts only if that wallet won that round.
- **Losing streaks** never take items away, but the room shows them: flies, then wilted flowers and a flickering light, then a get-well card from Becky. One win cleans it up.
- From the ranking you can spy on anyone's room.

## Why the pm-AMM
Becky's vitals behave like a random walk, which is the case the pm-AMM (Paradigm, 2024) was designed for: liquidity decays as the round approaches expiry, so prices stay meaningful until the last minute instead of being picked off by LPs. Short rounds on a live feed are exactly where a constant-product AMM or an order book would struggle.

## Stack
- **Rendering:** Three.js at 320×240, upscaled with nearest-neighbor, 12 fps, flat shading
- **Markets:** [`@pm-amm/sdk`](https://www.npmjs.com/package/@pm-amm/sdk) for reads, trades, claims and resolution
- **Oracle:** Pyth Solana Receiver `PriceUpdateV2` accounts (SOL/USD, BTC/USD), read directly over RPC
- **Wallet:** devnet burner wallet funded by the pm-AMM faucet
- **Trust:** the app only lists markets created by the keeper's authority, so lookalike markets are ignored
- Vite + TypeScript

## Project layout
```
src/
  main.ts         app wiring: price polling, market polling, betting panel
  menus.ts        title screen and patient select
  portraits.ts    pixel portraits for the select screen
  items.ts        room items, the 3-item offer per wallet and round, nicknames (shared with the keeper)
  decor.ts        low-poly room items and losing-streak effects
  scene.ts        low-poly ward (placeholder geometry; models slot in later)
  monitor.ts      bedside ECG monitor (live price + survival odds)
  subtitles.ts    game-style subtitles and script
  markets.ts      reads ward markets and their odds from the pm-AMM
  player.ts       burner wallet, bets, positions, claims
  pyth.ts         PriceUpdateV2 decoder
  vendor/         pm-AMM helpers and burner kit (MIT, unmodified)
scripts/
  keeper.ts       opens rounds, resolves them from Pyth, serves /api/markets and /api/ledger, sponsors devnet gas
  ledger.ts       rebuilds the ranking and rooms from on-chain transactions
  resolve-held.ts resolves a held round with reviewed evidence
  recycle.ts      sweeps the keeper's seed liquidity back from old rounds
```

## Run locally
```bash
npm install
npm run dev            # http://localhost:3000 (devnet by default)
```

Keeper (opens and resolves rounds):
```bash
KEEPER_KEYPAIR=path/to/keypair.json DRY_RUN=1 npm run keeper
```
While another keeper is live, run a local one with `READ_ONLY=1`: it serves the markets and the ranking without opening, resolving or sponsoring anything. In dev, `?decor=all&streak=3` previews every item and the losing-streak effects.
Environment variables:

| Variable | Default | Meaning |
|---|---|---|
| `CLUSTER` | `devnet` | `devnet` or `mainnet-beta` |
| `RPC_URL` | public endpoint | Solana RPC |
| `ROUND_SECS` | `900` | round length (program minimum: 300) |
| `SEED_USDC` | `100` | liquidity seeded into each new round |
| `MAX_LATE_SECS` | `60` | latest a closing price may be published after the end and still resolve automatically |
| `IDLE_SECS` | `900` | new rounds open only if someone opened the game within this time (each round locks ~0.028 SOL of rent) |
| `PYTH_PRO_KEY` | — | Pyth Pro API key: enables the ETH, HYPE and DOGE patients, and resolves a round from Pyth Pro history when the on-chain account has moved past its close |
| `DRY_RUN` | — | `1` to log without sending transactions |
| `READ_ONLY` | — | `1` to only serve the API (markets + ranking), for local dev next to a live keeper |
| `LEDGER_GAP_MS` | `400` | pause between transaction reads for the ranking; lower it with a dedicated RPC (we run 100 on Helius) |
| `KEEPER_SECRET` | — | keypair JSON contents instead of a `KEEPER_KEYPAIR` file (for hosts) |
| `SPONSOR_PORT` | `8787` (or `PORT` if set) | keeper API: `GET /api/markets` (ward snapshot), `GET /api/ledger` (ranking + rooms), `GET /api/prices` (Pyth Pro prices for ETH, HYPE and DOGE) and `POST /api/sponsor` (devnet gas), proxied by the dev server |

## Credits
- [pm-AMM](https://github.com/sparkfun-labs/pm-amm) — helpers and burner wallet kit vendored under MIT
- [Pyth Network](https://pyth.network/) price feeds: on-chain accounts for SOL and BTC, Pyth Pro for ETH, HYPE, DOGE and closing prices
- [Helius](https://www.helius.dev/) RPC (hackathon perk)
- [Wallet Standard](https://github.com/wallet-standard/wallet-standard) for wallet connection

## Status
Built during the Solana Perps and Prediction Markets hackathon (December 2026). Live on devnet: five patients (Becky/SOL, Sats/BTC and Pepito/ETH in the general ward; Hatty/HYPE and Shibo/DOGE in the alt ward) with 15-minute rounds, the ranking, room items and wallet connection. Next: 3D character models and more wards.
