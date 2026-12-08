import "./polyfills"; // must stay first: web3/anchor need Buffer at import time

import "./style.css";
import { Connection } from "@solana/web3.js";
import { capitalPhi, formatTimeRemaining } from "@pm-amm/sdk/math";
import { solscanTxUrl, mapAnchorError } from "@pm-amm/sdk";
import { RPC_URL, PATIENTS, OPEN_PATIENTS, type Patient, fmtPrice, API_BASE } from "./config";
import { readPythPrice, fetchRelayedPrices } from "./pyth";
import { fetchWardMarkets, fetchLedger, type WardMarket } from "./markets";
import { offerFor, ITEMS, ITEM_BY_ID, type LedgerPlayer } from "./items";
import { drawMonitor, type MonitorState } from "./monitor";
import { createWard } from "./scene";
import { say, hush, intro, dropping, recovering } from "./subtitles";
import { startTutorial, tutorialSeen } from "./tutorial";
import { Player, type Position } from "./player";
import { unlockAudio, beep, startFlatline, stopFlatline, reviveChime, toggleMute, isMuted, jingle } from "./audio";
import { createMenus } from "./menus";
import { listWallets, connectWallet, reconnectSaved, onWalletsChange } from "./wallets";
import { startItemViews, stopItemViews } from "./itemview";

const conn = new Connection(RPC_URL, "confirmed");
let patient: Patient = PATIENTS[0];

const monitorCanvas = document.getElementById("monitor") as HTMLCanvasElement;
const mctx = monitorCanvas.getContext("2d")!;
const ward = createWard(document.getElementById("scene") as HTMLCanvasElement);
ward.setMonitorTexture(monitorCanvas);
ward.setPatient(patient.look, patient.portrait);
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
/** This wallet's line in the on-chain ranking (items, losing streak, rounds won without an item yet). */
let myRoom: LedgerPlayer | undefined;
/** Someone else's room we are spying on from the ranking. */
let visiting: LedgerPlayer | null = null;
/** Wallet chooser open in the panel (several wallets installed). */
let choosingWallet = false;
// Reconnect the wallet used last time (no popup); otherwise play as a guest.
reconnectSaved().then(async (w) => {
  if (w) await player.use(w);
  else await player.init();
  renderPanel();
  refreshRoom();
});
onWalletsChange(() => renderPanel());

const lived = (p: Patient) => (p.pronoun === "she" ? "SHE LIVED" : "HE LIVED");
const patientOf = (m: WardMarket) => PATIENTS.find((p) => p.name === m.patient) ?? patient;

// ---------------------------------------------------------------- polling

async function pollPrice() {
  const p = patient;
  try {
    const px = p.pythAccount
      ? await readPythPrice(conn, p.pythAccount)
      : (await fetchRelayedPrices(API_BASE, p.name))[p.symbol];
    if (p !== patient) return; // switched beds meanwhile
    if (!px) throw new Error(`no price for ${p.symbol}`);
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
  beepsLeft = BEEPS;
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
    say({ who: "doctor", text: `${p.name} pulled through!` }, { who: "mom", text: "Can we go home now?" }, { who: "doctor", text: "Next patient in a few minutes." });
  }
}

// ---------------------------------------------------------------- state → view

/** The monitor beeps a few times on entering a room or at a verdict, then goes quiet (the trace keeps moving). */
const BEEPS = 3;
let beepsLeft = BEEPS;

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
    if (s < 0.3 && mood !== "dropping") { mood = "dropping"; say(...dropping(patient)); }
    else if (s > 0.7 && mood !== "recovering") { mood = "recovering"; say(...recovering(patient)); }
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

/** Live price vs the round's line, big: the one number a player needs. */
function nowBlock(strike: number, resolved: boolean) {
  const price = state.history[state.history.length - 1];
  if (price == null || resolved) return "";
  const fmt = fmtPrice;
  const diff = price - strike;
  const up = diff >= 0;
  return `<div class="now ${up ? "up" : "down"}">
      <div class="now-label">${patient.symbol} NOW</div>
      <div class="now-price">$${fmt(price)}</div>
      <div class="now-diff">${up ? "▲" : "▼"} ${up ? "+" : "−"}$${fmt(Math.abs(diff))} vs line $${fmt(strike)} · ${up ? `${patient.name} lives` : `${patient.name} flatlines`} if it ends here</div>
    </div>`;
}

