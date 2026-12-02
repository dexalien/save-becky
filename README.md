# Save Becky

A satirical, PS2-style hospital ward on Solana where every patient's heartbeat is a live price feed — and you bet on whether they make it.

- **Becky's pulse is SOL/USD.** Each round asks one question: *will SOL be at or above the line when the round ends?*
- **SAVE BECKY** buys YES, **PULL THE PLUG** buys NO, on a [pm-AMM](https://predict-pm-amm.dev/) prediction market.
- **No one picks the ending.** A keeper opens each round at the live Pyth price and resolves it from the Pyth on-chain price account, attaching the evidence (price + publish time) as a Memo in the resolution transaction.
- **One tap to play.** On devnet every visitor gets a browser wallet funded with test USDC, and the keeper tops it up with a little SOL for fees — no extension, no setup.

## How a round works
1. The keeper reads the live price from Pyth and opens a market: `Becky lives if SOL >= $72.30`, seeded at 50/50, lasting one hour.
2. Players buy SAVE (YES) or PULL THE PLUG (NO). The bedside monitor shows the live price against the line, and its heart rate is the market's survival odds.
3. When the round ends, the keeper reads the first Pyth price published at or after the end time and resolves the market. Winners claim 1 USDC per winning token.

## Why the pm-AMM
Becky's vitals behave like a random walk, which is the case the pm-AMM (Paradigm, 2024) was designed for: liquidity decays as the round approaches expiry, so prices stay meaningful until the last minute instead of being picked off by LPs. Short rounds on a live feed are exactly where a constant-product AMM or an order book would struggle.

## Stack
- **Rendering:** Three.js at 320×240, upscaled with nearest-neighbor, 12 fps, flat shading
- **Markets:** [`@pm-amm/sdk`](https://www.npmjs.com/package/@pm-amm/sdk) for reads, trades, claims and resolution
- **Oracle:** Pyth Solana Receiver `PriceUpdateV2` accounts (SOL/USD, BTC/USD), read directly over RPC
- **Wallet:** devnet burner wallet funded by the pm-AMM faucet
- Vite + TypeScript

## Project layout
```
src/
  main.ts         app wiring: price polling, market polling, betting panel
  scene.ts        low-poly ward (placeholder geometry; models slot in later)
  monitor.ts      bedside ECG monitor (live price + survival odds)
  subtitles.ts    game-style subtitles and script
  markets.ts      reads ward markets and their odds from the pm-AMM
  player.ts       burner wallet, bets, positions, claims
  pyth.ts         PriceUpdateV2 decoder
  vendor/         pm-AMM helpers and burner kit (MIT, unmodified)
scripts/
  keeper.ts       opens rounds, resolves them from Pyth, sponsors devnet gas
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
| `DRY_RUN` | — | `1` to log without sending transactions |
| `SPONSOR_PORT` | `8787` | devnet gas sponsor (`POST /api/sponsor`), proxied by the dev server |

## Credits
- [pm-AMM](https://github.com/sparkfun-labs/pm-amm) — helpers and burner wallet kit vendored under MIT
- [Pyth Network](https://pyth.network/) price feeds

## Status
Hackathon build in progress: 3D characters and the meme ward are coming next.
