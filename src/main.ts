import "./polyfills"; // must stay first: web3/anchor need Buffer at import time

import "./style.css";
import { Connection } from "@solana/web3.js";
import { capitalPhi, formatTimeRemaining } from "@pm-amm/sdk/math";
import { RPC_URL, PATIENTS } from "./config";
import { readPythPrice } from "./pyth";
import { fetchWardMarkets, type WardMarket } from "./markets";
import { drawMonitor, type MonitorState } from "./monitor";
import { createWard } from "./scene";
import { say, INTRO, DROPPING, RECOVERING } from "./subtitles";
import { Player, type Position } from "./player";
import { solscanTxUrl, mapAnchorError } from "@pm-amm/sdk";

const conn = new Connection(RPC_URL, "confirmed");
const patient = PATIENTS[0]; // Becky = SOL

const monitorCanvas = document.getElementById("monitor") as HTMLCanvasElement;
const mctx = monitorCanvas.getContext("2d")!;
const ward = createWard(document.getElementById("scene") as HTMLCanvasElement);
ward.setMonitorTexture(monitorCanvas);
ward.start();

const state: MonitorState = {
  label: `${patient.symbol}/USD`,
  history: [],
  strike: null,
  survival: null,
  flatline: false,
  preview: true,
};
let market: WardMarket | null = null;
let previewStrike: number | null = null;

const player = new Player(conn);
let position: Position = { yes: 0, no: 0 };
let stake = 5;
let busy = false;
let lastTx: { label: string; sig: string } | null = null;
let errorMsg = "";
let claimable: { m: WardMarket; amount: number }[] = [];
player.init().then(renderPanel);

async function pollPrice() {
  try {
    const p = await readPythPrice(conn, patient.pythAccount);
    state.history.push(p.price);
    if (state.history.length > 180) state.history.shift();
  } catch (e) {
    console.warn("pyth", e);
  }
  updateOdds();
}

async function pollMarkets() {
  try {
    const all = (await fetchWardMarkets(conn)).filter((m) => m.patient === patient.name);
    const now = Date.now() / 1000;
    market = all.find((m) => !m.resolved && m.endTs > now) ?? all[0] ?? null;
    if (market && player.status === "ready") position = await player.position(market);
    if (player.status === "ready") {
      await player.refresh();
      // Past rounds where the player still holds winning tokens.
      const recent = all.filter((m) => m.resolved).slice(0, 8);
      const found = await Promise.all(recent.map(async (m) => {
        const pos = await player.position(m);
        const amount = m.winningSide === 1 ? pos.yes : m.winningSide === 2 ? pos.no : 0;
        return { m, amount };
      }));
      claimable = found.filter((c) => c.amount > 0);
    }
  } catch (e) {
    console.warn("markets", e);
  }
  updateOdds();
}

let mood: "calm" | "dropping" | "recovering" = "calm";

function updateOdds() {
  const price = state.history[state.history.length - 1];
  if (market) {
    state.preview = false;
    state.strike = market.strike;
    state.survival = market.survival;
    state.flatline = market.resolved && market.winningSide === 2;
  } else if (price != null) {
    // No live market yet: rough preview odds around the first price we saw.
    previewStrike ??= price;
    state.preview = true;
    state.strike = previewStrike;
    state.survival = capitalPhi((price / previewStrike - 1) / 0.006);
    state.flatline = false;
  }
  const s = state.survival ?? 0.5;
  ward.setDistress(state.flatline ? 1 : 1 - s);

  if (s < 0.3 && mood !== "dropping") { mood = "dropping"; say(...DROPPING); }
  else if (s > 0.7 && mood !== "recovering") { mood = "recovering"; say(...RECOVERING); }

  renderPanel();
}

