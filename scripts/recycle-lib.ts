import type { PublicKey } from "@solana/web3.js";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { deriveLpPosition } = require("@pm-amm/sdk");
const BN = require("bn.js");

/**
 * The keeper seeds every round with liquidity. The program only lets an LP withdraw before resolution,
 * so at the close the keeper withdraws its shares first (YES+NO tokens), resolves, then redeems the winning
 * side for USDC. Players are unaffected: every YES/NO pair is fully backed by the market vault.
 */
export async function withdrawSeed(client: any, programId: PublicKey, owner: PublicKey, market: PublicKey, dryRun = false) {
  const pos = await client.accounts.lpPosition.fetchNullable(deriveLpPosition(programId, market, owner));
  const shares = pos ? BigInt(pos.shares.toString()) : 0n;
  if (shares === 0n) return null;
  return dryRun ? "dry-run" : ((await client.send.withdrawLiquidity(market, new BN(shares.toString()))) as string);
}

/** Redeem the keeper's winning tokens (from its withdrawn seed) for USDC. */
export async function claimSeed(client: any, owner: PublicKey, market: PublicKey, dryRun = false) {
  const m = await client.fetchMarket(market);
  if (!m.resolved) return null;
  const winMint = m.winningSide === 1 ? m.yesMint : m.noMint;
  const accts = await client.connection.getParsedTokenAccountsByOwner(owner, { mint: winMint });
  const amount = accts.value.reduce((s: number, a: any) => s + Number(a.account.data.parsed.info.tokenAmount.amount), 0);
  if (amount === 0) return null;
  return { usdc: amount / 1e6, sig: dryRun ? "dry-run" : ((await client.send.claimWinnings(market)) as string) };
}
