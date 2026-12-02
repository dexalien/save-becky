// Network + on-chain addresses. Same pm-AMM program id on devnet and mainnet.
export const CLUSTER = (import.meta.env?.VITE_CLUSTER ?? "devnet") as "devnet" | "mainnet-beta";

export const RPC_URL: string =
  import.meta.env?.VITE_RPC_URL ??
  (CLUSTER === "devnet" ? "https://api.devnet.solana.com" : "https://api.mainnet-beta.solana.com");

export const PM_AMM_PROGRAM_ID = "GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y";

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
}

export const PATIENTS: Patient[] = [
  { id: "becky", name: "Becky", symbol: "SOL", pythAccount: "7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE" },
  { id: "grandpa", name: "Grandpa", symbol: "BTC", pythAccount: "4cSM2e6rvbGQUFiJbqytoVMi5GgghSMr8LwVrT9VPSPo" },
];

/** Market name format (on-chain, <= 64 bytes): "Becky lives if SOL >= $72.30" */
export const marketName = (p: Patient, strike: number) =>
  `${p.name} lives if ${p.symbol} >= $${strike.toFixed(2)}`;

export const parseMarketName = (name: string) => {
  const m = /^(\w+) lives if (\w+) >= \$([\d.]+)$/.exec(name);
  return m ? { patient: m[1], symbol: m[2], strike: Number(m[3]) } : null;
};
