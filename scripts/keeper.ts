/**
 * Ward keeper: opens one round per patient and resolves it from Pyth when it ends.
 *   - Strike = live Pyth price when the round opens, seeded at 50/50.
 *   - YES ("lives") wins if the first Pyth price published at/after endTs is >= strike.
 *   - Every resolution carries a Memo with the evidence (price, publish time) and is appended to resolutions.jsonl.
 *   - The Pyth account only holds the latest price, so a round is resolved automatically only if that price was
 *     published within MAX_LATE_SECS of the close. Otherwise (e.g. the keeper was down) the round is held for
 *     review and logged to held.jsonl; resolve it with scripts/resolve-held.ts and evidence from another source.
 *
 * Env: KEEPER_KEYPAIR (path to a JSON keypair) or KEEPER_SECRET (its contents, for hosts), RPC_URL, CLUSTER=devnet|mainnet-beta,
 *      ROUND_SECS (default 900), IDLE_SECS (default 900: no new rounds when nobody has opened the game for that long), SEED_USDC (default 100), MAX_LATE_SECS (default 60), DRY_RUN=1 to only log,
 *      READ_ONLY=1 to only serve the API (markets + ranking) without opening, resolving or sponsoring: for local dev
 *      while the hosted keeper runs.
 */
import { createRequire } from "node:module";
import { readFileSync, appendFileSync } from "node:fs";
import { createServer } from "node:http";
import { Connection, Keypair, PublicKey, Transaction, TransactionInstruction, ComputeBudgetProgram, SystemProgram, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { decodePriceUpdate } from "../src/pyth";
import { withdrawSeed, claimSeed } from "./recycle-lib";
import { createLedger } from "./ledger";

// @anchor-lang/core is CJS; load the SDK's CJS build to avoid the Node ESM named-import issue.
const require = createRequire(import.meta.url);
const { AnchorProvider, Wallet } = require("@anchor-lang/core");
const { PmAmmClient, decodeName } = require("@pm-amm/sdk");
const { priceFromReserves, i80f48ToNumber } = require("@pm-amm/sdk/math");

const CLUSTER = process.env.CLUSTER ?? "devnet";
const RPC_URL = process.env.RPC_URL ?? (CLUSTER === "devnet" ? "https://api.devnet.solana.com" : "https://api.mainnet-beta.solana.com");
const ROUND_SECS = Number(process.env.ROUND_SECS ?? 900);
const SEED_USDC = Number(process.env.SEED_USDC ?? 100);
const READ_ONLY = process.env.READ_ONLY === "1";
const DRY_RUN = process.env.DRY_RUN === "1" || READ_ONLY;
const MAX_LATE_SECS = Number(process.env.MAX_LATE_SECS ?? 60);
const TICK_MS = 15_000;
/** Only open new rounds while someone has the game open: each round locks ~0.028 SOL of rent the program never returns. */
const IDLE_SECS = Number(process.env.IDLE_SECS ?? 900);
let lastVisit = 0;

const PROGRAM_ID = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
const USDC_MINT = new PublicKey(CLUSTER === "devnet" ? "3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ" : "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
const MEMO_PROGRAM = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");

const PATIENTS = [
  { name: "Becky", symbol: "SOL", pyth: "7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE" },
  { name: "Sats", symbol: "BTC", pyth: "4cSM2e6rvbGQUFiJbqytoVMi5GgghSMr8LwVrT9VPSPo" },
];
const NAME_RE = /^(\w+) lives if (\w+) >= \$([\d.]+)$/;

const keypairPath = process.env.KEEPER_KEYPAIR;
if (!keypairPath && !process.env.KEEPER_SECRET) throw new Error("Set KEEPER_KEYPAIR (path to a keypair JSON file) or KEEPER_SECRET (its contents)");
const keeper = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(process.env.KEEPER_SECRET ?? readFileSync(keypairPath!, "utf8"))));
const conn = new Connection(RPC_URL, "confirmed");
const provider = new AnchorProvider(conn, new Wallet(keeper), { commitment: "confirmed" });
const client = PmAmmClient.fromProvider(provider, PROGRAM_ID, USDC_MINT);

