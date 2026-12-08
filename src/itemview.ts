import * as THREE from "three";
import { buildItem } from "./decor";

// 3D previews for the item picker: the same low-poly models the room uses, rendered small and pixelated
// with one shared WebGL renderer, then copied into each card's 2D canvas.
const PX_W = 96, PX_H = 80; // low internal resolution: the PS2 look comes from scaling this up

let renderer: THREE.WebGLRenderer | null = null;
let raf = 0;

function stage(id: string) {
  const obj = buildItem(id);
  if (!obj) return null;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x3a3020, 1.4));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(1.5, 2.5, 2);
  scene.add(sun);
  // center the model and frame it, whatever spot in the room it was built for
  obj.position.set(0, 0, 0);
  obj.rotation.set(0, 0, 0);
  const pivot = new THREE.Group();
  pivot.add(obj);
  const box = new THREE.Box3().setFromObject(obj);
  const size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
  obj.position.sub(center);
  scene.add(pivot);
  const r = Math.max(size.x, size.y, size.z) || 1;
  const cam = new THREE.PerspectiveCamera(32, PX_W / PX_H, r * 0.1, r * 20);
  cam.position.set(0, r * 0.45, r * 2.1);
  cam.lookAt(0, 0, 0);
  return { scene, cam, pivot };
}

/** Fill each `canvas[data-item]` inside `root` with its spinning model until stop() or the picker closes. */
export function startItemViews(root: HTMLElement) {
  stopItemViews();
  renderer ??= new THREE.WebGLRenderer({ antialias: false, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(PX_W, PX_H, false);
  const views = [...root.querySelectorAll<HTMLCanvasElement>("canvas[data-item]")]
    .map((c, i) => ({ c, g: c.getContext("2d")!, s: stage(c.dataset.item!), phase: i * 1.3 }))
    .filter((v) => v.s);
  const t0 = performance.now();
  const loop = () => {
    const t = (performance.now() - t0) / 1000;
    for (const v of views) {
      v.s!.pivot.rotation.y = Math.sin(t * 0.9 + v.phase) * 0.7; // sway, so wall items never show their back
      v.s!.pivot.position.y = Math.sin(t * 2 + v.phase) * 0.02;
      renderer!.render(v.s!.scene, v.s!.cam);
      v.c.width = PX_W; v.c.height = PX_H;
      v.g.clearRect(0, 0, PX_W, PX_H);
      v.g.drawImage(renderer!.domElement, 0, 0);
    }
    raf = requestAnimationFrame(loop);
  };
  loop();
}

export function stopItemViews() {
  cancelAnimationFrame(raf);
  raf = 0;
}
