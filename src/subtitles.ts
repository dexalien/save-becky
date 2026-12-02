// Yellow game-style subtitles, one line at a time.
type Line = { who: string; text: string; ms?: number };

const queue: Line[] = [];
let busy = false;

export function say(...lines: Line[]) {
  queue.push(...lines);
  if (!busy) next();
}

function next() {
  const el = document.getElementById("subtitle")!;
  const line = queue.shift();
  if (!line) { busy = false; el.textContent = ""; return; }
  busy = true;
  el.textContent = line.text;
  el.dataset.who = line.who;
  setTimeout(next, line.ms ?? Math.max(1800, line.text.length * 70));
}

// Original lines (placeholder script; to be refined).
export const INTRO: Line[] = [
  { who: "doctor", text: "Relax. I've hooked Becky's heart up to the SOL chart." },
  { who: "mom", text: "Is that... medically approved?" },
  { who: "doctor", text: "It's on-chain. That's better than approved." },
  { who: "nurse", text: "Bets are open, doctor. Save her, or pull the plug?" },
];

export const DROPPING: Line[] = [
  { who: "nurse", text: "Doctor, she's below the line!" },
  { who: "doctor", text: "Somebody buy the dip. Please." },
];

export const RECOVERING: Line[] = [
  { who: "doctor", text: "Green candles! Get her a smoothie." },
  { who: "becky", text: "Pass me my phone. I'm adding to my position." },
];
