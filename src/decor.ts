import * as THREE from "three";

// Room decor (cosmetic items won in rounds) + how the room looks after losses.
// Placeholder low-poly primitives with fixed spots in the ward; real models can replace each builder later.

const mat = (color: number) => new THREE.MeshLambertMaterial({ color, flatShading: true });
const box = (w: number, h: number, d: number, color: number) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
const at = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number) => (o.position.set(x, y, z), o);

function textPlane(text: string, w: number, h: number, bg: string, fg: string, font = "bold 28px monospace") {
  const c = document.createElement("canvas");
  c.width = 128; c.height = Math.round((128 * h) / w);
  const g = c.getContext("2d")!;
  g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = fg; g.font = font; g.textAlign = "center"; g.textBaseline = "middle";
  text.split("\n").forEach((line, i, all) => g.fillText(line, c.width / 2, c.height / 2 + (i - (all.length - 1) / 2) * 30));
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: bg === "transparent" }));
}

const BUILD: Record<string, () => THREE.Object3D> = {
  flowers() {
    const g = new THREE.Group();
    g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.16, 6), mat(0x6fa8dc)), 0, 0.08, 0));
    [0xff5c8a, 0xffd23f, 0xff8c42].forEach((c, i) => {
      const stem = at(box(0.015, 0.22, 0.015, 0x3f8f3f), (i - 1) * 0.04, 0.26, 0);
      stem.name = "stem";
      const bloom = at(new THREE.Mesh(new THREE.IcosahedronGeometry(0.045, 0), mat(c)), (i - 1) * 0.04, 0.38, 0);
      bloom.name = "bloom";
      g.add(stem, bloom);
    });
    return at(g, -0.12, 0.62, 0.05);
  },
  lava() {
    const g = new THREE.Group();
    g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.06, 6), mat(0x444a55)), 0, 0.03, 0));
    const glass = at(new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.055, 0.22, 6), new THREE.MeshBasicMaterial({ color: 0xff4f6d })), 0, 0.17, 0);
    glass.name = "lava";
    g.add(glass);
    return at(g, 0.1, 0.62, -0.08);
  },
  trophy() {
    const g = new THREE.Group();
    g.add(at(box(0.1, 0.04, 0.1, 0x6b4f2a), 0, 0.02, 0));
    g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.08, 5), mat(0xf2c94c)), 0, 0.08, 0));
    g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.03, 0.09, 6), mat(0xf2c94c)), 0, 0.16, 0));
    return at(g, 0.1, 0.62, 0.15);
  },
  crt() {
    const g = new THREE.Group();
    g.add(at(box(0.62, 0.5, 0.5, 0x2d2f33), 0, 0.25, 0));
    const scr = at(textPlane("SOL\n~/\\_/\\~", 0.5, 0.38, "#062b12", "#3f6"), 0, 0.26, 0.252);
    g.add(scr);
    return at(g, 1.3, 0.5, -3.55);
  },
  console() {
    const g = new THREE.Group();
    g.add(at(box(0.42, 0.08, 0.32, 0x15161a), 0, 0.04, 0));
    g.add(at(box(0.36, 0.01, 0.01, 0x2f6bff), 0, 0.05, 0.165));
    return at(g, 1.95, 0.5, -3.5);
  },
  shades() {
    const g = new THREE.Group();
    g.add(at(box(0.11, 0.06, 0.02, 0x0a0a0a), -0.07, 0, 0), at(box(0.11, 0.06, 0.02, 0x0a0a0a), 0.07, 0, 0), at(box(0.06, 0.015, 0.02, 0x0a0a0a), 0, 0.02, 0));
    return at(g, 0, 1.04, -0.5);
  },
  balloon() {
    const g = new THREE.Group();
    const b = at(new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 1), mat(0xff3b5c)), 0, 1.0, 0);
    b.scale.y = 1.2;
    b.name = "balloon";
    g.add(b, at(box(0.006, 0.8, 0.006, 0xffffff), 0, 0.45, 0));
    return at(g, 0.62, 0.8, 0.6);
  },
  plant() {
    const g = new THREE.Group();
    g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.13, 0.3, 6), mat(0xb5651d)), 0, 0.15, 0));
    [[0, 0.55, 0, 0.18, 0.5], [0.1, 0.7, 0.05, 0.13, 0.4], [-0.08, 0.8, -0.04, 0.1, 0.35]].forEach(([x, y, z, r, h]) =>
      g.add(at(new THREE.Mesh(new THREE.ConeGeometry(r, h, 5), mat(0x2e8b3e)), x, y, z)));
    return at(g, -2.6, 0, -2.6);
  },
  poster() {
    const g = new THREE.Group();
    g.add(box(0.74, 0.94, 0.03, 0xc9a227));
    g.add(at(textPlane("HODL", 0.66, 0.86, "#1b1b3a", "#f7931a", "bold 34px monospace"), 0, 0, 0.017));
    return at(g, 0.2, 1.95, -3.95);
  },
  duck() {
    const g = new THREE.Group();
    g.add(at(new THREE.Mesh(new THREE.IcosahedronGeometry(0.07, 0), mat(0xffd400)), 0, 0, 0));
    g.add(at(new THREE.Mesh(new THREE.IcosahedronGeometry(0.045, 0), mat(0xffd400)), 0.03, 0.07, 0.02));
    g.add(at(box(0.04, 0.015, 0.03, 0xff8a00), 0.07, 0.065, 0.03));
    return at(g, 0.25, 0.88, 0.75);
  },
  disco() {
    const g = new THREE.Group();
    g.add(at(box(0.01, 0.3, 0.01, 0x999999), 0, 0.2, 0));
    const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 1), new THREE.MeshLambertMaterial({ color: 0xd8dde3, flatShading: true, emissive: 0x333344 }));
    ball.name = "disco";
    g.add(ball);
    return at(g, 0.4, 2.5, -0.6);
  },
  neon() {
    return at(textPlane("gm", 0.7, 0.35, "#1a0820", "#ff4fd8", "bold 64px monospace"), -0.55, 2.35, -3.95);
  },
  pizza() {
    const g = new THREE.Group();
    g.add(box(0.5, 0.05, 0.5, 0xc89b5a));
    g.add(at(textPlane("PIZZA", 0.3, 0.12, "#c89b5a", "#a11", "bold 26px monospace"), 0, 0.026, 0));
    g.children[1].rotation.x = -Math.PI / 2;
    g.rotation.y = 0.4;
    return at(g, -0.4, 0.025, 1.4);
  },
  boombox() {
    const g = new THREE.Group();
    g.add(at(box(0.5, 0.26, 0.16, 0x555b66), 0, 0.13, 0));
    g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.02, 8), mat(0x111111)), -0.14, 0.13, 0.08), at(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.02, 8), mat(0x111111)), 0.14, 0.13, 0.08));
    g.children[1].rotation.x = g.children[2].rotation.x = Math.PI / 2;
    g.add(at(box(0.3, 0.015, 0.015, 0x999999), 0, 0.3, 0));
    g.rotation.y = -0.5;
    return at(g, 1.2, 0, 1.1);
  },
};