const log = (...a: unknown[]) => console.log(new Date().toISOString(), ...a);
const ledger = createLedger(RPC_URL, { keeper: keeper.publicKey.toBase58(), usdcMint: USDC_MINT.toBase58(), log });
const toNum = (bn: { toString(): string }) => Number(BigInt(bn.toString()));

async function pyth(account: string) {
  const info = await conn.getAccountInfo(new PublicKey(account), "confirmed");
  if (!info) throw new Error(`no pyth account ${account}`);
  return decodePriceUpdate(info.data);
}

/** Snapshot served to the app at GET /api/markets so browsers don't hit getProgramAccounts. */
let wardSnapshot: { updatedAt: number; markets: object[] } = { updatedAt: 0, markets: [] };

/** Rounds whose closing price we missed: never resolved automatically. */
const held = new Set<string>(
  (() => { try { return readFileSync("held.jsonl", "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l).market as string); } catch { return []; } })(),
);

/** Milliseconds until the next tick: wake up right after the next close instead of up to 15 s later. */
let nextTickMs = TICK_MS;

function yesPrice(a: any): number {
  if (a.resolved) return a.winningSide === 1 ? 1 : a.winningSide === 2 ? 0 : 0.5;
  const endTs = toNum(a.endTs);
  const lEff = i80f48ToNumber(a.lZero) * Math.sqrt(Math.max(endTs - toNum(a.lastAccrualTs), 1));
  const x = i80f48ToNumber(a.reserveYes), y = i80f48ToNumber(a.reserveNo);
  if (lEff > 0 && (x > 0 || y > 0)) return priceFromReserves(x, y, lEff);
  return a.initialPriceBps > 0 ? a.initialPriceBps / 10_000 : 0.5;
}

async function tick() {
  const now = Math.floor(Date.now() / 1000);
  const mine = (await client.fetchAllMarkets(443))
    .filter((m: any) => m.account.authority.equals(keeper.publicKey))
    .map((m: any) => ({ pda: m.publicKey as PublicKey, a: m.account, name: decodeName(m.account.name) as string }))
    .filter((m: any) => NAME_RE.test(m.name));

  wardSnapshot = {
    updatedAt: now,
    markets: mine
      .map((m: any) => {
        const [, patient, symbol, strike] = NAME_RE.exec(m.name)!;
        return {
          pda: m.pda.toBase58(), name: m.name, patient, symbol, strike: Number(strike),
          endTs: toNum(m.a.endTs), resolved: m.a.resolved, winningSide: m.a.winningSide, survival: yesPrice(m.a),
          held: !m.a.resolved && held.has(m.pda.toBase58()),
        };
      })
      .sort((a: any, b: any) => b.endTs - a.endTs),
  };
  ledger.setMarkets(mine.map((m: any) => ({
    pda: m.pda.toBase58(), endTs: toNum(m.a.endTs), resolved: m.a.resolved, winningSide: m.a.winningSide,
    yesMint: m.a.yesMint.toBase58(), noMint: m.a.noMint.toBase58(),
  })));
  if (READ_ONLY) return;

  const upcoming = mine.filter((m: any) => !m.a.resolved && toNum(m.a.endTs) > now).map((m: any) => toNum(m.a.endTs));
  nextTickMs = upcoming.length ? Math.min(TICK_MS, Math.max(1_000, (Math.min(...upcoming) - now + 1) * 1000)) : TICK_MS;

  for (const p of PATIENTS) {
    const rounds = mine.filter((m: any) => m.name.startsWith(`${p.name} lives if`));

    // 1) resolve expired rounds
    for (const m of rounds.filter((m: any) => !m.a.resolved && toNum(m.a.endTs) <= now && !held.has(m.pda.toBase58()))) {
      const endTs = toNum(m.a.endTs);
      const strike = Number(NAME_RE.exec(m.name)![3]);
      const px = await pyth(p.pyth);
      if (px.publishTime < endTs) {
        log(`waiting for a Pyth update after end`, m.name);
        nextTickMs = 2_000;
        continue;
      }
      const lateBy = px.publishTime - endTs;
      if (lateBy > MAX_LATE_SECS) {
        // The account only keeps the latest price: resolving now would use a price from after the round.
        const record = { market: m.pda.toBase58(), name: m.name, endTs, pythAccount: p.pyth, latestPrice: px.price, latestPublishTime: px.publishTime, lateBy, heldAt: now };
        log("HELD (missed the close, needs review)", record);
        held.add(record.market);
        if (!DRY_RUN) {
          appendFileSync("held.jsonl", JSON.stringify(record) + "\n");
          await withdrawSeed(client, PROGRAM_ID, keeper.publicKey, m.pda).catch((e) => log("withdraw seed failed", String(e)));
        }
        continue;
      }
      const side = px.price >= strike ? "yes" : "no";
      const evidence = { market: m.pda.toBase58(), name: m.name, endTs, pythAccount: p.pyth, price: px.price, publishTime: px.publishTime, lateBy, side };
      log("RESOLVE", evidence);
      if (DRY_RUN) continue;
      // Take the seed out first: the program only allows LP withdrawals before resolution.
      const w = await withdrawSeed(client, PROGRAM_ID, keeper.publicKey, m.pda).catch((e) => { log("withdraw seed failed", String(e)); return null; });
      if (w) log("seed withdrawn", w);
      const ix = await client.ix.resolveMarket({ signer: keeper.publicKey, market: m.pda, side });
      const memo = new TransactionInstruction({ programId: MEMO_PROGRAM, keys: [], data: Buffer.from(JSON.stringify({ ...evidence, v: 1 })) });
      const tx = new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 }), ix, memo);
      const sig = await provider.sendAndConfirm(tx, []);
      appendFileSync("resolutions.jsonl", JSON.stringify({ ...evidence, sig }) + "\n");
      log("resolved", sig);
      const c = await claimSeed(client, keeper.publicKey, m.pda).catch((e) => { log("claim seed failed", String(e)); return null; });
      if (c) log("seed recovered", c.usdc, "USDC", c.sig);
    }

    // 2) open a new round if none is live and someone is playing
    if (!rounds.some((m: any) => !m.a.resolved && toNum(m.a.endTs) > now)) {
      if (now - lastVisit > IDLE_SECS) continue; // nobody around: save the rent
      await ensureSeedFunds();
      const px = await pyth(p.pyth);
      if (now - px.publishTime > 120) { log("stale Pyth price, skip open", p.symbol); continue; }
      const name = `${p.name} lives if ${p.symbol} >= $${px.price.toFixed(2)}`;
      log("OPEN", name, `${ROUND_SECS}s`, `seed ${SEED_USDC} USDC`);
      if (DRY_RUN) continue;
      const res = await client.send.createMarket({ name, durationSecs: ROUND_SECS, initialPriceBps: 5000, depositUsdc: SEED_USDC });
      log("opened", String(res.marketPda), res.signature);
    }
  }
}

// ---- devnet: top the keeper up from the pm-AMM test-USDC faucet when it runs low (at most once an hour)
let lastFaucet = 0;
async function ensureSeedFunds() {
  if (CLUSTER !== "devnet" || DRY_RUN || Date.now() - lastFaucet < 3_600_000) return;
  const accts = await conn.getParsedTokenAccountsByOwner(keeper.publicKey, { mint: USDC_MINT });
  const usdc = accts.value.reduce((s, a: any) => s + a.account.data.parsed.info.tokenAmount.uiAmount, 0);
  if (usdc >= SEED_USDC * 3) return;
  lastFaucet = Date.now();
  const res = await fetch("https://pm-amm-devnet.vercel.app/api/faucet", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet: keeper.publicKey.toBase58() }),
  }).then((r) => r.json()).catch((e) => ({ error: String(e) }));
  log("faucet top-up", usdc, "USDC →", res);
}

