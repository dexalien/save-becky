/**
 * Resolve a round the keeper held because it missed the closing price.
 * The evidence comes from a source you name (for example the Pyth price chart at the close) and is written
 * in the Memo of the resolution transaction, flagged as a manual resolution.
 *
 *   npm run resolve-held                                     # list held rounds
 *   npm run resolve-held -- <market> <price> <publishTime> "<source>"
 *
 * Env: KEEPER_KEYPAIR, RPC_URL, CLUSTER (same as the keeper), DRY_RUN=1 to only print.
 */
import { createRequire } from "node:module";
import { readFileSync, appendFileSync } from "node:fs";
import { Connection, Keypair, PublicKey, Transaction, TransactionInstruction, ComputeBudgetProgram } from "@solana/web3.js";
import { withdrawSeed, claimSeed } from "./recycle-lib";

const require = createRequire(import.meta.url);
const { AnchorProvider, Wallet } = require("@anchor-lang/core");
const { PmAmmClient, decodeName } = require("@pm-amm/sdk");

const CLUSTER = process.env.CLUSTER ?? "devnet";
const RPC_URL = process.env.RPC_URL ?? (CLUSTER === "devnet" ? "https://api.devnet.solana.com" : "https://api.mainnet-beta.solana.com");
const DRY_RUN = process.env.DRY_RUN === "1";
const PROGRAM_ID = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
const USDC_MINT = new PublicKey(CLUSTER === "devnet" ? "3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ" : "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
const MEMO_PROGRAM = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
const NAME_RE = /^(\w+) lives if (\w+) >= \$([\d.]+)$/;

const heldRounds = (): any[] => {
  try { return readFileSync("held.jsonl", "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; }
};

const [market, priceArg, publishArg, source] = process.argv.slice(2);
if (!market) {
  const rows = heldRounds();
  if (!rows.length) console.log("No held rounds.");
  for (const r of rows) console.log(`${r.market}  ${r.name}  closed ${new Date(r.endTs * 1000).toISOString()}  (keeper was ${r.lateBy}s late)`);
  process.exit(0);
}
if (!priceArg || !publishArg || !source) {
  console.error('Usage: resolve-held <market> <price> <publishTime (unix secs)> "<source>"');
  process.exit(1);
}

const keypairPath = process.env.KEEPER_KEYPAIR;
if (!keypairPath && !process.env.KEEPER_SECRET) throw new Error("Set KEEPER_KEYPAIR (path to a keypair JSON file) or KEEPER_SECRET (its contents)");
const keeper = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(process.env.KEEPER_SECRET ?? readFileSync(keypairPath!, "utf8"))));
const conn = new Connection(RPC_URL, "confirmed");
const provider = new AnchorProvider(conn, new Wallet(keeper), { commitment: "confirmed" });
const client = PmAmmClient.fromProvider(provider, PROGRAM_ID, USDC_MINT);

const pda = new PublicKey(market);
const a = await client.fetchMarket(pda);
const name = decodeName(a.name) as string;
const parsed = NAME_RE.exec(name);
if (!parsed) throw new Error(`not a ward market: ${name}`);
if (!a.authority.equals(keeper.publicKey)) throw new Error("this keypair is not the market's authority");
if (a.resolved) throw new Error("already resolved");

const endTs = Number(BigInt(a.endTs.toString()));
const price = Number(priceArg);
const publishTime = Number(publishArg);
if (!Number.isFinite(price) || !Number.isFinite(publishTime)) throw new Error("price and publishTime must be numbers");
if (publishTime < endTs) throw new Error(`publishTime ${publishTime} is before the close ${endTs}`);

const side = price >= Number(parsed[3]) ? "yes" : "no";
const evidence = { market, name, endTs, price, publishTime, side, manual: true, source };
console.log(DRY_RUN ? "DRY RUN" : "RESOLVE", evidence);
if (!DRY_RUN) {
  await withdrawSeed(client, PROGRAM_ID, keeper.publicKey, pda).catch(() => null); // usually already done when held
  const ix = await client.ix.resolveMarket({ signer: keeper.publicKey, market: pda, side });
  const memo = new TransactionInstruction({ programId: MEMO_PROGRAM, keys: [], data: Buffer.from(JSON.stringify({ ...evidence, v: 1 })) });
  const tx = new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 }), ix, memo);
  const sig = await provider.sendAndConfirm(tx, []);
  appendFileSync("resolutions.jsonl", JSON.stringify({ ...evidence, sig }) + "\n");
  console.log("resolved", sig);
  const c = await claimSeed(client, keeper.publicKey, pda).catch(() => null);
  if (c) console.log("seed recovered", c.usdc, "USDC", c.sig);
}