/** Furniture that some items stand on. */
const NIGHTSTAND_ITEMS = new Set(["flowers", "lava", "trophy"]);
const CABINET_ITEMS = new Set(["crt", "console"]);

// ---- losing streak: the ward slowly turns into an endless yellow back-office nightmare (procedural textures, no assets)

function canvasTex(size: number, paint: (g: CanvasRenderingContext2D, n: number) => void, repeat: number) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  paint(c.getContext("2d")!, size);
  const t = new THREE.CanvasTexture(c);
  t.magFilter = t.minFilter = THREE.NearestFilter;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const noise = (g: CanvasRenderingContext2D, n: number, alpha: number) => {
  for (let i = 0; i < n * n * 0.25; i++) {
    g.fillStyle = `rgba(${Math.random() < 0.5 ? "0,0,0" : "255,255,200"},${Math.random() * alpha})`;
    g.fillRect(Math.random() * n, Math.random() * n, 1, 1);
  }
};
const stains = (g: CanvasRenderingContext2D, n: number, count: number, rgb: string) => {
  for (let i = 0; i < count; i++) {
    const x = Math.random() * n, y = Math.random() * n, r = 4 + Math.random() * n * 0.25;
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, `rgba(${rgb},.45)`); grd.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = grd; g.fillRect(0, 0, n, n);
  }
};
let horrorMats: THREE.Material[] | null = null;
function getHorrorMats() {
  if (horrorMats) return horrorMats;
  const wall = canvasTex(64, (g, n) => {
    g.fillStyle = "#c8b35a"; g.fillRect(0, 0, n, n);
    for (let x = 0; x < n; x += 8) { g.fillStyle = "#b9a24c"; g.fillRect(x, 0, 3, n); }
    for (let y = 4; y < n; y += 16) for (let x = 2; x < n; x += 8) { g.fillStyle = "#a8913f"; g.fillRect(x, y, 2, 2); }
    stains(g, n, 5, "90,70,20"); noise(g, n, 0.25);
  }, 3);
  const floor = canvasTex(64, (g, n) => {
    g.fillStyle = "#9c8a4e"; g.fillRect(0, 0, n, n);
    noise(g, n, 0.5); stains(g, n, 6, "50,40,15");
  }, 4);
  const ceiling = canvasTex(64, (g, n) => {
    g.fillStyle = "#d8cf9a"; g.fillRect(0, 0, n, n);
    g.fillStyle = "#8f8656"; for (let k = 0; k < n; k += 16) { g.fillRect(k, 0, 1, n); g.fillRect(0, k, n, 1); }
    g.fillStyle = "#fffbe0"; g.fillRect(1, 1, 15, 15); g.fillRect(33, 33, 15, 15); // fluorescent panels
    stains(g, n, 3, "110,80,20"); noise(g, n, 0.2);
  }, 2);
  const m = (map: THREE.Texture) => new THREE.MeshLambertMaterial({ map, side: THREE.BackSide });
  horrorMats = [m(wall), m(wall), m(ceiling), m(floor), m(wall), m(wall)];
  return horrorMats;
}

