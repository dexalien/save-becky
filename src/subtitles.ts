// Yellow game-style subtitles, one line at a time.
type Line = { who: string; text: string; ms?: number };

const queue: Line[] = [];
let busy = false;

export function say(...lines: Line[]) {
  queue.push(...lines);
  if (!busy) next();
}

/** Drop queued lines (switching rooms): the new patient's lines start right away. */
export function hush() {
  queue.length = 0;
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

// Original lines, per patient. Every room gets its own intro and its own reactions when the price moves.
type Who = { id: string; name: string; symbol: string; pronoun: "she" | "he" };
const her = (p: Who) => (p.pronoun === "she" ? "her" : "him");
const she = (p: Who) => (p.pronoun === "she" ? "she" : "he");

const INTROS: Record<string, (p: Who) => Line[]> = {
  becky: () => [
    { who: "doctor", text: "Relax. I've hooked Becky's heart up to the SOL chart." },
    { who: "mom", text: "Is that... medically approved?" },
    { who: "doctor", text: "It's on-chain. That's better than approved." },
  ],
  sats: () => [
    { who: "doctor", text: "Patient admitted anonymously. The only ID he had was a BTC chart." },
    { who: "mom", text: "Does he have any family?" },
    { who: "doctor", text: "Twenty-one million cousins. Hard cap." },
  ],
  pepito: () => [
    { who: "doctor", text: "Pepito's heart is on the ETH chart now." },
    { who: "mom", text: "He's been 'about to flip' for years." },
    { who: "doctor", text: "We upgraded him. Twice. Mood still pending." },
  ],
  hatty: () => [
    { who: "doctor", text: "Hatty runs on pure HYPE. Literally, it's on the monitor." },
    { who: "mom", text: "Can someone take the hat off for the scan?" },
    { who: "doctor", text: "Absolutely not. The hat is load-bearing." },
  ],
  shibo: () => [
    { who: "doctor", text: "Shibo's pulse is wired to DOGE." },
    { who: "mom", text: "Such monitor. Very vitals." },
    { who: "doctor", text: "Wow." },
  ],
};

const DROPS: Record<string, string> = {
  becky: "Somebody buy the dip. Please.",
  sats: "Somebody post a laser-eyes selfie. Now!",
  pepito: "More gas! No, the other gas!",
  hatty: "Keep the hat on. Morale is everything.",
  shibo: "Much red. Very concern.",
};

const RECOVERIES: Record<string, (p: Who) => Line[]> = {
  becky: () => [
    { who: "doctor", text: "Green candles! Get her a smoothie." },
    { who: "becky", text: "Pass me my phone. I'm adding to my position." },
  ],
  sats: () => [
    { who: "doctor", text: "Green candles! A halving-level recovery." },
    { who: "sats", text: "Few understand." },
  ],
  pepito: () => [
    { who: "doctor", text: "He's up! Somebody get him a lily pad." },
    { who: "pepito", text: "Ribbit. I mean... ultrasound money." },
  ],
  hatty: () => [
    { who: "doctor", text: "He's back! Nobody touch the hat." },
    { who: "hatty", text: "Told you. The hat stays." },
  ],
  shibo: () => [
    { who: "doctor", text: "Green! Somebody get him a treat." },
    { who: "shibo", text: "Wow. Such alive." },
  ],
};

export const intro = (p: Who): Line[] => [
  ...(INTROS[p.id]?.(p) ?? [{ who: "doctor", text: `${p.name}'s heart is on the ${p.symbol} chart now.` }]),
  { who: "nurse", text: `Bets are open, doctor. Save ${her(p)}, or pull the plug?` },
];

export const dropping = (p: Who): Line[] => [
  { who: "nurse", text: `Doctor, ${she(p)}'s below the line!` },
  { who: "doctor", text: DROPS[p.id] ?? "Somebody buy the dip. Please." },
];

export const recovering = (p: Who): Line[] =>
  RECOVERIES[p.id]?.(p) ?? [{ who: "doctor", text: `Green candles! ${p.name} is back.` }];
