// Tiny pixel-art portraits for the patient-select screen (drawn at 32×32, upscaled with nearest-neighbor).
// Original placeholder characters; real 3D models replace them later.
import type { Patient } from "./config";

type Ctx = CanvasRenderingContext2D;
const px = (c: Ctx, color: string, x: number, y: number, w = 1, h = 1) => { c.fillStyle = color; c.fillRect(x, y, w, h); };
const blob = (c: Ctx, color: string, cx: number, cy: number, rx: number, ry: number) => {
  c.fillStyle = color;
  for (let y = -ry; y <= ry; y++) {
    const half = Math.round(rx * Math.sqrt(1 - (y / ry) ** 2));
    c.fillRect(cx - half, cy + y, half * 2, 1);
  }
};

const DRAW: Record<Patient["portrait"], (c: Ctx, sick: number) => void> = {
  girl(c) {
    blob(c, "#f3e2a0", 16, 14, 10, 10);           // hair
    blob(c, "#f1d2bd", 16, 16, 7, 8);             // face
    px(c, "#f3e2a0", 9, 9, 14, 4);                // fringe
    px(c, "#f3e2a0", 5, 18, 3, 10); px(c, "#f3e2a0", 24, 18, 3, 10); // braids
    px(c, "#222", 13, 16, 2, 2); px(c, "#222", 18, 16, 2, 2);         // eyes
    px(c, "#c96", 15, 21, 3, 1);                  // mouth
    px(c, "#7fc4f0", 8, 26, 16, 6);               // gown
  },
  hood(c) {
    blob(c, "#2b2f36", 16, 16, 11, 13);           // hood
    blob(c, "#0d0f12", 16, 17, 7, 8);             // no face
    px(c, "#f7931a", 14, 15, 4, 4);               // a question mark of light
    px(c, "#0d0f12", 15, 16, 1, 2);
    px(c, "#f7931a", 8, 27, 16, 5);               // gown
  },
  frog(c) {
    blob(c, "#6fbf3b", 16, 19, 12, 9);            // head
    blob(c, "#fff", 10, 11, 4, 4); blob(c, "#fff", 22, 11, 4, 4);     // eyes
    px(c, "#111", 10, 11, 2, 3); px(c, "#111", 22, 11, 2, 3);
    px(c, "#4c9a2a", 7, 8, 7, 2); px(c, "#4c9a2a", 19, 8, 7, 2);      // heavy lids
    px(c, "#7a2a2a", 9, 22, 14, 2);               // long mouth
    px(c, "#3b5bdb", 8, 28, 16, 4);               // gown
  },
  hatdog(c) {
    blob(c, "#d9a066", 16, 19, 10, 9);            // head
    blob(c, "#e86f9a", 16, 9, 10, 5); px(c, "#e86f9a", 6, 10, 20, 3); // beanie
    px(c, "#c4537c", 6, 12, 20, 1);
    px(c, "#222", 12, 17, 2, 2); px(c, "#222", 19, 17, 2, 2);         // eyes
    blob(c, "#f1d2a8", 16, 23, 4, 3); px(c, "#222", 15, 21, 3, 2);    // snout
    px(c, "#9fd8b0", 8, 28, 16, 4);
  },
  shiba(c) {
    px(c, "#e0902f", 7, 5, 4, 6); px(c, "#e0902f", 21, 5, 4, 6);      // ears
    blob(c, "#e0902f", 16, 17, 11, 10);           // head
    blob(c, "#fbe9cf", 11, 21, 4, 3); blob(c, "#fbe9cf", 21, 21, 4, 3); // cheeks
    px(c, "#222", 12, 15, 2, 2); px(c, "#222", 19, 15, 2, 2);
    px(c, "#222", 15, 20, 3, 2);
    px(c, "#f7d046", 8, 28, 16, 4);
  },
};

export function drawPortrait(canvas: HTMLCanvasElement, p: Patient, sick = 0) {
  canvas.width = canvas.height = 32;
  const c = canvas.getContext("2d")!;
  c.clearRect(0, 0, 32, 32);
  DRAW[p.portrait](c, sick);
  if (sick > 0) { c.fillStyle = `rgba(80,140,60,${0.35 * sick})`; c.fillRect(0, 0, 32, 32); } // looking green
}
