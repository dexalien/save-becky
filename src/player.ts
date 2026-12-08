// Player wallet + trades. Starts as a guest (devnet burner created in the browser); can switch to a real wallet
// (Phantom, Solflare…). Either way the pm-AMM faucet funds it with test USDC and the keeper sponsors a little SOL.
import { Connection, PublicKey, ComputeBudgetProgram, TransactionInstruction, SystemProgram } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync, createAssociatedTokenAccountIdempotentInstruction } from "@solana/spl-token";
import { MEMO_PREFIX } from "./items";
import { AnchorProvider } from "@anchor-lang/core";
import { PmAmmClient } from "@pm-amm/sdk";
import { loadOrCreateBurner, createBurnerClient, ensureFunded, LOW, DEVNET, type Balances } from "./vendor/burner";
import type { ConnectedWallet } from "./wallets";
import { quoteSwap, minOutput } from "./vendor/pm-amm-helpers";
import type { WardMarket } from "./markets";
import { API_BASE } from "./config";

const STORAGE_KEY = "save-becky-burner";
const MEMO_PROGRAM = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");

export interface Position {
  yes: number; // tokens (human units)
  no: number;
}

export class Player {
  private readonly guest = loadOrCreateBurner(STORAGE_KEY);
  /** Connected real wallet, or null while playing as a guest. */
  wallet: ConnectedWallet | null = null;
  client: PmAmmClient;
  balances: Balances = { sol: 0, usdc: 0 };
  status: "funding" | "ready" | "error" = "funding";
  /** mint -> balance (human units), refreshed with ONE RPC call. */
  private tokens = new Map<string, number>();
  note = "";

  constructor(private conn: Connection) {
    this.client = createBurnerClient(conn, this.guest);
  }

  get publicKey(): PublicKey {
    return this.wallet?.publicKey ?? this.guest.publicKey;
  }

  get address() {
    return this.publicKey.toBase58();
  }

  /** Switch to a real wallet (null = back to the guest wallet), then fund and refresh it. */
  async use(wallet: ConnectedWallet | null) {
    this.wallet = wallet;
    this.client = wallet
      ? PmAmmClient.fromProvider(new AnchorProvider(this.conn, wallet, { commitment: "confirmed" }), DEVNET.programId, DEVNET.usdcMint)
      : createBurnerClient(this.conn, this.guest);
    this.status = "funding";
    this.note = "";
    this.tokens.clear();
    this.balances = { sol: 0, usdc: 0 };
    await this.init();
  }

  async init() {
    try {
      const { balances, fund } = await ensureFunded(this.conn, this.publicKey);
      this.balances = balances;
      if (balances.sol < LOW.sol || balances.usdc < LOW.usdc) {
        await this.requestGas(); // SOL for fees, and test USDC when the faucet could not send it
        await this.refresh();
      }
      await this.refresh().catch(() => {});
      this.status = "ready";
      if (this.balances.sol < LOW.sol) this.note = "Waiting for devnet SOL to pay fees";
      else if (this.balances.usdc < LOW.usdc && fund && !fund.funded) this.note = `Faucet: ${fund.reason}`;
    } catch (e) {
      this.status = "error";
      this.note = e instanceof Error ? e.message : String(e);
    }
  }

  /** Devnet only: ask our keeper's gas sponsor for a little SOL to pay fees. */
  private async requestGas() {
    try {
      const res = await fetch(`${API_BASE}/api/sponsor`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ wallet: this.address }),
      });
      const body = await res.json();
      if (body.signature) await this.conn.confirmTransaction(body.signature, "confirmed");
    } catch (e) {
      console.warn("sponsor", e);
    }
  }

  /** One getBalance + one getParsedTokenAccountsByOwner: SOL, USDC and every SAVE/PLUG position. */
  async refresh() {
    const [lamports, accs] = await Promise.all([
      this.conn.getBalance(this.publicKey),
      this.conn.getParsedTokenAccountsByOwner(this.publicKey, { programId: TOKEN_PROGRAM_ID }),
    ]);
    this.tokens.clear();
    for (const a of accs.value) {
      const info = a.account.data.parsed.info;
      this.tokens.set(info.mint, (this.tokens.get(info.mint) ?? 0) + Number(info.tokenAmount.uiAmount ?? 0));
    }
    this.balances = { sol: lamports / 1e9, usdc: this.tokens.get(DEVNET.usdcMint.toBase58()) ?? 0 };
  }

  /** Position from the last refresh() (no RPC call: mints are PDAs derived locally). */
  position(m: WardMarket): Position {
    const market = new PublicKey(m.pda);
    return {
      yes: this.tokens.get(this.client.yesMint(market).toBase58()) ?? 0,
      no: this.tokens.get(this.client.noMint(market).toBase58()) ?? 0,
    };
  }

  /** SAVE = buy YES, PULL THE PLUG = buy NO. `usdc` in human units. */
  async bet(m: WardMarket, side: "save" | "plug", usdc: number) {
    const dir = side === "save" ? "usdcToYes" : "usdcToNo";
    const amountIn = Math.round(usdc * 1_000_000);
    const fresh = await this.client.fetchMarket(new PublicKey(m.pda));
    if (!fresh) throw new Error("market not found");
    const q = quoteSwap(fresh, dir, amountIn);
    const sig = await this.client.send.swap(new PublicKey(m.pda), dir, amountIn, minOutput(q, 150));
    await this.refresh();
    return { sig, tokens: q.out / 1_000_000 };
  }

  /** Claim the winnings; `item` (room decor) is recorded in the same transaction as a Memo signed by this wallet. */
  async claim(m: WardMarket, item?: string) {
    const market = new PublicKey(m.pda);
    const owner = this.publicKey;
    const atas = [this.client.yesMint(market), this.client.noMint(market), DEVNET.usdcMint].map((mint) =>
      createAssociatedTokenAccountIdempotentInstruction(owner, getAssociatedTokenAddressSync(mint, owner), owner, mint));
    const ixs = [
      ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }),
      ...atas,
      await this.client.ix.claimWinnings({ signer: owner, market, collateralMint: DEVNET.usdcMint }),
    ];
    if (item) ixs.push(new TransactionInstruction({ programId: MEMO_PROGRAM, keys: [{ pubkey: owner, isSigner: true, isWritable: false }], data: Buffer.from(MEMO_PREFIX + item) }));
    const sig = await this.client.sendIxs(ixs);
    await this.refresh();
    return sig;
  }

  /** Pick the item for a round already claimed: Memo + a 0-lamport transfer that ties the tx to the round's account. */
  async pickItem(m: { pda: string }, item: string) {
    const owner = this.publicKey;
    return this.client.sendIxs([
      SystemProgram.transfer({ fromPubkey: owner, toPubkey: new PublicKey(m.pda), lamports: 0 }),
      new TransactionInstruction({ programId: MEMO_PROGRAM, keys: [{ pubkey: owner, isSigner: true, isWritable: false }], data: Buffer.from(MEMO_PREFIX + item) }),
    ]);
  }
}
