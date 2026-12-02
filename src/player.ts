// Player wallet (devnet burner: created in the browser, auto-funded by the pm-AMM faucet) + trades.
import { Connection, PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { loadOrCreateBurner, createBurnerClient, ensureFunded, getBalances, LOW, type Balances } from "./vendor/burner";
import { quoteSwap, minOutput } from "./vendor/pm-amm-helpers";
import type { WardMarket } from "./markets";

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
      const res = await fetch(import.meta.env.VITE_SPONSOR_URL ?? "/api/sponsor", {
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

  async refresh() {
    this.balances = await getBalances(this.conn, this.kp.publicKey);
  }

  async position(m: WardMarket): Promise<Position> {
    const market = new PublicKey(m.pda);
    const bal = async (mint: PublicKey) => {
      const ata = getAssociatedTokenAddressSync(mint, this.kp.publicKey);
      return this.conn.getTokenAccountBalance(ata).then((b) => Number(b.value.uiAmount ?? 0)).catch(() => 0);
    };
    const [yes, no] = await Promise.all([bal(this.client.yesMint(market)), bal(this.client.noMint(market))]);
    return { yes, no };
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
