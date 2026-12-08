// Bedside ECG monitor. The trace is the live price; HR is the market-implied survival %.
const GREEN = "#3dff8a";
const DIM = "#0d3a22";
const RED = "#ff3b3b";

export interface MonitorState {
  label: string; // e.g. "SOL/USD"
  history: number[]; // recent prices
  strike: number | null;
  survival: number | null; // 0..1
  flatline: boolean;
  preview: boolean; // no live market yet
}

let beatPhase = 0;
const ecg: number[] = new Array(160).fill(0);

/** Classic PQRST blip, t in [0,1). */
function pqrst(t: number): number {
  if (t < 0.08) return Math.sin((t / 0.08) * Math.PI) * 0.12;
  if (t < 0.12) return -0.1;
  if (t < 0.16) return 1;
  if (t < 0.2) return -0.3;
  if (t < 0.34) return Math.sin(((t - 0.2) / 0.14) * Math.PI) * 0.22;
  return 0;
}

export function drawMonitor(ctx: CanvasRenderingContext2D, s: MonitorState, dt: number, onBeat?: () => void) {
  const { width: W, height: H } = ctx.canvas;
  ctx.fillStyle = "#04140b";
  ctx.fillRect(0, 0, W, H);

  // grid
  ctx.strokeStyle = DIM;
  ctx.lineWidth = 1;
  for (let x = 0; x < W; x += 20) { ctx.beginPath(); ctx.moveTo(x + 0.5, 22); ctx.lineTo(x + 0.5, H - 22); ctx.stroke(); }
  for (let y = 22; y < H - 22; y += 20) { ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(W, y + 0.5); ctx.stroke(); }

  ctx.font = "bold 12px monospace";
  ctx.textBaseline = "top";
  ctx.fillStyle = GREEN;
  ctx.fillText(`ECG  ${s.label}`, 8, 5);

  const hr = s.flatline ? 0 : s.survival == null ? null : Math.round(s.survival * 100);
  const hrText = hr == null ? "---" : String(hr).padStart(3, "0");
  ctx.fillStyle = hr != null && hr < 30 ? RED : GREEN;
  ctx.font = "bold 22px monospace";
  ctx.textAlign = "right";
  ctx.fillText(hrText, W - 8, 2);
  ctx.font = "bold 9px monospace";
  ctx.fillText("HR", W - 50, 5);
  ctx.textAlign = "left";

  // price trace (upper band) with strike line
  const top = 30, bandH = (H - 60) * 0.55;
  const h = s.history;
  if (h.length > 1) {
    const lo = Math.min(...h, s.strike ?? Infinity), hi = Math.max(...h, s.strike ?? -Infinity);
    const pad = (hi - lo) * 0.15 || hi * 0.001;
    const yOf = (v: number) => top + bandH - ((v - (lo - pad)) / (hi - lo + 2 * pad)) * bandH;
    if (s.strike != null) {
      ctx.strokeStyle = "#ffd23f";
      ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(0, yOf(s.strike)); ctx.lineTo(W, yOf(s.strike)); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#ffd23f";
      ctx.font = "9px monospace";
      ctx.fillText(`LIVES ABOVE $${fmt(s.strike)}`, 8, yOf(s.strike) - 11);
    }
    ctx.strokeStyle = GREEN;
    ctx.lineWidth = 2;
    ctx.beginPath();
    h.forEach((v, i) => {
      const x = (i / (h.length - 1)) * W;
      i ? ctx.lineTo(x, yOf(v)) : ctx.moveTo(x, yOf(v));
    });
    ctx.stroke();
  }

  // heartbeat strip (lower band): beat rate follows survival odds
  const bpm = s.flatline ? 0 : 36 + (s.survival ?? 0.5) * 48; // calm: 60 bpm at even odds, 84 at best
  const prevPhase = beatPhase;
  beatPhase += (bpm / 60) * dt;
  if (!s.flatline && Math.floor(beatPhase) > Math.floor(prevPhase)) onBeat?.();
  const sample = s.flatline ? 0 : pqrst(beatPhase % 1) * (0.4 + (s.survival ?? 0.5) * 0.6);
  ecg.push(sample);
  ecg.shift();
  const base = H - 32, amp = (H - 60) * 0.35;
  ctx.strokeStyle = s.flatline ? RED : GREEN;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ecg.forEach((v, i) => {
    const x = (i / (ecg.length - 1)) * W;
    i ? ctx.lineTo(x, base - v * amp) : ctx.moveTo(x, base - v * amp);
  });
  ctx.stroke();

  ctx.font = "9px monospace";
  ctx.fillStyle = GREEN;
  const last = h[h.length - 1];
  ctx.fillText(last != null ? `$${fmt(last)}` : "connecting…", 8, H - 16);
  ctx.textAlign = "right";
  ctx.fillText(s.preview ? "PREVIEW · NO MARKET" : "CH1  SYNC  ALARM", W - 8, H - 16);
  ctx.textAlign = "left";
}

const fmt = (v: number) => (v >= 1000 ? v.toLocaleString("en-US", { maximumFractionDigits: 0 }) : v >= 1 ? v.toFixed(2) : v.toPrecision(4));
