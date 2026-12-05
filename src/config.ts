// Network + on-chain addresses. Same pm-AMM program id on devnet and mainnet.
export const CLUSTER = (import.meta.env?.VITE_CLUSTER ?? "devnet") as "devnet" | "mainnet-beta";

export const RPC_URL: string =
  import.meta.env?.VITE_RPC_URL ??
  (CLUSTER === "devnet" ? "https://api.devnet.solana.com" : "https://api.mainnet-beta.solana.com");

export const PM_AMM_PROGRAM_ID = "GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y";

/** Only markets created by the ward keeper count (anyone can create a market with a lookalike name). */
export const KEEPER_AUTHORITY: string = import.meta.env?.VITE_KEEPER_AUTHORITY ?? "CjyABmcJQEqMjwhiRGoWU5pw7hnY9192VPX2hwZ8vx7f";

/** Keeper API (markets snapshot + devnet gas sponsor). Same origin in dev via the Vite proxy. */
export const API_BASE: string = import.meta.env?.VITE_API_BASE ?? "";

export const USDC_MINT =
  CLUSTER === "devnet"
    ? "3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ" // mock USDC (devnet faucet)
    : "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"; // USDC

/** A patient's vitals are a live Pyth price feed (PriceUpdateV2 account, same address on both clusters). */
export interface Patient {
  id: string;
  name: string;
  symbol: string;
  pythAccount: string;
  pronoun: "she" | "he";
  ward: "general" | "memes";
  /** One line for the patient-select card. */
  bio: string;
  /** Has keeper rounds. Meme patients wait for keeper-posted prices (their on-chain feeds are not kept fresh). */
  open: boolean;
  /** Placeholder look until real models arrive. */
  look: { hair: number; skin: number; gown: number; braids: boolean };
  portrait: "girl" | "hood" | "frog" | "hatdog" | "shiba";
}

export const PATIENTS: Patient[] = [
  { id: "becky", name: "Becky", symbol: "SOL", pythAccount: "7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE",
    pronoun: "she", ward: "general", open: true, portrait: "girl", bio: "Fast heartbeat. Faster mood swings.",
    look: { hair: 0xf3e2a0, skin: 0xf1d2bd, gown: 0x7fc4f0, braids: true } },
  { id: "sats", name: "Sats", symbol: "BTC", pythAccount: "4cSM2e6rvbGQUFiJbqytoVMi5GgghSMr8LwVrT9VPSPo",
    pronoun: "he", ward: "general", open: true, portrait: "hood", bio: "Admitted anonymously. Nobody has seen his face.",
    look: { hair: 0x2b2f36, skin: 0x3a3d44, gown: 0xf7931a, braids: false } },
  { id: "pepito", name: "Pepito", symbol: "PEPE", pythAccount: "3adfGDsTjqC55Mw5MfzpcLpNMKGGPBwc9M8xAYq4VEQe",
    pronoun: "he", ward: "memes", open: false, portrait: "frog", bio: "A very sad frog. Sadder at night.",
    look: { hair: 0x4c9a2a, skin: 0x6fbf3b, gown: 0x3b5bdb, braids: false } },
  { id: "hatty", name: "Hatty", symbol: "WIF", pythAccount: "6B23K3tkb51vLZA14jcEQVCA1pfHptzEHFA93V5dYwbT",
    pronoun: "he", ward: "memes", open: false, portrait: "hatdog", bio: "Refuses to take the hat off. Even for surgery.",
    look: { hair: 0xe86f9a, skin: 0xd9a066, gown: 0x9fd8b0, braids: false } },
  { id: "shibo", name: "Shibo", symbol: "BONK", pythAccount: "DBE3N8uNjhKPRHfANdwGvCZghWXyLPdqdSbEW2XFwBiX",
    pronoun: "he", ward: "memes", open: false, portrait: "shiba", bio: "Very patient. Much IV. Wow.",
    look: { hair: 0xe0902f, skin: 0xf0c27a, gown: 0xf7d046, braids: false } },
];

export const OPEN_PATIENTS = PATIENTS.filter((p) => p.open);

/** Market name format (on-chain, <= 64 bytes): "Becky lives if SOL >= $72.30" */
export const marketName = (p: Patient, strike: number) =>
  `${p.name} lives if ${p.symbol} >= $${strike.toFixed(2)}`;

export const parseMarketName = (name: string) => {
  const m = /^(\w+) lives if (\w+) >= \$([\d.]+)$/.exec(name);
  return m ? { patient: m[1], symbol: m[2], strike: Number(m[3]) } : null;
};