// ---- devnet gas sponsor: tops up new player wallets with a little SOL for fees ----
// POST /api/sponsor {"wallet":"<base58>"} → sends SPONSOR_SOL if the wallet has less than half of it.
// Devnet only; one top-up per wallet per 24 h and a global daily cap.
const SPONSOR_PORT = Number(process.env.PORT ?? process.env.SPONSOR_PORT ?? 8787);
const SPONSOR_SOL = 0.01;
const SPONSOR_DAILY_CAP = 300;
const sponsored = new Map<string, number>();
let sponsoredToday = 0;
let sponsorDay = new Date().toDateString();

async function sponsor(wallet: string): Promise<{ status: number; body: object }> {
  if (CLUSTER !== "devnet") return { status: 403, body: { error: "devnet only" } };
  let to: PublicKey;
  try { to = new PublicKey(wallet); } catch { return { status: 400, body: { error: "bad wallet" } }; }
  if (new Date().toDateString() !== sponsorDay) { sponsorDay = new Date().toDateString(); sponsoredToday = 0; }
  const last = sponsored.get(wallet) ?? 0;
  if (Date.now() - last < 86_400_000) return { status: 429, body: { error: "already topped up today" } };
  if (sponsoredToday >= SPONSOR_DAILY_CAP) return { status: 429, body: { error: "daily cap reached" } };
  const bal = await conn.getBalance(to);
  if (bal >= (SPONSOR_SOL / 2) * LAMPORTS_PER_SOL) return { status: 200, body: { ok: true, sol: 0 } };
  const tx = new Transaction().add(SystemProgram.transfer({ fromPubkey: keeper.publicKey, toPubkey: to, lamports: SPONSOR_SOL * LAMPORTS_PER_SOL }));
  const sig = await provider.sendAndConfirm(tx, []);
  sponsored.set(wallet, Date.now());
  sponsoredToday++;
  log("sponsored", wallet, SPONSOR_SOL, "SOL", sig);
  return { status: 200, body: { ok: true, sol: SPONSOR_SOL, signature: sig } };
}

