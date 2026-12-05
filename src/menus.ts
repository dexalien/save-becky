// Game shell: title screen ("PRESS START") and patient select, shown over the ward.
import { PublicKey, type Connection } from "@solana/web3.js";
import { formatTimeRemaining } from "@pm-amm/sdk/math";
import { PATIENTS, type Patient } from "./config";
import { decodePriceUpdate } from "./pyth";
import { fetchWardMarkets, type WardMarket } from "./markets";
import { drawPortrait } from "./portraits";
import { unlockAudio, jingle, blip, buzz } from "./audio";

interface Vitals { price?: number; stale?: boolean; round?: WardMarket }

const fmtPrice = (v: number) =>
  v >= 1000 ? `$${v.toLocaleString("en-US", { maximumFractionDigits: 0 })}` : v >= 1 ? `$${v.toFixed(2)}` : `$${v.toPrecision(3)}`;

export function createMenus(conn: Connection, onEnter: (p: Patient) => void) {
  const title = document.getElementById("title")!;
  const select = document.getElementById("select")!;
  const grid = select.querySelector<HTMLElement>(".cards")!;
  const info = select.querySelector<HTMLElement>(".info")!;
  const vitals = new Map<string, Vitals>();
  let focus = 0;
  let screen: "title" | "select" | "game" = "title";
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
      card.innerHTML = `<span class="ward">${p.ward === "memes" ? "MEME WARD" : "GENERAL WARD"}</span>`;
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
      p.open ? `Pulse = live ${p.symbol} price from Pyth. SAVE if you think it ends above the line.` : `The meme ward opens soon: ${p.symbol} vitals are being wired in.`
    }</small>`;
  }

  async function pollVitals() {
    try {
      const infos = await conn.getMultipleAccountsInfo(PATIENTS.map((p) => new PublicKey(p.pythAccount)));
      const now = Date.now() / 1000;
      infos.forEach((acc, i) => {
        if (!acc) return;
        const px = decodePriceUpdate(acc.data);
        const v = vitals.get(PATIENTS[i].id) ?? {};
        vitals.set(PATIENTS[i].id, { ...v, price: px.price, stale: now - px.publishTime > 600 });
      });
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

  function hideAll() { title.hidden = true; select.hidden = true; }

  function showTitle() {
    screen = "title"; select.hidden = true; title.hidden = false;
    requestAnimationFrame(drawEcg);
  }

  function showSelect() {
    screen = "select"; title.hidden = true; select.hidden = false;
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
  window.addEventListener("keydown", (ev) => {
    if (screen === "title" && (ev.key === "Enter" || ev.key === " ")) { ev.preventDefault(); start(); }
    else if (screen === "select") {
      if (ev.key === "ArrowRight" || ev.key === "ArrowDown") move(1);
      else if (ev.key === "ArrowLeft" || ev.key === "ArrowUp") move(-1);
      else if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); choose(); }
      else if (ev.key === "Escape") showTitle();
    }
  });

  return { showTitle, showSelect };
}
