/**
 * Ranking + room decor, rebuilt from on-chain history only (no database):
 *   - every transaction that touched a ward round is read once; the fee payer's USDC / YES / NO balance changes
 *     tell what they did (bet = USDC out and tokens in; claim or sell = USDC in);
 *   - a resolved round is a win for a wallet if it bought more tokens of the winning side than of the losing one;
 *   - a Memo "becky:item:<id>" in a transaction of a round the wallet won adds that item to its room, if the item
 *     is one of the three offered for (wallet, round). First pick per round wins.
 * State lives in memory; on restart it is rebuilt from chain.
 */
import { Connection, PublicKey, type ParsedTransactionWithMeta } from "@solana/web3.js";
import { offerFor, nickname, MEMO_PREFIX, ITEM_BY_ID, type Ledger, type LedgerPlayer } from "../src/items";

const MEMO_PROGRAM = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";

export interface LedgerMarket {
  pda: string;
  endTs: number;
  resolved: boolean;
  winningSide: number; // 1 YES, 2 NO
  yesMint: string;
  noMint: string;
}

interface Pos {
  staked: number; received: number; bets: number;
  boughtYes: number; boughtNo: number; netYes: number; netNo: number;
  item?: string;
  memoItems: string[]; // picks seen before we knew the outcome
}