export interface DecorEnv {
  scene: THREE.Scene;
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  room: THREE.Mesh;
  windowPane: THREE.Mesh;
}

export function createDecor(env: DecorEnv) {
  const { scene, sun, hemi, room, windowPane } = env;
  const root = new THREE.Group();
  scene.add(root);
  const base = {
    sun: sun.intensity, hemi: hemi.intensity, sky: hemi.color.clone(), ground: hemi.groundColor.clone(),
    roomMats: room.material as THREE.Material[], windowColor: (windowPane.material as THREE.MeshLambertMaterial).color.clone(),
    bg: (scene.background as THREE.Color).clone(), fog: { color: (scene.fog as THREE.Fog).color.clone(), near: (scene.fog as THREE.Fog).near, far: (scene.fog as THREE.Fog).far },
  };
  let lossStreak = 0;
  let flies: THREE.Mesh[] = [];
  let ants: THREE.Mesh[] = [];
  let eyes: THREE.Object3D | null = null;
  let blackout = 0;

  function setHorror(level: number) {
    const fog = scene.fog as THREE.Fog;
    const winMat = windowPane.material as THREE.MeshLambertMaterial;
    if (level >= 3) {
      room.material = getHorrorMats();
      (scene.background as THREE.Color).set(0x6e6230);
      fog.color.set(0x6e6230); fog.near = 2.5; fog.far = 12;
      hemi.color.set(0xfff0a0); hemi.groundColor.set(0x4a3d18);
      winMat.color.set(0x050505);
    } else {
      room.material = base.roomMats;
      (scene.background as THREE.Color).copy(base.bg);
      fog.color.copy(base.fog.color); fog.near = base.fog.near; fog.far = base.fog.far;
      hemi.color.copy(base.sky); hemi.groundColor.copy(base.ground);
      winMat.color.copy(base.windowColor);
    }
  }

  /** Ant trail: across the floor, up the bed leg, onto the blanket. */
  const ANT_PATH = [new THREE.Vector3(-2.5, 0.01, 2.2), new THREE.Vector3(-0.6, 0.01, 1.0), new THREE.Vector3(-0.56, 0.3, 1.0), new THREE.Vector3(-0.5, 0.63, 0.9), new THREE.Vector3(0.1, 0.83, 0.6)];
  const pathPoint = (k: number) => {
    const seg = Math.min(Math.floor(k * (ANT_PATH.length - 1)), ANT_PATH.length - 2);
    const f = k * (ANT_PATH.length - 1) - seg;
    return ANT_PATH[seg].clone().lerp(ANT_PATH[seg + 1], f);
  };

  function set(items: string[], streak: number) {
    root.clear();
    lossStreak = streak;
    const owned = new Set(items.filter((id) => BUILD[id]));
    const popped = streak >= 2 && owned.delete("balloon");
    if ([...owned].some((id) => NIGHTSTAND_ITEMS.has(id))) {
      const stand = new THREE.Group();
      stand.add(at(box(0.45, 0.6, 0.4, 0xd9c7a3), 0, 0.3, 0), at(box(0.3, 0.02, 0.02, 0x7a6a50), 0, 0.42, 0.205));
      for (const id of owned) if (NIGHTSTAND_ITEMS.has(id)) stand.add(BUILD[id]());
      root.add(at(stand, 1.6, 0, 0.15));
    }
    if ([...owned].some((id) => CABINET_ITEMS.has(id))) root.add(at(box(1.3, 0.5, 0.5, 0x8a6f4d), 1.6, 0.25, -3.6));
    for (const id of owned) if (!NIGHTSTAND_ITEMS.has(id)) root.add(BUILD[id]());

    // 1 loss: flies, the balloon sags
    flies = [];
    if (streak >= 1) {
      for (let i = 0; i < Math.min(2 + streak * 2, 10); i++) {
        const f = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.025, 0.025), new THREE.MeshBasicMaterial({ color: 0x111111 }));
        f.userData.phase = i * 1.7;
        flies.push(f);
        root.add(f);
      }
      root.traverse((o) => { if (o.name === "balloon") o.userData.sag = 0.35; });
    }
    // 2 losses: balloon popped, flowers wilted, ants, flickering light
    ants = [];
    if (streak >= 2) {
      root.traverse((o) => {
        if (o.name === "stem") { o.rotation.z = 0.9; (o as THREE.Mesh).material = mat(0x7a6a3a); }
        if (o.name === "bloom") { o.position.y -= 0.1; (o as THREE.Mesh).material = mat(0x6b5b3e); }
      });
      if (popped) {
        const shreds = new THREE.Group();
        [[0, 0, 0.16, 0.1, 0.4], [0.14, 0.05, 0.1, 0.07, 1.4], [-0.1, 0.12, 0.08, 0.06, 2.2]].forEach(([x, z, w, d, r]) => {
          const p = at(box(w, 0.012, d, 0xc8203d), x, 0.006, z);
          p.rotation.y = r;
          shreds.add(p);
        });
        const string = at(box(0.006, 0.006, 0.7, 0xffffff), 0.05, 0.004, -0.38);
        string.rotation.y = 0.3;
        shreds.add(string);
        root.add(at(shreds, 0.9, 0, 1.1));
      }
      const count = streak >= 3 ? 40 : 14;
      for (let i = 0; i < count; i++) {
        const a = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.012, 0.015), new THREE.MeshBasicMaterial({ color: 0x1a0d05 }));
        a.userData.offset = i / count;
        ants.push(a);
        root.add(a);
      }
    }
    // 3+ losses: the ward is gone. Yellow wallpaper, wet carpet, buzzing lights, no window, something watching.
    setHorror(streak);
    eyes = null;
    if (streak >= 3) {
      const card = textPlane("GET WELL\nSOON\n-Becky", 0.34, 0.26, "#fff6d5", "#c0392b", "bold 20px monospace");
      card.rotation.x = -Math.PI / 2 + 0.25;
      card.rotation.z = 0.3;
      root.add(at(card, -0.05, 0.84, 0.55));
      root.add(at(textPlane("IT'S ONLY\nDOWN", 1.1, 0.6, "transparent", "#7a1010", "bold 26px monospace"), -0.45, 1.25, -3.94));
      const exit = at(textPlane("NO EXIT", 0.6, 0.18, "#1a0505", "#ff2a2a", "bold 30px monospace"), -1.8, 2.45, -3.95);
      (exit.material as THREE.MeshBasicMaterial).fog = false;
      root.add(exit);
      const e = new THREE.Group();
      e.add(at(box(0.05, 0.03, 0.01, 0xff1a1a), -0.07, 0, 0), at(box(0.05, 0.03, 0.01, 0xff1a1a), 0.07, 0, 0));
      e.children.forEach((c) => ((c as THREE.Mesh).material = new THREE.MeshBasicMaterial({ color: 0xff1a1a, fog: false })));
      eyes = at(e, -1.7, 1.6, -3.94);
      root.add(eyes);
    }
  }

  function update(t: number) {
    root.traverse((o) => {
      if (o.name === "disco") o.rotation.y = lossStreak >= 3 ? t * 0.2 : t * 1.5;
      if (o.name === "balloon") o.position.y = 1.0 - (o.userData.sag ?? 0) + Math.sin(t * 1.2) * 0.04;
      if (o.name === "lava") ((o as THREE.Mesh).material as THREE.MeshBasicMaterial).color.setHSL(0.97 + Math.sin(t) * 0.03, 1, 0.55);
    });
    flies.forEach((f) => {
      const a = t * 3 + f.userData.phase;
      f.position.set(Math.cos(a) * 0.35, 1.25 + Math.sin(a * 1.7) * 0.12, -0.6 + Math.sin(a) * 0.35);
    });
    ants.forEach((a) => {
      const k = (a.userData.offset + t * 0.025) % 1;
      const p = pathPoint(k);
      a.position.set(p.x + Math.sin(k * 80) * 0.02, p.y, p.z + Math.cos(k * 60) * 0.02);
      a.lookAt(pathPoint(Math.min(k + 0.01, 1)));
    });
    if (eyes) eyes.visible = Math.sin(t * 0.7) > 0.3 && Math.sin(t * 9) > -0.9; // stares, blinks, disappears

    // lights: flicker from 2 losses; at 3+ the fluorescent tubes buzz and sometimes die for a moment
    if (lossStreak >= 3) {
      if (blackout > 0) blackout--;
      else if (Math.random() < 0.015) blackout = 3 + Math.floor(Math.random() * 6);
      const k = blackout > 0 ? 0.08 : Math.random() < 0.15 ? 0.6 : 0.9;
      sun.intensity = base.sun * 0.4 * k;
      hemi.intensity = base.hemi * 0.8 * k;
    } else {
      sun.intensity = lossStreak >= 2 && Math.random() < 0.08 ? base.sun * 0.35 : base.sun;
      hemi.intensity = base.hemi;
    }
  }

  return { set, update };
}
