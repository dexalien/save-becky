import "./polyfills"; // must stay first: web3/anchor need Buffer at import time

import "./style.css";
import { Connection } from "@solana/web3.js";
import { capitalPhi, formatTimeRemaining } from "@pm-amm/sdk/math";
import { solscanTxUrl, mapAnchorError } from "@pm-amm/sdk";
import { RPC_URL, PATIENTS, OPEN_PATIENTS, type Patient } from "./config";
import { readPythPrice } from "./pyth";
import { fetchWardMarkets, type WardMarket } from "./markets";
import { drawMonitor, type MonitorState } from "./monitor";
import { createWard } from "./scene";
import { say, INTRO, DROPPING, RECOVERING } from "./subtitles";
import { Player, type Position } from "./player";
import { unlockAudio, beep, startFlatline, stopFlatline, reviveChime, toggleMute, isMuted } from "./audio";
import { createMenus } from "./menus";

const conn = new Connection(RPC_URL, "confirmed");
let patient: Patient = PATIENTS[0];

const monitorCanvas = document.getElementById("monitor") as HTMLCanvasElement;
const mctx = monitorCanvas.getContext("2d")!;
const ward = createWard(document.getElementById("scene") as HTMLCanvasElement);
ward.setMonitorTexture(monitorCanvas);
ward.setPatient(patient.look);
ward.start();

const state: MonitorState = { label: "", history: [], strike: null, survival: null, flatline: false, preview: true };
let market: WardMarket | null = null;
let previewStrike: number | null = null;

/** Round the player is watching; when it resolves we play the verdict before moving on. */
let watched: string | null = null;
let verdict: { m: WardMarket; until: number } | null = null;

const player = new Player(conn);
let position: Position = { yes: 0, no: 0 };
let stake = 5;
let busy = false;
let lastTx: { label: string; sig: string } | null = null;
let errorMsg = "";
let claimable: { m: WardMarket; amount: number }[] = [];
let mood: "calm" | "dropping" | "recovering" = "calm";
player.init().then(renderPanel);

const lived = (p: Patient) => (p.pronoun === "she" ? "SHE LIVED" : "HE LIVED");
const patientOf = (m: WardMarket) => PATIENTS.find((p) => p.name === m.patient) ?? patient;

// ---------------------------------------------------------------- polling

async function pollPrice() {
  const p = patient;
  try {
    const px = await readPythPrice(conn, p.pythAccount);
    if (p !== patient) return; // switched beds meanwhile
    state.history.push(px.price);
    if (state.history.length > 180) state.history.shift();
  } catch (e) {
    console.warn("pyth", e);
  }
  updateOdds();
}

async function pollMarkets() {
  const p = patient;
  try {
    const all = await fetchWardMarkets(conn);
    if (p !== patient) return;
    const mine = all.filter((m) => m.patient === p.name);
    const now = Date.now() / 1000;
    const prev = watched ? mine.find((m) => m.pda === watched) : undefined;

    if (prev?.resolved && !verdict) {
      showVerdict(prev);
    } else if (verdict && Date.now() > verdict.until) {
      verdict = null;
      watched = null; // verdict played: move on to the next round
      stopFlatline();
    }

    if (verdict) market = verdict.m;
    else if (prev && !prev.resolved && !prev.held && prev.endTs <= now) market = prev; // ended, waiting for the oracle
    else {
      market = mine.find((m) => !m.resolved && m.endTs > now) ?? mine[0] ?? null;
      watched = market && !market.resolved ? market.pda : null;
    }

    if (player.status === "ready") {
      await player.refresh();
      if (market) position = player.position(market);
      claimable = all
        .filter((m) => m.resolved)
        .map((m) => {
          const pos = player.position(m);
          return { m, amount: m.winningSide === 1 ? pos.yes : m.winningSide === 2 ? pos.no : 0 };
        })
        .filter((c) => c.amount > 0);
    }
  } catch (e) {
    console.warn("markets", e);
  }
  updateOdds();
}

/** Poll faster around the end of a round so the verdict lands on time. */
function scheduleMarketPoll() {
  const now = Date.now() / 1000;
  const closing = market && !market.resolved && market.endTs - now < 30;
  const awaiting = market && !market.resolved && !market.held && market.endTs <= now;
  setTimeout(async () => {
    await pollMarkets();
    scheduleMarketPoll();
  }, closing || awaiting || verdict ? 5000 : 15000);
}

// ---------------------------------------------------------------- verdict

function showVerdict(m: WardMarket) {
  verdict = { m, until: Date.now() + 12_000 };
  const p = patientOf(m);
  const died = m.winningSide === 2;
  const el = document.getElementById("verdict")!;
  el.textContent = died ? "FLATLINED" : lived(p);
  el.className = died ? "show dead" : "show alive";
  setTimeout(() => (el.className = ""), 6000);
  if (died) {
    startFlatline();
    say({ who: "nurse", text: "Time of death... next block." }, { who: "doctor", text: "Somebody's PULL THE PLUG position just printed." });
  } else {
    reviveChime();
    say({ who: "doctor", text: `${p.name} pulled through!` }, { who: "mom", text: "Can we go home now?" }, { who: "doctor", text: "New round in one hour." });
  }
}

// ---------------------------------------------------------------- state → view

