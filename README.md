# Save Becky

A satirical, PS2-style hospital ward on Solana where every patient's heartbeat is a live price feed — and you bet on whether they make it.

- **Becky's pulse is SOL/USD.** Each round asks one question: *will SOL be at or above the line when the round ends?*
- **SAVE BECKY** buys YES, **PULL THE PLUG** buys NO, on a [pm-AMM](https://predict-pm-amm.dev/) prediction market.
- **No one picks the ending.** A keeper opens each round at the live Pyth price and resolves it from the Pyth on-chain price account, attaching the evidence (price + publish time) as a Memo in the resolution transaction.
- **One tap to play.** On devnet every visitor gets a browser wallet funded with test USDC, and the keeper tops it up with a little SOL for fees — no extension, no setup.

## How a round works
1. The keeper reads the live price from Pyth and opens a market: `Becky lives if SOL >= $72.30`, seeded at 50/50, lasting one hour.
2. Players buy SAVE (YES) or PULL THE PLUG (NO). The bedside monitor shows the live price against the line, and its heart rate is the market's survival odds.
3. When the round ends, the keeper reads the first Pyth price published at or after the end time and resolves the market. Winners claim 1 USDC per winning token. The keeper withdraws its seed liquidity just before resolving and redeems it afterwards, so each round's seed is reused.
4. If the keeper missed the close (the price it can read was published more than `MAX_LATE_SECS` after the end), it never resolves with that later price. The round is held for review, the app shows it as *under review*, and it is resolved with `npm run resolve-held` and evidence from another source, which is recorded in the Memo as a manual resolution.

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
  scene.ts        low-poly ward (placeholder geometry; models slot in later)
  monitor.ts      bedside ECG monitor (live price + survival odds)
  subtitles.ts    game-style subtitles and script
  markets.ts      reads ward markets and their odds from the pm-AMM
  player.ts       burner wallet, bets, positions, claims
  pyth.ts         PriceUpdateV2 decoder
  vendor/         pm-AMM helpers and burner kit (MIT, unmodified)
scripts/
  keeper.ts       opens rounds, resolves them from Pyth, serves /api/markets, sponsors devnet gas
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
Environment variables:

| Variable | Default | Meaning |
|---|---|---|
| `CLUSTER` | `devnet` | `devnet` or `mainnet-beta` |
| `RPC_URL` | public endpoint | Solana RPC |
| `ROUND_SECS` | `3600` | round length (program minimum: 300) |
| `SEED_USDC` | `100` | liquidity seeded into each new round |
| `MAX_LATE_SECS` | `60` | latest a closing price may be published after the end and still resolve automatically |
| `DRY_RUN` | — | `1` to log without sending transactions |
| `KEEPER_SECRET` | — | keypair JSON contents instead of a `KEEPER_KEYPAIR` file (for hosts) |
| `SPONSOR_PORT` | `8787` (or `PORT` if set) | keeper API: `GET /api/markets` (ward snapshot) and `POST /api/sponsor` (devnet gas), proxied by the dev server |

## Credits
- [pm-AMM](https://github.com/sparkfun-labs/pm-amm) — helpers and burner wallet kit vendored under MIT
- [Pyth Network](https://pyth.network/) price feeds

## Status
Hackathon build in progress: 3D characters and the meme ward are coming next.
