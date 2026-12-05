// Player wallet (devnet burner: created in the browser, auto-funded by the pm-AMM faucet) + trades.
import { Connection, PublicKey } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { loadOrCreateBurner, createBurnerClient, ensureFunded, LOW, DEVNET, type Balances } from "./vendor/burner";
import { quoteSwap, minOutput } from "./vendor/pm-amm-helpers";
import type { WardMarket } from "./markets";
import { API_BASE } from "./config";

const STORAGE_KEY = "save-becky-burner";

export interface Position {
  yes: number; // tokens (human units)
  no: number;
}

export class Player {
  readonly kp = loadOrCreateBurner(STORAGE_KEY);
  readonly client;
  balances: Balances = { sol: 0, usdc: 0 };
  status: "funding" | "ready" | "error" = "funding";
  /** mint -> balance (human units), refreshed with ONE RPC call. */
  private tokens = new Map<string, number>();
  note = "";

  constructor(private conn: Connection) {
    this.client = createBurnerClient(conn, this.kp);
  }

  get address() {
    return this.kp.publicKey.toBase58();
  }

  async init() {
    try {
      const { balances, fund } = await ensureFunded(this.conn, this.kp.publicKey);
      this.balances = balances;
      if (balances.sol < LOW.sol) {
        await this.requestGas();
        await this.refresh();
      }
      await this.refresh().catch(() => {});
      this.status = "ready";
      if (this.balances.sol < LOW.sol) this.note = "Waiting for devnet SOL to pay fees";
      else if (balances.usdc < LOW.usdc && fund && !fund.funded) this.note = `Faucet: ${fund.reason}`;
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
      this.conn.getBalance(this.kp.publicKey),
      this.conn.getParsedTokenAccountsByOwner(this.kp.publicKey, { programId: TOKEN_PROGRAM_ID }),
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

  async claim(m: WardMarket) {
    const sig = await this.client.send.claimWinnings(new PublicKey(m.pda));
    await this.refresh();
    return sig;
  }
}
