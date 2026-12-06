import * as THREE from "three";
import { createDecor } from "./decor";

// Placeholder low-poly ward. Real models + face textures come later (see research).
// Look: tiny internal resolution, nearest upscale, flat shading, choppy 12 fps.
const INTERNAL_W = 320;
const INTERNAL_H = 240;
const FPS = 12;

const mat = (color: number) => new THREE.MeshLambertMaterial({ color, flatShading: true });

export interface Ward {
  setMonitorTexture(canvas: HTMLCanvasElement): void;
  setDistress(level: number): void; // 0 calm .. 1 flatline
  setPatient(look: { hair: number; skin: number; gown: number; braids: boolean }): void;
  /** Cosmetic items in the room + how many rounds in a row were lost (flies, wilted flowers, flicker). */
  setDecor(items: string[], lossStreak: number): void;
  start(): void;
}

export function createWard(canvas: HTMLCanvasElement): Ward {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
  renderer.setPixelRatio(1);
  renderer.setSize(INTERNAL_W, INTERNAL_H, false); // CSS scales it up with image-rendering: pixelated

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xdfe8f2);
  scene.fog = new THREE.Fog(0xdfe8f2, 6, 14);

  const camera = new THREE.PerspectiveCamera(55, INTERNAL_W / INTERNAL_H, 0.1, 50);
  camera.position.set(2.6, 1.7, 3.4);
  const lookAt = new THREE.Vector3(0, 0.8, 0);

  const hemi = new THREE.HemisphereLight(0xffffff, 0x9fb3c8, 1.6);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 1.2);
  sun.position.set(3, 5, 2);
  scene.add(sun);

  // room
  const room = new THREE.Mesh(new THREE.BoxGeometry(8, 3.2, 8), [
    mat(0xcfdbe8), mat(0xcfdbe8), mat(0xf4f6f8), mat(0xb9c4cf), mat(0xd6e1ec), mat(0xd6e1ec),
  ]);
  room.material.forEach((m) => (m.side = THREE.BackSide));
  room.position.y = 1.6;
  scene.add(room);
  const trim = new THREE.Mesh(new THREE.BoxGeometry(8, 0.12, 0.05), mat(0x1f3f8f));
  trim.position.set(0, 1.0, -3.97);
  scene.add(trim);
  const windowPane = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.1), mat(0x9fd0ff));
  windowPane.position.set(-1.8, 1.7, -3.96);
  scene.add(windowPane);
  const decor = createDecor({ scene, sun, hemi, room, windowPane });

  // bed
  const bed = new THREE.Group();
  const bedFrame = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.35, 2.2), mat(0xe9edf1));
  bedFrame.position.y = 0.45;
  const blanket = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.2, 1.4), mat(0x2952c8));
  blanket.position.set(0, 0.72, 0.35);
  const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.14, 0.4), mat(0xf7f9ff));
  pillow.position.set(0, 0.72, -0.8);
  const rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.25, 1.2), mat(0x8d99a6));
  rail.position.set(0.58, 0.75, 0);
  bed.add(bedFrame, blanket, pillow, rail);
  scene.add(bed);

  // patient (placeholder: low-poly head + torso + braids)
  const patient = new THREE.Group();
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.22, 0.5), mat(0x7fc4f0));
  torso.position.set(0, 0.78, -0.35);
  const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 0), mat(0xf1d2bd));
  head.position.set(0, 1.0, -0.68);
  const hair = new THREE.Mesh(new THREE.IcosahedronGeometry(0.21, 0), mat(0xf3e2a0));
  hair.position.set(0, 1.04, -0.74);
  const braidL = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.03, 0.4, 4), mat(0xf3e2a0));
  braidL.position.set(-0.17, 0.85, -0.5);
  braidL.rotation.x = Math.PI / 2.3;
  const braidR = braidL.clone();
  braidR.position.x = 0.17;
  patient.add(torso, hair, head, braidL, braidR);
  scene.add(patient);

  // IV pole
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.9, 5), mat(0x9aa5b1));
  pole.position.set(-0.9, 0.95, -0.9);
  const bag = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.26, 0.05), mat(0xe8f6ff));
  bag.position.set(-0.9, 1.75, -0.9);
  scene.add(pole, bag);

  // monitor on a stand; its screen shows the live ECG canvas
  const monitor = new THREE.Group();
  const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.3, 5), mat(0x7d8894));
  stand.position.y = 0.65;
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.44, 0.16), mat(0xd9dee4));
  body.position.y = 1.45;
  const screenMat = new THREE.MeshBasicMaterial({ color: 0x04140b });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.54, 0.34), screenMat);
  screen.position.set(0, 1.45, 0.081);
  monitor.add(stand, body, screen);
  monitor.position.set(0.95, 0, -0.9);
  monitor.rotation.y = -0.5;
  scene.add(monitor);

  // doctor (placeholder)
  const doctor = new THREE.Group();
  const coat = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 1.1, 6), mat(0xf5f7fa));
  coat.position.y = 1.0;
  const dHead = new THREE.Mesh(new THREE.IcosahedronGeometry(0.17, 0), mat(0x8a5a3c));
  dHead.position.y = 1.72;
  const legs = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.5, 0.2), mat(0x34465e));
  legs.position.y = 0.25;
  doctor.add(coat, dHead, legs);
  doctor.position.set(-1.5, 0, 0.4);
  scene.add(doctor);

  let distress = 0;
  let streak = 0;
  let ghostFrames = 0;
  let acc = 0;
  let last = performance.now();
  let t = 0;

  /** Losing streaks break the doctor: twitches at 2, a full PS2 glitch at 3+ (and sometimes he's right behind you). */
  const DOC_HOME = new THREE.Vector3(-1.5, 0, 0.4);
  function glitchDoctor() {
    doctor.position.copy(DOC_HOME);
    doctor.scale.set(1, 1, 1);
    doctor.visible = true;
    dHead.rotation.set(0, 0, 0);
    coat.rotation.z = 0;
    if (streak < 2) return;
    const odds = streak >= 3 ? 0.35 : 0.06;
    if (Math.random() < odds) {
      doctor.position.x += (Math.random() - 0.5) * (streak >= 3 ? 0.5 : 0.15);
      doctor.position.y += (Math.random() - 0.5) * 0.08;
      doctor.scale.set(1 + (Math.random() - 0.5) * 0.7, 1 + (Math.random() - 0.5) * 0.5, 1);
      coat.rotation.z = (Math.random() - 0.5) * 0.5;
    }
    if (streak < 3) return;
    if (Math.random() < 0.2) dHead.rotation.set(Math.random() * 6, Math.random() * 6, 0); // head spins the wrong way
    if (Math.random() < 0.06) doctor.visible = false;
    if (Math.random() < 0.08) doctor.rotation.y = Math.atan2(camera.position.x - doctor.position.x, camera.position.z - doctor.position.z); // stares at you
    if (ghostFrames === 0 && Math.random() < 0.006) ghostFrames = 3;
    if (ghostFrames > 0) {
      ghostFrames--;
      doctor.position.set(1.9, 0, 2.3); // right next to the camera
      doctor.rotation.y = Math.atan2(camera.position.x - 1.9, camera.position.z - 2.3);
    }
  }

  function frame(now: number) {
    requestAnimationFrame(frame);
    const dt = (now - last) / 1000;
    last = now;
    acc += dt;
    if (acc < 1 / FPS) return; // choppy on purpose
    t += acc;
    acc = 0;

    // handheld camera sway, worse when she's dying
    const shake = 0.02 + distress * 0.06;
    camera.position.x = 2.6 + Math.sin(t * 0.7) * 0.15 + (Math.random() - 0.5) * shake;
    camera.position.y = 1.7 + Math.sin(t * 1.3) * 0.05;
    camera.lookAt(lookAt);

    head.rotation.z = distress > 0.95 ? 0.6 : Math.sin(t * 0.8) * 0.05;
    doctor.rotation.y = Math.sin(t * 0.5) * 0.4 + 0.9;
    glitchDoctor();
    if (screenMat.map) screenMat.map.needsUpdate = true;
    decor.update(t);

    renderer.render(scene, camera);
  }

  return {
    setMonitorTexture(c) {
      const tex = new THREE.CanvasTexture(c);
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
      tex.colorSpace = THREE.SRGBColorSpace;
      screenMat.map = tex;
      screenMat.color.set(0xffffff);
      screenMat.needsUpdate = true;
    },
    setPatient(look) {
      (hair.material as THREE.MeshLambertMaterial).color.set(look.hair);
      (head.material as THREE.MeshLambertMaterial).color.set(look.skin);
      (torso.material as THREE.MeshLambertMaterial).color.set(look.gown);
      (braidL.material as THREE.MeshLambertMaterial).color.set(look.hair);
      braidL.visible = braidR.visible = look.braids;
    },
    setDistress(level) {
      distress = Math.min(1, Math.max(0, level));
    },
    setDecor(items, lossStreak) {
      decor.set(items, lossStreak);
      streak = lossStreak;
    },
    start() {
      requestAnimationFrame(frame);
    },
  };
}
