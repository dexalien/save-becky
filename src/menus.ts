// Game shell: title screen ("PRESS START") and patient select, shown over the ward.
import { PublicKey, type Connection } from "@solana/web3.js";
import { formatTimeRemaining } from "@pm-amm/sdk/math";
import { PATIENTS, API_BASE, type Patient } from "./config";
import { decodePriceUpdate, fetchRelayedPrices } from "./pyth";
import { fetchWardMarkets, fetchLedger, type WardMarket } from "./markets";
import { ITEM_BY_ID, type LedgerPlayer } from "./items";
import { drawPortrait } from "./portraits";
import { unlockAudio, jingle, blip, buzz } from "./audio";

interface Vitals { price?: number; stale?: boolean; round?: WardMarket }

const fmtPrice = (v: number) =>
  v >= 1000 ? `$${v.toLocaleString("en-US", { maximumFractionDigits: 0 })}` : v >= 1 ? `$${v.toFixed(2)}` : `$${v.toPrecision(3)}`;

export interface MenuHooks {
  onEnter(p: Patient): void;
  /** Spy on someone's room from the ranking. */
  onVisit(p: LedgerPlayer): void;
  /** This browser's wallet, to mark "YOU" in the ranking. */
  me(): string;
}

export function createMenus(conn: Connection, hooks: MenuHooks) {
  const { onEnter } = hooks;
  const title = document.getElementById("title")!;
  const select = document.getElementById("select")!;
  const ranking = document.getElementById("ranking")!;
  let rankRows: LedgerPlayer[] = [];
  const grid = select.querySelector<HTMLElement>(".cards")!;
  const info = select.querySelector<HTMLElement>(".info")!;
  const vitals = new Map<string, Vitals>();
  let focus = 0;
  let screen: "title" | "select" | "ranking" | "game" = "title";
  let pollTimer = 0;

  // ---- title: scrolling ECG behind the logo
  const ecg = title.querySelector<HTMLCanvasElement>("canvas")!;
  const ectx = ecg.getContext("2d")!;
  let t = 0;
  function drawEcg() {
    if (screen !== "title") return;
    const w = (ecg.width = 320), h = (ecg.height = 180);
    ectx.fillStyle = "#020a05"; ectx.fillRect(0, 0, w, h);
    ectx.strokeStyle = "#0f3"; ectx.lineWidth = 2; ectx.beginPath();
    for (let x = 0; x <= w; x++) {
      const k = ((x + t) % 120) / 120;
      const y = k > 0.42 && k < 0.46 ? -38 : k > 0.46 && k < 0.5 ? 26 : k > 0.5 && k < 0.53 ? -8 : Math.sin((x + t) / 9) * 1.5;
      x === 0 ? ectx.moveTo(x, h / 2 + y) : ectx.lineTo(x, h / 2 + y);
    }
    ectx.stroke();
    t += 2;
    requestAnimationFrame(drawEcg);
  }

  // ---- select
  function renderCards() {
    grid.innerHTML = "";
    PATIENTS.forEach((p, i) => {
      const v = vitals.get(p.id) ?? {};
      const card = document.createElement("button");
      card.className = `card ${p.ward}${i === focus ? " focus" : ""}${p.open ? "" : " locked"}`;
      card.dataset.i = String(i);
      const cv = document.createElement("canvas");
      drawPortrait(cv, p, v.round ? 1 - v.round.survival : 0);
      const live = !!v.round && !v.round.resolved && v.round.endTs > Date.now() / 1000;
      const odds = live ? `${Math.round(v.round!.survival * 100)}%` : "--";
      const status = !p.open ? "VISITING HOURS SOON"
        : live ? `ROUND ENDS ${formatTimeRemaining(v.round!.endTs)}`
        : "NEXT ROUND OPENING…";
      card.innerHTML = `<span class="ward">${p.ward === "alts" ? "ALT WARD" : "GENERAL WARD"}</span>`;
      card.append(cv);
      card.insertAdjacentHTML("beforeend", `
        <span class="name">${p.name.toUpperCase()}</span>
        <span class="sym">${p.symbol}/USD</span>
        <span class="vital">${v.price == null ? "…" : v.stale ? "NO SIGNAL" : fmtPrice(v.price)}</span>
        <span class="odds">SURVIVAL <b>${odds}</b></span>
        <span class="status">${status}</span>`);
      grid.append(card);
    });
    const p = PATIENTS[focus];
    info.innerHTML = `<b>${p.name.toUpperCase()}</b> · ${p.bio}<br><small>${
      p.open ? `Pulse = live ${p.symbol} price from Pyth. SAVE if you think it ends above the line.` : `Opening soon: ${p.symbol} vitals are being wired in.`
    }</small>`;
  }

  async function pollVitals() {
    try {
      const onchain = PATIENTS.filter((p) => p.pythAccount);
      const infos = await conn.getMultipleAccountsInfo(onchain.map((p) => new PublicKey(p.pythAccount!)));
      const now = Date.now() / 1000;
      infos.forEach((acc, i) => {
        if (!acc) return;
        const px = decodePriceUpdate(acc.data);
        const v = vitals.get(onchain[i].id) ?? {};
        vitals.set(onchain[i].id, { ...v, price: px.price, stale: now - px.publishTime > 600 });
      });
      const relayed = await fetchRelayedPrices(API_BASE).catch(() => ({} as Record<string, { price: number; publishTime: number }>));
      for (const p of PATIENTS.filter((p) => !p.pythAccount)) {
        const px = relayed[p.symbol];
        if (px) vitals.set(p.id, { ...(vitals.get(p.id) ?? {}), price: px.price, stale: now - px.publishTime > 600 });
      }
    } catch (e) { console.warn("vitals", e); }
    try {
      const markets = await fetchWardMarkets(conn);
      const now = Date.now() / 1000;
      for (const p of PATIENTS) {
        const mine = markets.filter((m) => m.patient === p.name);
        const round = mine.find((m) => !m.resolved && m.endTs > now) ?? mine[0];
        vitals.set(p.id, { ...(vitals.get(p.id) ?? {}), round });
      }
    } catch (e) { console.warn("vitals markets", e); }
    if (screen === "select") renderCards();
  }

  function move(d: number) {
    focus = (focus + d + PATIENTS.length) % PATIENTS.length;
    blip();
    renderCards();
  }

  function choose(i = focus) {
    const p = PATIENTS[i];
    focus = i;
    if (!p.open) {
      buzz();
      renderCards();
      grid.children[i]?.classList.add("nope");
      return;
    }
    jingle();
    hideAll();
    screen = "game";
    clearInterval(pollTimer);
    onEnter(p);
  }

  function hideAll() { title.hidden = true; select.hidden = true; ranking.hidden = true; }

  // ---- ranking: P&L from on-chain history; each row opens that player's room
  const pnl = (v: number) => `<b class="${v >= 0 ? "up" : "down"}">${v >= 0 ? "+" : ""}${v.toFixed(2)}</b>`;
  async function renderRanking() {
    const body = ranking.querySelector("tbody")!;
    const totals = ranking.querySelector<HTMLElement>(".totals")!;
    const led = await fetchLedger();
    if (screen !== "ranking") return;
    if (!led) { totals.textContent = "RANKING OFFLINE · TRY AGAIN SOON"; return; }
    const t = led.totals;
    totals.innerHTML = `<span><b>${t.players}</b> PLAYERS</span><span><b>${t.bets}</b> BETS</span><span><b>${t.volume.toFixed(0)}</b> USDC WAGERED</span><span><b>${t.rounds}</b> ROUNDS PLAYED</span>`;
    rankRows = led.players.slice(0, 50);
    const me = hooks.me();
    body.innerHTML = rankRows.length
      ? rankRows.map((p, i) => `<tr class="${p.wallet === me ? "me" : ""}" data-i="${i}">
          <td>${i + 1}</td>
          <td>${p.nick}${p.wallet === me ? ' <span class="you">YOU</span>' : ""}${p.lossStreak >= 2 ? ` <span class="streak">${p.lossStreak}× L</span>` : ""}</td>
          <td>${p.wins}-${p.losses}</td>
          <td>${pnl(p.pnl)}</td>
          <td class="room">${p.items.map((id) => ITEM_BY_ID.get(id)?.icon ?? "").join("") || "<span class=muted>empty</span>"}</td>
          <td><button data-visit="${i}">SPY 👁</button></td></tr>`).join("")
      : `<tr><td colspan="6" class="muted">${led.syncing ? "Reading the ward's history from the chain…" : "No bets yet. Be the first doctor on call."}</td></tr>`;
    if (led.syncing && rankRows.length)
      body.innerHTML += `<tr><td colspan="6" class="muted">Still reading the ward's history from the chain: ${led.syncing.done}/${led.syncing.total} rounds…</td></tr>`;
  }

  function showRanking() {
    screen = "ranking"; hideAll(); ranking.hidden = false;
    clearInterval(pollTimer);
    renderRanking();
    pollTimer = window.setInterval(renderRanking, 15000);
  }

  function showTitle() {
    screen = "title"; select.hidden = true; ranking.hidden = true; title.hidden = false;
    requestAnimationFrame(drawEcg);
  }

  function showSelect() {
    screen = "select"; hideAll(); select.hidden = false;
    renderCards();
    pollVitals();
    clearInterval(pollTimer);
    pollTimer = window.setInterval(pollVitals, 5000);
  }

  function start() { unlockAudio(); jingle(); showSelect(); }

  title.addEventListener("click", start);
  grid.addEventListener("click", (ev) => {
    unlockAudio();
    const card = (ev.target as HTMLElement).closest<HTMLElement>(".card");
    if (card) choose(Number(card.dataset.i));
  });
  select.querySelector(".back")!.addEventListener("click", () => { blip(); showTitle(); });
  select.querySelector(".to-ranking")!.addEventListener("click", () => { blip(); showRanking(); });
  ranking.querySelector(".back")!.addEventListener("click", () => { blip(); showSelect(); });
  ranking.querySelector("tbody")!.addEventListener("click", (ev) => {
    const row = (ev.target as HTMLElement).closest<HTMLElement>("tr[data-i]");
    const p = row && rankRows[Number(row.dataset.i)];
    if (!p) return;
    jingle(); hideAll(); screen = "game"; clearInterval(pollTimer);
    hooks.onVisit(p);
  });
  window.addEventListener("keydown", (ev) => {
    if (screen === "title" && (ev.key === "Enter" || ev.key === " ")) { ev.preventDefault(); start(); }
    else if (screen === "select") {
      if (ev.key === "ArrowRight" || ev.key === "ArrowDown") move(1);
      else if (ev.key === "ArrowLeft" || ev.key === "ArrowUp") move(-1);
      else if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); choose(); }
      else if (ev.key === "Escape") showTitle();
      else if (ev.key === "r" || ev.key === "R") showRanking();
    } else if (screen === "ranking" && ev.key === "Escape") showSelect();
  });

  return { showTitle, showSelect, showRanking };
}