/** A big "+5 USDC on SAVE" over the room, so a bet feels like a move in a game, not a form. */
function flashBet(side: "save" | "plug", usdc: number, tokens: number) {
  const el = document.createElement("div");
  el.className = `betflash ${side}`;
  el.innerHTML = `${side === "save" ? "SAVE" : "PULL THE PLUG"} · ${usdc} USDC<small>wins ${tokens.toFixed(2)} USDC if ${side === "save" ? `${patient.name} lives` : `${patient.name} flatlines`}</small>`;
  document.getElementById("stage")!.appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

/** Betting closes this long before the end: the last minutes are for watching, not for picking a near-certain side. */
const LOCKDOWN_SECS = 180;

function renderPanel() {
  const el = document.getElementById("market")!;
  const pct = state.survival == null ? "--" : `${Math.round(state.survival * 100)}%`;
  const now = Date.now() / 1000;
  const open = !!market && !market.resolved && market.endTs > now && !verdict;
  const lockdown = open && market!.endTs - now <= LOCKDOWN_SECS;
  const live = open && !lockdown;
  const P = patient.name.toUpperCase();
  // what one USDC returns if that side wins (approximate: the pm-AMM price moves a little with the bet itself)
  const p = state.survival;
  const pays = (q: number | null | undefined) => (q && q > 0.01 && q < 0.99 ? `pays ${(1 / q).toFixed(1)}×` : "");
  const paySave = pays(p), payPlug = pays(p == null ? null : 1 - p);

  let html = market
    ? `${nowBlock(market.strike, market.resolved)}<div class="q">${market.name}</div>
       <div class="row"><span>Survival odds</span><b>${pct}</b></div>
       <div class="row"><span>${statusLine(market)[0]}</span><b>${statusLine(market)[1]}</b></div>`
    : `<div class="q">${patient.name} lives if ${patient.symbol} stays above the line</div>
       <div class="row"><span>Preview odds</span><b>${pct}</b></div>
       <div class="row muted"><span>Next round opening soon</span></div>`;

  html += `<div class="betbar">
    ${lockdown ? `<div class="lockdown">ICU LOCKDOWN · betting closed · verdict in ${formatTimeRemaining(market!.endTs)}</div>`
      : live ? `<div class="barinfo"><span>Survival odds <b>${pct}</b></span><span>betting closes in <b>${formatTimeRemaining(market!.endTs - LOCKDOWN_SECS)}</b></span></div>` : ""}
    <div class="stakes">${[1, 5, 25].map((v) => `<button data-stake="${v}" class="${v === stake ? "on" : ""}">${v} USDC</button>`).join("")}</div>
    <div class="actions">
      <button class="save" data-bet="save" ${live && !busy ? "" : "disabled"}>SAVE ${P}${live && paySave ? `<small>${paySave}</small>` : ""}</button>
      <button class="plug" data-bet="plug" ${live && !busy ? "" : "disabled"}>PULL THE PLUG${live && payPlug ? `<small>${payPlug}</small>` : ""}</button>
    </div>
  </div>`;
  for (const c of claimable)
    html += `<button class="claim" data-claim="${c.m.pda}" ${busy ? "disabled" : ""}>CLAIM ${c.amount.toFixed(2)} USDC · ${c.m.patient} ${c.m.winningSide === 1 ? "lived" : "flatlined"} @ $${c.m.strike}</button>`;

  const claimablePdas = new Set(claimable.map((c) => c.m.pda));
  for (const pda of myRoom?.pending ?? [])
    if (!claimablePdas.has(pda)) html += `<button class="pick" data-pick="${pda}" ${busy ? "disabled" : ""}>🎁 PICK YOUR ITEM · round won</button>`;
  html += `<div class="wallet">
      ${position.yes || position.no
        ? `<div class="row"><span>If ${patient.name} lives</span><b class="${position.yes ? "win" : ""}">you get ${position.yes.toFixed(2)} USDC</b></div>
           <div class="row"><span>If ${patient.name} flatlines</span><b class="${position.no ? "win" : ""}">you get ${position.no.toFixed(2)} USDC</b></div>`
        : `<div class="row"><span>Your bets</span><b>none this round</b></div>`}
      <div class="row"><span>Your room</span><b>${(myRoom?.items ?? []).map((id) => ITEM_BY_ID.get(id)?.icon ?? "").join("") || "empty: win a round"}</b></div>
      <div class="row"><span>Wallet</span><b>${player.status === "funding" ? "funding…" : `${player.balances.usdc.toFixed(2)} USDC`}</b></div>
      ${walletLine()}
      ${player.note ? `<div class="row muted"><span>${player.note}</span></div>` : ""}
      <div class="row muted"><span></span><button class="link" data-help>how to play</button></div>
      ${errorMsg ? `<div class="err">${errorMsg}</div>` : ""}
      ${lastTx ? `<a class="tx" href="${solscanTxUrl(lastTx.sig, "devnet")}" target="_blank" rel="noopener">${lastTx.label} ↗</a>` : ""}
    </div>`;
  el.innerHTML = html;
}

function renderBeds() {
  document.getElementById("beds")!.innerHTML =
    `<button data-wards class="wards" title="Patient select">◀</button>` +
    `<button data-ranking class="wards" title="Ranking">🏆</button>` +
    OPEN_PATIENTS.map((p) => `<button data-bed="${p.id}" class="${p === patient ? "on" : ""}" title="Bed ${PATIENTS.indexOf(p) + 1} · ${p.name}">${p.symbol} <small>${p.name}</small></button>`).join("") +
    `<button data-mute class="mute" title="Sound">${isMuted() ? "🔇" : "🔊"}</button>`;
}

let entered = false;
function enterWard(p: Patient) {
  beepsLeft = BEEPS;
  if (!entered) {
    entered = true;
    patient = p;
    switchPatient(p, true);
    setTimeout(() => say(...intro(patient)), 600);
    if (!tutorialSeen()) setTimeout(() => startTutorial(patient), 1800);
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
  ward.setPatient(p.look, p.portrait);
  renderBeds();
  if (!force) { hush(); say({ who: "nurse", text: `Bed ${PATIENTS.indexOf(p) + 1}: ${p.name}.`, ms: 1400 }, ...intro(p)); }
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
  if (t.dataset.ranking !== undefined) return menus.showRanking();
  const p = PATIENTS.find((x) => x.id === t.dataset.bed);
  if (p) switchPatient(p);
});

document.getElementById("market")!.addEventListener("click", async (ev) => {
  unlockAudio();
  const t = (ev.target as HTMLElement).closest("button");
  if (!t || t.disabled) return;
  if (t.dataset.help !== undefined) return startTutorial(patient);
  if (t.dataset.stake) { stake = Number(t.dataset.stake); return renderPanel(); }
  if (t.dataset.connect !== undefined) return startConnect(t.dataset.connect);
  if (t.dataset.disconnect !== undefined) { await player.wallet?.disconnect(); await switchWallet(null); return; }
  if (!market && !t.dataset.claim && !t.dataset.pick) return;
  busy = true; errorMsg = ""; renderPanel();
  try {
    if (t.dataset.bet && market) {
      const side = t.dataset.bet as "save" | "plug";
      const r = await player.bet(market, side, stake);
      lastTx = { label: side === "save" ? `Bet ${stake} USDC on SAVE` : `Bet ${stake} USDC on PULL THE PLUG`, sig: r.sig };
      hush();
      jingle();
      say(side === "save"
        ? { who: "doctor", text: `${stake} USDC on ${patient.name}. Somebody believes in the patient. Adorable.` }
        : { who: "nurse", text: `${stake} USDC against ${patient.name}? Did you just short the patient?` });
      flashBet(side, stake, r.tokens);
    } else if (t.dataset.claim) {
      const c = claimable.find((x) => x.m.pda === t.dataset.claim);
      if (c) {
        const item = await pickItem(c.m.pda);
        lastTx = { label: `Claimed ${c.amount.toFixed(2)} USDC${item ? ` + ${ITEM_BY_ID.get(item)!.name}` : ""}`, sig: await player.claim(c.m, item ?? undefined) };
        if (item) addToRoom(item, c.m.pda);
        say({ who: "doctor", text: item ? `Nice ${ITEM_BY_ID.get(item)!.name.toLowerCase()}. Very... therapeutic.` : "Pleasure doing business. Next patient!" });
      }
    } else if (t.dataset.pick) {
      const pda = t.dataset.pick;
      const item = await pickItem(pda);
      if (item) {
        lastTx = { label: `Added ${ITEM_BY_ID.get(item)!.name} to your room`, sig: await player.pickItem({ pda }, item) };
        addToRoom(item, pda);
      }
    }
    await pollMarkets();
  } catch (e) {
    console.error(e);
    const mapped = mapAnchorError(e);
    const raw = e instanceof Error ? e.message : String(e);
    errorMsg = player.wallet && /Blockhash not found|simulation failed/i.test(raw) && !mapped
      ? `${player.wallet.name} looks set to Mainnet. Switch it to Devnet (Settings → Developer Settings → Testnet Mode) and try again.`
      : mapped?.name === "InsufficientBalance"
      ? "Nothing left to claim here (already claimed?)."
      : mapped ? `${mapped.name}: ${mapped.msg ?? ""}` : e instanceof Error ? e.message.slice(0, 140) : "Transaction failed";
    await pollMarkets().catch(() => {});
  } finally {
    busy = false;
    renderPanel();
  }
});

// ---------------------------------------------------------------- wallet

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

function walletLine() {
  if (choosingWallet) {
    const ws = listWallets();
    return `<div class="wallets">${ws.length
      ? ws.map((w) => `<button data-connect="${w.name}"><img src="${w.icon}" alt="">${w.name}</button>`).join("")
      : `<span class="muted">No Solana wallet found. Install Phantom or Solflare, or keep playing as a guest.</span>`}
      <button data-connect="" class="muted">cancel</button></div>`;
  }
  if (player.wallet)
    return `<div class="row"><span><img class="wicon" src="${player.wallet.icon}" alt=""> ${player.wallet.name} · ${short(player.address)}</span><button class="link" data-disconnect>disconnect</button></div>
      <div class="row muted"><span>Devnet test money. Set your wallet to Devnet if it shows warnings.</span></div>`;
  return `<div class="row"><span>Guest · ${short(player.address)}</span><button class="link strong" data-connect="?">CONNECT WALLET</button></div>
    <div class="row muted"><span>Play as a guest, or connect Phantom / Solflare to keep your room and rank.</span></div>`;
}

async function startConnect(name: string | undefined) {
  if (name === "") { choosingWallet = false; return renderPanel(); } // cancel
  const ws = listWallets();
  const w = name && name !== "?" ? ws.find((x) => x.name === name) : ws.length === 1 ? ws[0] : undefined;
  if (!w) { choosingWallet = true; return renderPanel(); }
  choosingWallet = false;
  try { await switchWallet(await connectWallet(w)); }
  catch (e) { errorMsg = e instanceof Error ? e.message.slice(0, 120) : "Wallet connection cancelled"; renderPanel(); }
}

async function switchWallet(w: Awaited<ReturnType<typeof connectWallet>> | null) {
  myRoom = undefined;
  claimable = [];
  position = { yes: 0, no: 0 };
  lastTx = null;
  renderPanel();
  await player.use(w);
  say({ who: "nurse", text: w ? `Signed in with ${w.name}. Your room follows your wallet now.` : "Back to the guest pass." });
  await Promise.all([pollMarkets(), refreshRoom()]);
}

// ---------------------------------------------------------------- rooms

// Dev preview: ?decor=all (or ?decor=duck,crt) &streak=3 shows items / losing-streak effects without winning rounds.
const DEV_DECOR = import.meta.env.DEV ? new URLSearchParams(location.search) : null;

function showDecor() {
  const r = visiting ?? myRoom;
  const d = DEV_DECOR?.get("decor");
  if (d != null) return ward.setDecor(d === "all" ? ITEMS.map((i) => i.id) : d.split(","), Number(DEV_DECOR!.get("streak") ?? 0));
  ward.setDecor(r?.items ?? [], r?.lossStreak ?? 0);
}

async function refreshRoom() {
  const led = await fetchLedger();
  if (!led) return;
  const fresh = led.players.find((p) => p.wallet === player.address);
  if (fresh) {
    // keep picks just sent until the keeper has indexed them
    for (const [pda, item] of picked) {
      if (fresh.itemRounds.includes(pda)) picked.delete(pda);
      else { fresh.items.push(item); fresh.itemRounds.push(pda); fresh.lossStreak = 0; }
    }
    savePicks();
    fresh.pending = fresh.pending.filter((pda) => !picked.has(pda));
    myRoom = fresh;
  }
  if (visiting) visiting = led.players.find((p) => p.wallet === visiting!.wallet) ?? visiting;
  showDecor();
  renderPanel();
}

/** round → item just picked, not yet in the keeper's ranking (kept across reloads until it is). */
const PICKS_KEY = "save-becky-picks";
const picked = new Map<string, string>((() => { try { return JSON.parse(localStorage.getItem(PICKS_KEY) ?? "[]"); } catch { return []; } })());
const savePicks = () => localStorage.setItem(PICKS_KEY, JSON.stringify([...picked]));
function addToRoom(item: string, pda: string) {
  picked.set(pda, item);
  savePicks();
  myRoom ??= { wallet: player.address, nick: "", rounds: 0, wins: 0, losses: 0, staked: 0, pnl: 0, lossStreak: 0, items: [], itemRounds: [], pending: [] };
  myRoom.items.push(item);
  myRoom.itemRounds.push(pda);
  myRoom.lossStreak = 0;
  myRoom.pending = myRoom.pending.filter((p) => p !== pda);
  showDecor();
}

/** Three-item menu (fixed per wallet + round). Resolves with the chosen id, or null for "not now". */
function pickItem(pda: string): Promise<string | null> {
  const el = document.getElementById("picker")!;
  const offer = offerFor(player.address, pda);
  el.querySelector(".items")!.innerHTML = offer
    .map((i) => `<button data-item="${i.id}"><canvas class="ic3d" data-item="${i.id}" aria-label="${i.name}"></canvas><b>${i.name}</b><small>${i.blurb}</small></button>`).join("");
  el.hidden = false;
  startItemViews(el);
  reviveChime();
  return new Promise((resolve) => {
    el.onclick = (ev) => {
      const b = (ev.target as HTMLElement).closest<HTMLElement>("button");
      if (!b) return;
      el.hidden = true;
      el.onclick = null;
      stopItemViews();
      resolve(b.dataset.item ?? null);
    };
  });
}

// Dev preview of the item picker: ?picker
if (import.meta.env.DEV && new URLSearchParams(location.search).has("picker")) setTimeout(() => pickItem("dev-preview"), 3000);

function visit(p: LedgerPlayer) {
  visiting = p.wallet === player.address ? null : p;
  if (!entered) enterWard(OPEN_PATIENTS[0]);
  showDecor();
  const el = document.getElementById("visit")!;
  if (!visiting) { el.hidden = true; return; }
  el.innerHTML = `👁 SPYING ON <b>${p.nick}</b>'S ROOM · ${p.wins}-${p.losses} · ${p.pnl >= 0 ? "+" : ""}${p.pnl.toFixed(2)} USDC
    ${p.lossStreak >= 2 ? ` · <span class="down">${p.lossStreak} LOSSES IN A ROW</span>` : ""} <button>BACK TO MY ROOM</button>`;
  el.hidden = false;
  el.querySelector("button")!.onclick = () => { visiting = null; el.hidden = true; showDecor(); };
  setTimeout(() => say({ who: "nurse", text: p.items.length ? `Visiting hours. Don't touch the ${ITEM_BY_ID.get(p.items[p.items.length - 1])!.name.toLowerCase()}.` : "Empty room. Not a single win. Tragic." }), 900);
}

// ---------------------------------------------------------------- loop

let last = performance.now();
function tick(now: number) {
  drawMonitor(mctx, state, (now - last) / 1000, () => { if (beepsLeft > 0) { beepsLeft--; beep((state.survival ?? 0.5) < 0.3); } });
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

showDecor();
refreshRoom();
setInterval(refreshRoom, 20_000);

const menus = createMenus(conn, { onEnter: enterWard, onVisit: visit, me: () => player.address });
menus.showTitle();
