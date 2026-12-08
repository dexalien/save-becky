/**
 * Pyth Pro (REST, needs PYTH_PRO_KEY): prices for feeds that have no fresh on-chain account on devnet,
 * and the exact price at a round's close (first price published at or after it).
 * Docs: https://docs.pyth.network/pro/api/rest — GET /{channel}/price?ids=&timestamp=<µs>&mode=before|after
 */
const BASE = "https://pyth.dourolabs.app/v1";
const CHANNEL = "fixed_rate@200ms";
export const PRO_KEY = process.env.PYTH_PRO_KEY ?? "";

export interface ProPrice { id: number; price: number; publishTime: number } // publishTime in seconds

const num = (v: unknown) => (typeof v === "string" ? Number(v) : (v as number));
/** Pyth Pro timestamps are microseconds; tolerate ms or s too. */
const toSec = (v: unknown) => { const n = num(v); return n > 1e14 ? n / 1e6 : n > 1e11 ? n / 1e3 : n; };

function parse(row: any): ProPrice | null {
  const id = num(row.price_feed_id ?? row.priceFeedId);
  const raw = row.price;
  const expo = num(row.exponent);
  if (raw == null || !Number.isFinite(expo)) return null;
  return { id, price: num(raw) * 10 ** expo, publishTime: toSec(row.publish_time ?? row.publishTime ?? row.feed_update_timestamp) };
}

/** Prices of `ids` around `tsSec`: mode "before" = last price at or before it, "after" = first at or after it. */
export async function proPrices(ids: number[], tsSec: number, mode: "before" | "after"): Promise<Map<number, ProPrice>> {
  if (!PRO_KEY) throw new Error("PYTH_PRO_KEY not set");
  const ts = Math.floor(tsSec) * 1_000_000; // whole seconds are aligned to the 200 ms channel
  const url = `${BASE}/${CHANNEL}/price?${ids.map((i) => `ids=${i}`).join("&")}&timestamp=${ts}&mode=${mode}${mode === "after" ? "&lookahead_seconds=600" : ""}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${PRO_KEY}` } });
  if (!res.ok) throw new Error(`Pyth Pro ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const body = await res.json();
  const rows: any[] = Array.isArray(body) ? body : Array.isArray(body?.data) ? body.data : [body];
  const out = new Map<number, ProPrice>();
  for (const r of rows) { const p = parse(r); if (p) out.set(p.id, p); }
  return out;
}

/** Latest prices (a second ago, so the point is always published). */
export const proLatest = (ids: number[]) => proPrices(ids, Date.now() / 1000 - 1, "before");
/** First price published at or after `endTs`: the price that settles a round. */
export const proAtClose = async (id: number, endTs: number) => (await proPrices([id], endTs, "after")).get(id) ?? null;
