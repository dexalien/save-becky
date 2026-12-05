// Synthesized monitor sounds (WebAudio): no files, no licenses.
let ctx: AudioContext | null = null;
let muted = localStorage.getItem("save-becky-muted") === "1";
let flat: { osc: OscillatorNode; gain: GainNode } | null = null;

/** Browsers only allow audio after a user gesture: call from a click handler. */
export function unlockAudio() {
  ctx ??= new AudioContext();
  if (ctx.state === "suspended") ctx.resume();
}

export const isMuted = () => muted;
export function toggleMute() {
  muted = !muted;
  localStorage.setItem("save-becky-muted", muted ? "1" : "0");
  if (muted) stopFlatline();
  return muted;
}

function tone(freq: number, secs: number, vol = 0.06, type: OscillatorType = "sine", delay = 0) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0, t0);
  gain.gain.linearRampToValueAtTime(vol, t0 + 0.01);
  gain.gain.setValueAtTime(vol, t0 + secs - 0.02);
  gain.gain.linearRampToValueAtTime(0, t0 + secs);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + secs + 0.02);
}

/** One heartbeat blip; higher pitch when the patient is in danger. */
export const beep = (danger: boolean) => tone(danger ? 1320 : 990, 0.09, danger ? 0.07 : 0.045);

export function startFlatline() {
  if (!ctx || muted || flat) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.frequency.value = 990;
  gain.gain.value = 0.05;
  osc.connect(gain).connect(ctx.destination);
  osc.start();
  flat = { osc, gain };
}

export function stopFlatline() {
  if (!flat || !ctx) return;
  flat.gain.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.3);
  flat.osc.stop(ctx.currentTime + 0.35);
  flat = null;
}

/** Little "she made it" arpeggio. */
export function reviveChime() {
  [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.16, 0.05, "square", i * 0.12));
}

/** Menu sounds: start jingle, cursor blip, "not available" buzz. */
export function jingle() {
  [392, 523, 659, 784, 659, 1047].forEach((f, i) => tone(f, i === 5 ? 0.3 : 0.1, 0.045, "square", i * 0.09));
}
export const blip = () => tone(1760, 0.04, 0.03, "square");
export function buzz() {
  tone(110, 0.18, 0.06, "sawtooth");
  tone(104, 0.18, 0.06, "sawtooth", 0.2);
}