/** Pause between transaction reads; lower it with a dedicated RPC (Helius etc.). */
const GAP_MS = Number(process.env.LEDGER_GAP_MS ?? 400);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function createLedger(rpcUrl: string, opts: { keeper: string; usdcMint: string; log: (...a: unknown[]) => void }) {
  // Own connection without web3.js' built-in 429 retries: we back off ourselves and keep the keeper's RPC budget.
  const conn = new Connection(rpcUrl, { commitment: "confirmed", disableRetryOnRateLimit: true });
  const seen = new Set<string>();
  const newest = new Map<string, string>(); // market -> newest processed signature
  const lastScan = new Map<string, number>();
  const pos = new Map<string, Map<string, Pos>>(); // market -> wallet -> position
  let markets: LedgerMarket[] = [];
  /** First full pass after a start: the ranking is incomplete until it ends. */
  let firstPass: { done: number; total: number } | null = { done: 0, total: 0 };
  let snapshot: Ledger = { updatedAt: 0, totals: { players: 0, bets: 0, volume: 0, rounds: 0 }, players: [], syncing: { done: 0, total: 0 } };

  const posOf = (market: string, wallet: string) => {
    let byWallet = pos.get(market);
    if (!byWallet) pos.set(market, (byWallet = new Map()));
    let p = byWallet.get(wallet);
    if (!p) byWallet.set(wallet, (p = { staked: 0, received: 0, bets: 0, boughtYes: 0, boughtNo: 0, netYes: 0, netNo: 0, memoItems: [] }));
    return p;
  };

  function apply(m: LedgerMarket, tx: ParsedTransactionWithMeta) {
    if (!tx.meta || tx.meta.err) return;
    const payer = tx.transaction.message.accountKeys[0].pubkey.toBase58();
    if (payer === opts.keeper) return;
    const delta = (mint: string) => {
      const sum = (list: typeof tx.meta.preTokenBalances) =>
        (list ?? []).filter((b) => b.owner === payer && b.mint === mint).reduce((s, b) => s + Number(b.uiTokenAmount.uiAmount ?? 0), 0);
      return sum(tx.meta!.postTokenBalances) - sum(tx.meta!.preTokenBalances);
    };
    const usdc = delta(opts.usdcMint), yes = delta(m.yesMint), no = delta(m.noMint);
    const p = posOf(m.pda, payer);
    if (usdc < 0 && (yes > 0 || no > 0)) { p.staked -= usdc; p.bets++; }
    else if (usdc > 0) p.received += usdc;
    if (yes > 0) p.boughtYes += yes;
    if (no > 0 && usdc < 0) p.boughtNo += no;
    p.netYes += yes; p.netNo += no;

    for (const ix of tx.transaction.message.instructions) {
      if (ix.programId.toBase58() !== MEMO_PROGRAM || !("parsed" in ix)) continue;
      const text = String(ix.parsed);
      if (text.startsWith(MEMO_PREFIX)) p.memoItems.push(text.slice(MEMO_PREFIX.length).trim());
    }
  }

  async function scan(m: LedgerMarket) {
    const sigs: string[] = [];
    let before: string | undefined;
    for (;;) {
      const page = await conn.getSignaturesForAddress(new PublicKey(m.pda), { before, until: newest.get(m.pda), limit: 1000 });
      sigs.push(...page.filter((s) => !s.err && !seen.has(s.signature)).map((s) => s.signature));
      if (page.length < 1000) break;
      before = page[page.length - 1].signature;
    }
    if (!sigs.length) return;
    sigs.reverse(); // oldest first, so the first item pick of a round is the one that sticks
    // One at a time with backoff: public RPCs rate-limit getTransaction hard (batches count per item).
    for (const sig of sigs) {
      for (let wait = 1000; ; wait = Math.min(wait * 2, 30_000)) {
        try {
          const tx = await conn.getParsedTransaction(sig, { maxSupportedTransactionVersion: 0, commitment: "confirmed" });
          if (tx) apply(m, tx);
          seen.add(sig);
          break;
        } catch (e) {
          if (!/429|Too many/i.test(String(e))) throw e;
          await sleep(wait);
        }
      }
      await sleep(GAP_MS);
    }
    newest.set(m.pda, sigs[sigs.length - 1]);
  }

  function rebuild() {
    const players = new Map<string, LedgerPlayer & { lastResults: { endTs: number; won: boolean }[] }>();
    let bets = 0, volume = 0;
    const rounds = new Set<string>();
    for (const m of markets) {
      for (const [wallet, p] of pos.get(m.pda) ?? []) {
        if (p.bets === 0) continue;
        rounds.add(m.pda);
        bets += p.bets; volume += p.staked;
        let pl = players.get(wallet);
        if (!pl) players.set(wallet, (pl = { wallet, nick: nickname(wallet), rounds: 0, wins: 0, losses: 0, staked: 0, pnl: 0, lossStreak: 0, items: [], itemRounds: [], pending: [], lastResults: [] }));
        pl.rounds++;
        pl.staked += p.staked;
        const unclaimed = m.resolved ? (m.winningSide === 1 ? Math.max(0, p.netYes) : m.winningSide === 2 ? Math.max(0, p.netNo) : 0) : 0;
        pl.pnl += p.received + unclaimed - p.staked;
        if (!m.resolved) { pl.pnl += p.staked; continue; } // open round: not counted yet
        const won = m.winningSide === 1 ? p.boughtYes > p.boughtNo : p.boughtNo > p.boughtYes;
        won ? pl.wins++ : pl.losses++;
        pl.lastResults.push({ endTs: m.endTs, won });
        if (won) {
          if (!p.item) {
            const offered = new Set(offerFor(wallet, m.pda).map((i) => i.id));
            p.item = p.memoItems.find((id) => offered.has(id) && ITEM_BY_ID.has(id));
          }
          if (p.item) { pl.items.push(p.item); pl.itemRounds.push(m.pda); }
          else pl.pending.push(m.pda);
        }
      }
    }
    for (const pl of players.values()) {
      pl.lastResults.sort((a, b) => b.endTs - a.endTs);
      pl.lossStreak = pl.lastResults.findIndex((r) => r.won);
      if (pl.lossStreak < 0) pl.lossStreak = pl.lastResults.length;
      pl.pnl = Math.round(pl.pnl * 100) / 100;
      pl.staked = Math.round(pl.staked * 100) / 100;
    }
    const list = [...players.values()].map(({ lastResults, ...pl }) => pl).sort((a, b) => b.pnl - a.pnl || b.wins - a.wins);
    snapshot = {
      updatedAt: Math.floor(Date.now() / 1000),
      totals: { players: list.length, bets, volume: Math.round(volume * 100) / 100, rounds: rounds.size },
      players: list,
      ...(firstPass ? { syncing: { ...firstPass } } : {}),
    };
  }

  /** Scan rounds that may have new activity: recent ones every pass, old ones every 2 minutes. */
  async function sync() {
    const now = Date.now() / 1000;
    // newest rounds first, so recent players show up within seconds of a restart
    const order = [...markets].sort((a, b) => b.endTs - a.endTs);
    if (firstPass) firstPass.total = order.length;
    for (const m of order) {
      const recent = m.endTs > now - 6 * 3600;
      if (!recent && now - (lastScan.get(m.pda) ?? 0) < 120) continue;
      try { await scan(m); lastScan.set(m.pda, now); }
      catch (e) { opts.log("ledger scan", m.pda, String(e).slice(0, 120)); await sleep(2000); }
      if (firstPass) firstPass.done++;
      rebuild(); // publish progress while the first full scan is still running
    }
    firstPass = null;
    rebuild();
  }

  return {
    setMarkets(list: LedgerMarket[]) { markets = list; },
    get snapshot() { return snapshot; },
    async run(everyMs = 30_000) {
      for (;;) {
        if (markets.length) await sync().catch((e) => opts.log("ledger", e));
        await sleep(everyMs);
      }
    },
  };
}