function updateOdds() {
  const price = state.history[state.history.length - 1];
  const now = Date.now() / 1000;
  if (market) {
    state.preview = false;
    state.strike = market.strike;
    state.survival = market.survival;
    state.flatline = market.resolved && market.winningSide === 2;
  } else if (price != null) {
    previewStrike ??= price;
    state.preview = true;
    state.strike = previewStrike;
    state.survival = capitalPhi((price / previewStrike - 1) / 0.006);
    state.flatline = false;
  }
  const s = state.survival ?? 0.5;
  ward.setDistress(state.flatline ? 1 : 1 - s);

  const liveRound = market && !market.resolved && market.endTs > now;
  if (liveRound && !verdict) {
    if (s < 0.3 && mood !== "dropping") { mood = "dropping"; say(...DROPPING); }
    else if (s > 0.7 && mood !== "recovering") { mood = "recovering"; say(...RECOVERING); }
  }
  renderPanel();
}

function statusLine(m: WardMarket) {
  const now = Date.now() / 1000;
  if (m.resolved) return ["Verdict", m.winningSide === 1 ? lived(patientOf(m)) : "FLATLINED"];
  if (m.held) return ["Status", "UNDER REVIEW"];
  if (m.endTs <= now) return ["Status", "CALLING IT…"];
  return ["Ends in", formatTimeRemaining(m.endTs)];
}

function renderPanel() {
  const el = document.getElementById("market")!;
  const pct = state.survival == null ? "--" : `${Math.round(state.survival * 100)}%`;
  const live = !!market && !market.resolved && market.endTs > Date.now() / 1000 && !verdict;
  const P = patient.name.toUpperCase();

  let html = market
    ? `<div class="q">${market.name}</div>
       <div class="row"><span>Survival odds</span><b>${pct}</b></div>
       <div class="row"><span>${statusLine(market)[0]}</span><b>${statusLine(market)[1]}</b></div>`
    : `<div class="q">${patient.name} lives if ${patient.symbol} stays above the line</div>
       <div class="row"><span>Preview odds</span><b>${pct}</b></div>
       <div class="row muted"><span>Next round opening soon</span></div>`;

  html += `<div class="stakes">${[1, 5, 25].map((v) => `<button data-stake="${v}" class="${v === stake ? "on" : ""}">${v} USDC</button>`).join("")}</div>
    <div class="actions">
      <button class="save" data-bet="save" ${live && !busy ? "" : "disabled"}>SAVE ${P}</button>
      <button class="plug" data-bet="plug" ${live && !busy ? "" : "disabled"}>PULL THE PLUG</button>
    </div>`;
  for (const c of claimable)
    html += `<button class="claim" data-claim="${c.m.pda}" ${busy ? "disabled" : ""}>CLAIM ${c.amount.toFixed(2)} USDC · ${c.m.patient} ${c.m.winningSide === 1 ? "lived" : "flatlined"} @ $${c.m.strike}</button>`;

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

function renderBeds() {
  document.getElementById("beds")!.innerHTML =
    `<button data-wards class="wards" title="Patient select">◀</button>` +
    OPEN_PATIENTS.map((p) => `<button data-bed="${p.id}" class="${p === patient ? "on" : ""}">BED ${PATIENTS.indexOf(p) + 1} · ${p.name.toUpperCase()} <small>${p.symbol}</small></button>`).join("") +
    `<button data-mute class="mute" title="Sound">${isMuted() ? "🔇" : "🔊"}</button>`;
}

let entered = false;
function enterWard(p: Patient) {
  if (!entered) {
    entered = true;
    patient = p;
    switchPatient(p, true);
    setTimeout(() => say(...INTRO), 600);
  } else switchPatient(p);
}

function switchPatient(p: Patient, force = false) {
  if (p === patient && !force) return;
  patient = p;
  state.label = `${p.symbol}/USD`;
  state.history = [];
  state.strike = state.survival = null;
  market = null;
  watched = null;
  verdict = null;
  previewStrike = null;
  mood = "calm";
  position = { yes: 0, no: 0 };
  stopFlatline();
  ward.setPatient(p.look);
  renderBeds();
  say({ who: "nurse", text: `Bed ${PATIENTS.indexOf(p) + 1}: ${p.name}. Vitals on the ${p.symbol} chart.` });
  pollPrice();
  pollMarkets();
}

// ---------------------------------------------------------------- input

document.getElementById("beds")!.addEventListener("click", (ev) => {
  unlockAudio();
  const t = (ev.target as HTMLElement).closest("button");
  if (!t) return;
  if (t.dataset.mute !== undefined) { toggleMute(); return renderBeds(); }
  if (t.dataset.wards !== undefined) return menus.showSelect();
  const p = PATIENTS.find((x) => x.id === t.dataset.bed);
  if (p) switchPatient(p);
});

document.getElementById("market")!.addEventListener("click", async (ev) => {
  unlockAudio();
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
        ? { who: "doctor", text: "Somebody believes in the patient. Adorable." }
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

// ---------------------------------------------------------------- loop

let last = performance.now();
function tick(now: number) {
  drawMonitor(mctx, state, (now - last) / 1000, () => beep((state.survival ?? 0.5) < 0.3));
  last = now;
  requestAnimationFrame(tick);
}

state.label = `${patient.symbol}/USD`;
renderBeds();
requestAnimationFrame(tick);
pollPrice();
pollMarkets().then(scheduleMarketPoll);
setInterval(pollPrice, 4000);
setInterval(renderPanel, 1000); // countdown

const menus = createMenus(conn, enterWard);
menus.showTitle();