function renderPanel() {
  const el = document.getElementById("market")!;
  const pct = state.survival == null ? "--" : `${Math.round(state.survival * 100)}%`;
  const live = market && !market.resolved && market.endTs > Date.now() / 1000;
  const p = patient.name.toUpperCase();

  let html = market
    ? `<div class="q">${market.name}</div>
       <div class="row"><span>Survival odds</span><b>${pct}</b></div>
       <div class="row"><span>${market.resolved ? "Resolved" : "Ends in"}</span><b>${market.resolved ? (market.winningSide === 1 ? "SHE LIVED" : "FLATLINED") : formatTimeRemaining(market.endTs)}</b></div>`
    : `<div class="q">${patient.name} lives if ${patient.symbol} stays above the line</div>
       <div class="row"><span>Preview odds</span><b>${pct}</b></div>
       <div class="row muted"><span>Next round opening soon</span></div>`;

  html += `<div class="stakes">${[1, 5, 25].map((v) => `<button data-stake="${v}" class="${v === stake ? "on" : ""}">${v} USDC</button>`).join("")}</div>
    <div class="actions">
      <button class="save" data-bet="save" ${live && !busy ? "" : "disabled"}>SAVE ${p}</button>
      <button class="plug" data-bet="plug" ${live && !busy ? "" : "disabled"}>PULL THE PLUG</button>
    </div>`;
  for (const c of claimable)
    html += `<button class="claim" data-claim="${c.m.pda}" ${busy ? "disabled" : ""}>CLAIM ${c.amount.toFixed(2)} USDC · ${c.m.winningSide === 1 ? "SHE LIVED" : "FLATLINED"} @ $${c.m.strike}</button>`;

  html += `<div class="wallet">
      <div class="row"><span>Your bets</span><b>${position.yes.toFixed(2)} SAVE · ${position.no.toFixed(2)} PLUG</b></div>
      <div class="row"><span>Wallet</span><b>${player.status === "funding" ? "funding…" : `${player.balances.usdc.toFixed(2)} USDC`}</b></div>
      <div class="row muted"><span>${player.address.slice(0, 4)}…${player.address.slice(-4)} · devnet test money</span></div>
      ${player.note ? `<div class="row muted"><span>${player.note}</span></div>` : ""}
      ${errorMsg ? `<div class="err">${errorMsg}</div>` : ""}
      ${lastTx ? `<a class="tx" href="${solscanTxUrl(lastTx.sig, "devnet")}" target="_blank" rel="noopener">${lastTx.label} ↗</a>` : ""}
    </div>`;
  el.innerHTML = html;
}

document.getElementById("market")!.addEventListener("click", async (ev) => {
  const t = (ev.target as HTMLElement).closest("button");
  if (!t || t.disabled) return;
  if (t.dataset.stake) { stake = Number(t.dataset.stake); return renderPanel(); }
  if (!market && !t.dataset.claim) return;
  busy = true; errorMsg = ""; renderPanel();
  try {
    if (t.dataset.bet && market) {
      const side = t.dataset.bet as "save" | "plug";
      const r = await player.bet(market, side, stake);
      lastTx = { label: side === "save" ? `Bet ${stake} USDC on SAVE` : `Bet ${stake} USDC on PULL THE PLUG`, sig: r.sig };
      say(side === "save"
        ? { who: "doctor", text: "Somebody believes in her. Adorable." }
        : { who: "nurse", text: "Did you just short the patient?" });
    } else if (t.dataset.claim) {
      const c = claimable.find((x) => x.m.pda === t.dataset.claim);
      if (c) {
        lastTx = { label: `Claimed ${c.amount.toFixed(2)} USDC`, sig: await player.claim(c.m) };
        say({ who: "doctor", text: "Pleasure doing business. Next patient!" });
      }
    }
    await pollMarkets();
  } catch (e) {
    console.error(e);
    const mapped = mapAnchorError(e);
    errorMsg = mapped?.name === "InsufficientBalance"
      ? "Nothing left to claim here (already claimed?)."
      : mapped ? `${mapped.name}: ${mapped.msg ?? ""}` : e instanceof Error ? e.message.slice(0, 140) : "Transaction failed";
    await pollMarkets().catch(() => {});
  } finally {
    busy = false;
    renderPanel();
  }
});

let last = performance.now();
function tick(now: number) {
  drawMonitor(mctx, state, (now - last) / 1000);
  last = now;
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

pollPrice();
pollMarkets();
setInterval(pollPrice, 2500);
setInterval(pollMarkets, 20000);
setTimeout(() => say(...INTRO), 800);
