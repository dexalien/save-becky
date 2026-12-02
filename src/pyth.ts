import type { Connection } from "@solana/web3.js";
import { PublicKey } from "@solana/web3.js";

export interface PythPrice {
  price: number;
  conf: number;
  publishTime: number; // unix seconds
}

/**
 * Decode a Pyth Solana Receiver `PriceUpdateV2` account.
 * Layout: disc(8) | write_authority(32) | verification_level(1 or 2) | feed_id(32)
 *         | price i64 | conf u64 | exponent i32 | publish_time i64 | ...
 */
export function decodePriceUpdate(data: Uint8Array): PythPrice {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let o = 8 + 32;
  o += data[o] === 1 ? 1 : 2; // Full = 1 byte, Partial { num_signatures } = 2 bytes
  o += 32; // feed id
  const rawPrice = view.getBigInt64(o, true);
  const rawConf = view.getBigUint64(o + 8, true);
  const expo = view.getInt32(o + 16, true);
  const publishTime = Number(view.getBigInt64(o + 20, true));
  const scale = 10 ** expo;
  return { price: Number(rawPrice) * scale, conf: Number(rawConf) * scale, publishTime };
}

export async function readPythPrice(conn: Connection, account: string): Promise<PythPrice> {
  const info = await conn.getAccountInfo(new PublicKey(account), "confirmed");
  if (!info) throw new Error(`Pyth account not found: ${account}`);
  return decodePriceUpdate(info.data);
}
