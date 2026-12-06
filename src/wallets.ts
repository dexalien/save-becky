// Real Solana wallets (Phantom, Solflare, Backpack…) through Wallet Standard, no framework needed.
// The wallet only signs; the app sends through its own devnet RPC.
import { getWallets } from "@wallet-standard/app";
import type { Wallet, WalletAccount } from "@wallet-standard/base";
import { PublicKey, Transaction, VersionedTransaction } from "@solana/web3.js";

const CHAIN = "solana:devnet";
const STORAGE_KEY = "save-becky-wallet";

/** Anchor-compatible signer: what AnchorProvider needs from a wallet. */
export interface Signer {
  publicKey: PublicKey;
  signTransaction<T extends Transaction | VersionedTransaction>(tx: T): Promise<T>;
  signAllTransactions<T extends Transaction | VersionedTransaction>(txs: T[]): Promise<T[]>;
}

export interface ConnectedWallet extends Signer {
  name: string;
  icon: string;
  disconnect(): Promise<void>;
}

type Features = Record<string, any>;

/** Installed wallets that can connect and sign Solana transactions. */
export function listWallets(): Wallet[] {
  return getWallets().get().filter((w) => {
    const f = w.features as Features;
    return f["standard:connect"] && f["solana:signTransaction"] && w.chains.some((c) => c.startsWith("solana:"));
  });
}

/** Wallets register asynchronously after page load. */
export function onWalletsChange(cb: () => void) {
  const api = getWallets();
  const offA = api.on("register", cb);
  const offB = api.on("unregister", cb);
  return () => { offA(); offB(); };
}

export async function connectWallet(w: Wallet, silent = false): Promise<ConnectedWallet> {
  const f = w.features as Features;
  const res = await f["standard:connect"].connect(silent ? { silent: true } : undefined);
  const account: WalletAccount | undefined = res?.accounts?.[0] ?? w.accounts[0];
  if (!account) throw new Error("Wallet returned no account");
  const sign = f["solana:signTransaction"].signTransaction;
  const bytes = (tx: Transaction | VersionedTransaction) =>
    tx instanceof VersionedTransaction ? tx.serialize() : tx.serialize({ requireAllSignatures: false, verifySignatures: false });
  const back = <T extends Transaction | VersionedTransaction>(orig: T, out: Uint8Array) =>
    (orig instanceof VersionedTransaction ? VersionedTransaction.deserialize(out) : Transaction.from(out)) as T;
  localStorage.setItem(STORAGE_KEY, w.name);
  return {
    name: w.name,
    icon: w.icon,
    publicKey: new PublicKey(account.address),
    async signTransaction(tx) {
      const [out] = await sign({ account, transaction: bytes(tx), chain: CHAIN });
      return back(tx, out.signedTransaction);
    },
    async signAllTransactions(txs) {
      const outs = await sign(...txs.map((tx) => ({ account, transaction: bytes(tx), chain: CHAIN })));
      return txs.map((tx, i) => back(tx, outs[i].signedTransaction));
    },
    async disconnect() {
      localStorage.removeItem(STORAGE_KEY);
      await f["standard:disconnect"]?.disconnect().catch(() => {});
    },
  };
}

/** The wallet used last time, reconnected without a popup if the user already approved this site. */
export async function reconnectSaved(): Promise<ConnectedWallet | null> {
  const name = localStorage.getItem(STORAGE_KEY);
  if (!name) return null;
  for (let i = 0; i < 10; i++) {
    const w = listWallets().find((x) => x.name === name);
    if (w) return connectWallet(w, true).catch(() => null);
    await new Promise((r) => setTimeout(r, 200)); // extensions register a moment after load
  }
  return null;
}
