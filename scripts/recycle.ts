/**
 * Sweep the keeper's seed liquidity back from old rounds:
 *   - ended but unresolved rounds: withdraw its LP shares (only possible before resolution);
 *   - resolved rounds: redeem the winning tokens it holds for USDC.
 * The keeper does both on its own at every close; this is for rounds from before that, or after downtime.
 *
 *   npm run recycle        (DRY_RUN=1 to only print)
 * Env: KEEPER_KEYPAIR or KEEPER_SECRET, RPC_URL, CLUSTER.
 */
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import { withdrawSeed, claimSeed } from "./recycle-lib";

const require = createRequire(import.meta.url);
const { AnchorProvider, Wallet } = require("@anchor-lang/core");
const { PmAmmClient } = require("@pm-amm/sdk");

const CLUSTER = process.env.CLUSTER ?? "devnet";
const RPC_URL = process.env.RPC_URL ?? (CLUSTER === "devnet" ? "https://api.devnet.solana.com" : "https://api.mainnet-beta.solana.com");
const PROGRAM_ID = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
const USDC_MINT = new PublicKey(CLUSTER === "devnet" ? "3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ" : "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
const DRY_RUN = process.env.DRY_RUN === "1";

const keypairPath = process.env.KEEPER_KEYPAIR;
if (!keypairPath && !process.env.KEEPER_SECRET) throw new Error("Set KEEPER_KEYPAIR or KEEPER_SECRET");
const keeper = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(process.env.KEEPER_SECRET ?? readFileSync(keypairPath!, "utf8"))));
const conn = new Connection(RPC_URL, "confirmed");
const client = PmAmmClient.fromProvider(new AnchorProvider(conn, new Wallet(keeper), { commitment: "confirmed" }), PROGRAM_ID, USDC_MINT);

const now = Date.now() / 1000;
const mine = (await client.fetchAllMarkets(443)).filter((m: any) => m.account.authority.equals(keeper.publicKey));
for (const m of mine) {
  const pda = m.publicKey as PublicKey;
  try {
    if (!m.account.resolved && Number(m.account.endTs.toString()) <= now) {
      const w = await withdrawSeed(client, PROGRAM_ID, keeper.publicKey, pda, DRY_RUN);
      if (w) console.log(pda.toBase58(), "withdrawn", w);
    } else if (m.account.resolved) {
      const c = await claimSeed(client, keeper.publicKey, pda, DRY_RUN);
      if (c) console.log(pda.toBase58(), "recovered", c.usdc, "USDC", c.sig);
    }
  } catch (e) {
    console.log(pda.toBase58(), "failed", String(e).slice(0, 120));
  }
}
