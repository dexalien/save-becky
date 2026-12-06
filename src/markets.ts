import { Connection, PublicKey } from "@solana/web3.js";
import { PmAmmClient, decodeName } from "@pm-amm/sdk";
import { priceFromReserves, i80f48ToNumber } from "@pm-amm/sdk/math";
import { PM_AMM_PROGRAM_ID, USDC_MINT, KEEPER_AUTHORITY, API_BASE, parseMarketName } from "./config";
import type { Ledger } from "./items";

const toNum = (bn: { toString(): string }) => Number(BigInt(bn.toString()));

export interface WardMarket {
  pda: string;
  name: string;
  patient: string;
  symbol: string;
  strike: number;
  endTs: number;
  resolved: boolean;
  winningSide: number; // 1 = YES (lives), 2 = NO
  /** pm-AMM YES price = market-implied probability that the patient survives. */
  survival: number;
  /** The keeper missed the closing price, so the round waits for a reviewed resolution. */
  held?: boolean;
}

export function readOnlyClient(conn: Connection) {
  return PmAmmClient.readOnly(conn, new PublicKey(PM_AMM_PROGRAM_ID), new PublicKey(USDC_MINT));
}

/** Current YES price, rebased to the last accrual (same approach as the pm-AMM reference app). */
function yesPrice(m: any): number {
  if (m.resolved) return m.winningSide === 1 ? 1 : m.winningSide === 2 ? 0 : 0.5;
  const endTs = toNum(m.endTs);
  const lZero = i80f48ToNumber(m.lZero);
  const lEff = lZero * Math.sqrt(Math.max(endTs - toNum(m.lastAccrualTs), 1));
  const x = i80f48ToNumber(m.reserveYes);
  const y = i80f48ToNumber(m.reserveNo);
  if (lEff > 0 && (x > 0 || y > 0)) return priceFromReserves(x, y, lEff);
  return m.initialPriceBps > 0 ? m.initialPriceBps / 10_000 : 0.5;
}

/** All ward markets, newest first: from the keeper's snapshot, or straight from RPC if it is unreachable. */
export async function fetchWardMarkets(conn: Connection): Promise<WardMarket[]> {
  try {
    const res = await fetch(`${API_BASE}/api/markets`);
    if (res.ok) {
      const snap = await res.json();
      if (Date.now() / 1000 - snap.updatedAt < 120) return snap.markets as WardMarket[];
    }
  } catch {
    /* fall back to RPC */
  }
  return fetchWardMarketsRpc(conn);
}

async function fetchWardMarketsRpc(conn: Connection): Promise<WardMarket[]> {
  const all = await readOnlyClient(conn).fetchAllMarkets(443);
  const out: WardMarket[] = [];
  for (const { publicKey, account: m } of all) {
    if (m.authority.toBase58() !== KEEPER_AUTHORITY) continue;
    const name = decodeName(m.name);
    const parsed = parseMarketName(name);
    if (!parsed) continue;
    out.push({
      pda: publicKey.toBase58(),
      name,
      ...parsed,
      endTs: toNum(m.endTs),
      resolved: m.resolved,
      winningSide: m.winningSide,
      survival: yesPrice(m),
    });
  }
  return out.sort((a, b) => b.endTs - a.endTs);
}

/** Ranking + rooms, rebuilt by the keeper from on-chain history (GET /api/ledger). */
export async function fetchLedger(): Promise<Ledger | null> {
  try {
    const res = await fetch(`${API_BASE}/api/ledger`);
    return res.ok ? ((await res.json()) as Ledger) : null;
  } catch {
    return null;
  }
}
