// "How to play": a few labels pointing at the real controls, shown on the first visit to the ward.
// Skippable at any step; the ? button next to the beds replays it.
type Step = { target: () => Element | null; title: string; text: string };
type Who = { name: string; symbol: string };

const SEEN_KEY = "save-becky-tutorial";

const q = (sel: string) => () => document.querySelector(sel);
const rowWith = (label: string) => () =>
  [...document.querySelectorAll("#market .row")].find((r) => r.textContent?.includes(label)) ?? null;

function steps(p: Who): Step[] {
  return [
    { target: q("#monitor"), title: "THE PATIENT", text: `${p.name}'s heartbeat is the live ${p.symbol} price, straight from Pyth. The dashed yellow line is the line ${p.name} has to stay above.` },
    { target: () => document.querySelector("#market .now") ?? document.querySelector("#market .q"), title: "THE LINE", text: `Each round asks one thing: will ${p.symbol} end above the line? Here you see the price right now against it.` },
    { target: () => rowWith("Ends in")() ?? rowWith("Status")() ?? rowWith("Next round")(), title: "THE CLOCK", text: "Rounds last 15 minutes. When the timer hits zero, the closing Pyth price decides: above the line, the patient lives." },
    { target: q("#market .stakes"), title: "YOUR STAKE", text: "Pick how much to bet. It's free devnet test money: you get some automatically." },
    { target: q("#market .actions"), title: "YOUR CALL", text: `SAVE ${p.name.toUpperCase()} if you think it ends above the line, PULL THE PLUG if below. The odds move with every bet.` },
    { target: rowWith("Your room"), title: "YOUR ROOM", text: "Win a round, claim your USDC and pick an item for your room. Lose a few in a row and the room shows it." },
    { target: q("#beds"), title: "THE WARD", text: "Switch beds here (SOL, BTC, ETH, HYPE, DOGE), check the 🏆 ranking, or tap 'how to play' at the bottom of the panel to see this again." },
  ];
}

let el: HTMLElement | null = null;
let timer = 0;

export const tutorialSeen = () => localStorage.getItem(SEEN_KEY) === "1";

export function startTutorial(p: Who) {
  stopTutorial();
  const list = steps(p);
  let i = 0;
  el = document.createElement("div");
  el.id = "tutorial";
  el.innerHTML = `<div class="tut-block"></div><div class="tut-spot"></div><div class="tut-card" role="dialog" aria-label="How to play"></div>`;
  document.body.appendChild(el);
  const spot = el.querySelector<HTMLElement>(".tut-spot")!;
  const card = el.querySelector<HTMLElement>(".tut-card")!;

  const finish = () => { localStorage.setItem(SEEN_KEY, "1"); stopTutorial(); };
  const go = (n: number) => {
    i = n;
    if (i >= list.length) return finish();
    const s = list[i];
    card.innerHTML = `<div class="tut-step">HOW TO PLAY · ${i + 1}/${list.length}</div>
      <div class="tut-title">${s.title}</div><p>${s.text}</p>
      <div class="tut-btns"><button class="tut-skip">skip</button><button class="tut-next">${i === list.length - 1 ? "GOT IT" : "NEXT ▶"}</button></div>`;
    card.querySelector(".tut-skip")!.addEventListener("click", finish);
    card.querySelector(".tut-next")!.addEventListener("click", () => go(i + 1));
    s.target()?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    place();
  };

  // the panel re-renders every few seconds, so the target is looked up again on every frame
  const place = () => {
    if (!el) return;
    const t = list[i]?.target();
    if (!t) { spot.style.display = "none"; card.style.left = "50%"; card.style.top = "50%"; card.style.transform = "translate(-50%,-50%)"; return; }
    const r = t.getBoundingClientRect();
    const pad = 6;
    Object.assign(spot.style, { display: "block", left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px` });
    const cw = card.offsetWidth, ch = card.offsetHeight, vw = innerWidth, vh = innerHeight, gap = 14;
    let x: number, y: number;
    if (r.left - cw - gap > 8) { x = r.left - cw - gap; y = r.top + r.height / 2 - ch / 2; } // left of the target (desktop: the panel is on the right)
    else if (r.bottom + ch + gap < vh - 8) { x = r.left + r.width / 2 - cw / 2; y = r.bottom + gap; } // below
    else { x = r.left + r.width / 2 - cw / 2; y = r.top - ch - gap; } // above
    x = Math.max(8, Math.min(vw - cw - 8, x));
    y = Math.max(8, Math.min(vh - ch - 8, y));
    Object.assign(card.style, { left: `${x}px`, top: `${y}px`, transform: "none" });
  };
  const loop = () => { place(); timer = requestAnimationFrame(loop); };
  el.querySelector(".tut-block")!.addEventListener("click", () => go(i + 1));
  addEventListener("keydown", onKey, true);
  function onKey(e: KeyboardEvent) {
    if (!el) return removeEventListener("keydown", onKey, true);
    if (e.key === "Escape") { e.stopPropagation(); finish(); }
    else if (e.key === "Enter" || e.key === "ArrowRight" || e.key === " ") { e.preventDefault(); e.stopPropagation(); go(i + 1); }
  }
  go(0);
  loop();
}

export function stopTutorial() {
  cancelAnimationFrame(timer);
  el?.remove();
  el = null;
}
