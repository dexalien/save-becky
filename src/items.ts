// Room decor: purely cosmetic items a player earns by winning a round.
// Shared by the app (picker + 3D room) and the keeper (validates picks), so no browser or three.js imports here.
//
// The pick is written on-chain in the same transaction as the claim, as a Memo signed by the player:
//   becky:item:<id>
// It only counts if that wallet won that round and the item is one of the three offered for (wallet, round).

export interface Item {
  id: string;
  /** No longer offered or shown; kept in the list so offers for past rounds stay the same. */
  retired?: boolean;
  icon: string;
  name: string;
  blurb: string;
}

export const ITEMS: Item[] = [
  { id: "flowers", icon: "💐", name: "Flowers", blurb: "From someone who shorted you." },
  { id: "crt", icon: "📺", name: "CRT TV", blurb: "Only shows the SOL chart." },
  { id: "console", icon: "🎮", name: "PS2-ish Console", blurb: "Memory card full of losses." },
  { id: "shades", icon: "🕶️", name: "Shades", blurb: "The patient can't see the red candles." },
  { id: "balloon", icon: "🎈", name: "Balloon", blurb: "GET RICH SOON. Helium is a store of value.", retired: true },
  { id: "lava", icon: "🧪", name: "Lava Lamp", blurb: "Up only, then down only." },
  { id: "plant", icon: "🪴", name: "Office Plant", blurb: "Has better hands than you." },
  { id: "poster", icon: "🖼️", name: "HODL Poster", blurb: "Framed, like your bags." },
  { id: "duck", icon: "🦆", name: "Rubber Duck", blurb: "Debugs the oracle." },
  { id: "disco", icon: "🪩", name: "Disco Ball", blurb: "For green candles only." },
  { id: "neon", icon: "💡", name: "GM Neon", blurb: "Says gm, even at 3 a.m." },
  { id: "pizza", icon: "🍕", name: "Pizza Box", blurb: "10,000 BTC, allegedly." },
  { id: "boombox", icon: "📻", name: "Boombox", blurb: "Plays the flatline remix." },
  { id: "trophy", icon: "🏆", name: "Trophy", blurb: "Participation, but on-chain." },
];

/** Items a player can own and see (retired ones are dropped). */
export const ITEM_BY_ID = new Map(ITEMS.filter((i) => !i.retired).map((i) => [i.id, i]));
export const MEMO_PREFIX = "becky:item:";

/** FNV-1a: tiny, deterministic, same result in the browser and in Node. */
function hash(s: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

/** The three items offered to `wallet` for winning `market`: fixed, so re-rolling is impossible. */
export function offerFor(wallet: string, market: string): Item[] {
  const pool = [...ITEMS];
  const out: Item[] = [];
  let h = hash(`${wallet}:${market}`);
  // Draw one extra so a retired item can be skipped; the first three draws are the same as before retiring it.
  for (let i = 0; i < 4; i++) {
    out.push(pool.splice(h % pool.length, 1)[0]);
    h = hash(`${h}`);
  }
  return out.filter((i) => !i.retired).slice(0, 3);
}

/** Stable nickname for a wallet, so the ranking is readable without accounts. */
const ADJ = ["Sleepy", "Nervous", "Lucky", "Rekt", "Based", "Sweaty", "Calm", "Degen", "Shy", "Loud", "Tiny", "Mega"];
const NOUN = ["Intern", "Nurse", "Surgeon", "Medic", "Orderly", "Resident", "Visitor", "Janitor", "Paramedic", "Chemist"];
export function nickname(wallet: string) {
  const h = hash(wallet);
  return `${ADJ[h % ADJ.length]}${NOUN[(h >>> 8) % NOUN.length]}${(h >>> 16) % 100}`;
}

/** One player's line in the ranking, as served by the keeper at GET /api/ledger. */
export interface LedgerPlayer {
  wallet: string;
  nick: string;
  rounds: number;
  wins: number;
  losses: number;
  staked: number;
  pnl: number;
  /** Consecutive losses since the last win: the room looks worse while it lasts. */
  lossStreak: number;
  items: string[];
  /** The round each item was won in (same order as items). */
  itemRounds: string[];
  /** Rounds won whose item is still to be picked (claim not done yet). */
  pending: string[];
}

export interface Ledger {
  updatedAt: number;
  totals: { players: number; bets: number; volume: number; rounds: number };
  players: LedgerPlayer[];
  /** Present while the keeper is still reading the ward's history after a restart. */
  syncing?: { done: number; total: number };
}