if (!DRY_RUN || READ_ONLY) {
  createServer(async (req, res) => {
    res.setHeader("access-control-allow-origin", "*");
    res.setHeader("access-control-allow-headers", "content-type");
    if (req.method === "OPTIONS") { res.writeHead(204).end(); return; }
    if (req.method === "GET" && req.url?.startsWith("/api/markets")) {
      lastVisit = Math.floor(Date.now() / 1000);
      res.writeHead(200, { "content-type": "application/json", "cache-control": "max-age=5" }).end(JSON.stringify(wardSnapshot));
      return;
    }
    if (req.method === "GET" && req.url?.startsWith("/api/ledger")) {
      res.writeHead(200, { "content-type": "application/json", "cache-control": "max-age=10" }).end(JSON.stringify(ledger.snapshot));
      return;
    }
    if (READ_ONLY) { res.writeHead(404).end(); return; }
    if (req.method !== "POST" || !req.url?.startsWith("/api/sponsor")) { res.writeHead(404).end(); return; }
    let raw = "";
    for await (const chunk of req) { raw += chunk; if (raw.length > 1000) break; }
    try {
      const { status, body } = await sponsor(JSON.parse(raw).wallet);
      res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
    } catch (e) {
      log("sponsor error", e);
      res.writeHead(500, { "content-type": "application/json" }).end(JSON.stringify({ error: "sponsor failed" }));
    }
  }).listen(SPONSOR_PORT, () => log(`gas sponsor on :${SPONSOR_PORT}`));
}

ledger.run();
log(`keeper ${keeper.publicKey.toBase58()} on ${CLUSTER}${READ_ONLY ? " (read only)" : DRY_RUN ? " (dry run)" : ""}, max lateness ${MAX_LATE_SECS}s, ${held.size} held`);
for (;;) {
  try { await tick(); } catch (e) { log("tick error", e); nextTickMs = TICK_MS; }
  await new Promise((r) => setTimeout(r, nextTickMs));
}
