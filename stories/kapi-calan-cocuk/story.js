// Her Gece Kapısı Çalan Çocuk — a horror Short in the egg-head style.
// Sets: OUTSIDE (x ≈ 0, the old house under the moon) and ROOM (x ≈ 196–202.5, one old room: the boy's bed, a
// nightstand with a candle and the clock, the mother's bed, and on the right wall the front door).
// Every event is pinned to the voice: W('word', n) = start of the n-th match, LS(i) / LE(i) = start / end of line i of
// voice/lines.json, MK.<mark> = the named gaps (knocks, the shadow, the black frame) written by tools/seslendir.py.
// Light:
//   outside  the moon (cool, shadows) against the one lit window (warm pool on the ground)
//   bedtime  the candle on the nightstand is the key (warm, shadows on the wall) against moonlight through the window
//   3 a.m.   the candle is out: the moon through the window is the key (lattice on floor and beds) and, from the first
//            knock, a cold strip of light under the front door; at the end a long shadow creeps in through that strip.
import * as THREE from 'three';
import { stoneTex, woodTex, carpetTex, painted, flat, rng, D } from '/engine/src/paint.js';
import { Toon, Arm3D, PLUM, flap, blinkAt } from '/engine/src/toon.js';
import { CamPath, smoother } from '/engine/src/camera.js';
import { Smoke, glow, beam, addBlend } from '/engine/src/fx.js';
import { holedWall } from '/engine/src/vista.js';
import { kandilParts } from '/engine/src/props.js';
import { groupWords } from '/engine/src/captions.js';

export const NAME = 'kapi-calan-cocuk';
export const FPS = 30;
export let DUR = 80.9;      // recomputed in setup() from words.json
export const CUES = [];

const S = smoother;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const ramp = (t, a, b) => S((t - a) / (b - a));
const lin = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
const lerpN = (a, b, k) => a + (b - a) * k;
const V = (...a) => new THREE.Vector3(...a);
const HDR = (r, g, b) => new THREE.Color().setRGB(r, g, b);
const lerpAng = (a, b, k) => { let d = b - a; d = Math.atan2(Math.sin(d), Math.cos(d)); return a + d * k; };

// ---- room layout (world metres)
const RX0 = 196, RX1 = 202.5, RZ0 = -3, RZ1 = 3, RH = 3.0, RXC = (RX0 + RX1) / 2;
const MATT = .51;                                   // mattress top
const KID_BED = { x: 197.6, z0: -2.95, len: 1.6, w: .95 };
const MOM_BED = { x: 199.6, z0: -2.95, len: 1.95, w: 1.2 };
const KID_HIP = V(197.45, .58, -2.1);               // the boy in bed (hip point; the card pivots on it)
const MOM_HIP = V(199.6, .58, -1.81);
const KID_OUT = V(198.35, 0, -1.72);                // where he stands up beside his bed
const KID_DOOR = V(200.95, 0, -.05);                // where he stops, afraid to go nearer the door
const KID_MOM = V(200.55, 0, -1.5);                 // beside his mother's bed
const CANDLE = V(198.55, .6, -2.72);
const MOM_SIT = V(198.4, 0, -1.8);                  // bedtime: she sits on a low stool by his bed
const CLOCK = V(198.55, 2.15, -2.93);
const DOOR = { x: RX1, z0: -.2, z1: .8, h: 2.1 };
const DOOR_C = V(RX1, 1.05, (DOOR.z0 + DOOR.z1) / 2);
const MOON_EXT = V(-.55, -.62, -.56).normalize();   // direction the moonlight travels outside

let C, W, LS, LE, MK, SPK;
const cast = {}, sets = {}, dyn = {}, smokes = {};

// everything lit receives shadows; solid things cast them
function shadows(g) {
  g.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh) return;
    if (o.material.isMeshLambertMaterial) o.receiveShadow = true;
    if (/Box|Cylinder|Extrude|Lathe|Torus|Sphere/.test(o.geometry.type) && !o.userData.noShadow) o.castShadow = true;
  });
}
function canvasTex(w, h, draw, rep = [1, 1]) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...rep); return t;
}
function gobo(draw, s = 512) {
  const c = document.createElement('canvas'); c.width = c.height = s; const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, s, s); draw(g, s);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function keySpot(color, intensity, pos, target, angle, { map, size = 2048, near = 1, far = 60, penumbra = .35, decay = 0 } = {}) {
  const l = new THREE.SpotLight(color, intensity, 0, angle, penumbra, decay);
  l.position.set(...pos); l.target.position.set(...target); l.castShadow = true;
  l.shadow.mapSize.set(size, size); l.shadow.camera.near = near; l.shadow.camera.far = far; l.shadow.bias = -.0006; l.shadow.normalBias = .03; l.shadow.radius = 3;
  if (map) l.map = map;
  return l;
}
const box = (g, w, h, d, mat, x, y, z, ry = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); b.position.set(x, y, z); b.rotation.y = ry; g.add(b); return b; };
const cyl = (g, r0, r1, h, mat, x, y, z, seg = 16) => { const b = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, seg), mat); b.position.set(x, y, z); g.add(b); return b; };

// ---------------------------------------------------------------- painted textures of this story
function skyTex() {                       // night sky: navy to violet at the horizon, stars, thin clouds
  return canvasTex(2048, 1024, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, D('#0c1030')); gr.addColorStop(.42, D('#1d2250')); gr.addColorStop(.5, D('#3a3468')); gr.addColorStop(.56, D('#2a2a50')); gr.addColorStop(1, D('#16183a'));
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    const R = rng(7);
    for (let i = 0; i < 700; i++) { const y = R() * h * .46; g.fillStyle = D('#dfe4ff', .25 + R() * .6); g.beginPath(); g.arc(R() * w, y, .6 + R() * 1.6, 0, 6.29); g.fill(); }
    g.globalAlpha = .18; g.fillStyle = D('#8a86c0');
    for (let i = 0; i < 26; i++) { g.beginPath(); g.ellipse(R() * w, h * (.18 + R() * .26), 80 + R() * 220, 6 + R() * 14, 0, 0, 6.29); g.fill(); }
    g.globalAlpha = 1;
  });
}
function grassTex() {
  return canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#34504f'; g.fillRect(0, 0, w, h);
    const R = rng(3);
    for (let i = 0; i < 900; i++) { const x = R() * w, y = R() * h; g.strokeStyle = R() < .5 ? '#2a4244' : '#40605a'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (R() - .5) * 6, y - 6 - R() * 8); g.stroke(); }
  }, [14, 14]);
}
function wallpaperTex() {                 // faded teal wallpaper: light stripes and small lozenges, thin darker outlines
  return canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#7f9fa6'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 128) { g.fillStyle = '#8eaeb1'; g.fillRect(x + 8, 0, 48, h); g.strokeStyle = '#5f7f88'; g.lineWidth = 2; g.strokeRect(x + 8, -2, 48, h + 4); }
    for (let x = 0; x < w; x += 128) for (let y = 0; y < h; y += 96) {
      const cx = x + 96, cy = y + 48 + ((x / 128) % 2) * 48;
      g.fillStyle = '#c9d6c8'; g.strokeStyle = '#557580'; g.lineWidth = 2.5;
      g.beginPath(); g.moveTo(cx, cy - 22); g.lineTo(cx + 13, cy); g.lineTo(cx, cy + 22); g.lineTo(cx - 13, cy); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#b05a5a'; g.beginPath(); g.arc(cx, cy, 4.5, 0, 6.29); g.fill();
    }
    const R = rng(9); g.globalAlpha = .12;                                  // old stains
    for (let i = 0; i < 18; i++) { g.fillStyle = '#4a5a58'; g.beginPath(); g.ellipse(R() * w, R() * h, 30 + R() * 60, 20 + R() * 40, R() * 3, 0, 6.29); g.fill(); }
    g.globalAlpha = 1;
  }, [6.5 / 1.3, 3 / 1.3]);
}
function quiltTex(a, b, c) {              // a patchwork quilt: light patches, thin stitched outlines
  return canvasTex(512, 512, (g, w, h) => {
    const cols = [a, b, c, '#efe2c6'], R = rng(4), n = 4, s = w / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const col = cols[Math.floor(R() * cols.length)]; g.fillStyle = col; g.fillRect(i * s, j * s, s, s);
      g.strokeStyle = new THREE.Color(col).multiplyScalar(.62).getStyle(); g.lineWidth = 3; g.setLineDash([10, 8]); g.strokeRect(i * s + 10, j * s + 10, s - 20, s - 20); g.setLineDash([]);
      g.lineWidth = 3; g.strokeRect(i * s, j * s, s, s);
      if ((i + j) % 2) { g.fillStyle = '#f4ead2'; g.beginPath(); g.arc(i * s + s / 2, j * s + s / 2, 14, 0, 6.29); g.fill(); g.stroke(); }
    }
  });
}
function clockFaceTex() {
  return canvasTex(512, 512, (g, w) => {
    const c = w / 2;
    g.fillStyle = D('#efe4c8'); g.beginPath(); g.arc(c, c, c - 6, 0, 6.29); g.fill();
    g.strokeStyle = D('#3a2a30'); g.lineWidth = 10; g.stroke();
    g.lineWidth = 6; for (let k = 0; k < 60; k++) { const a = k / 60 * 6.283, r0 = k % 5 ? c - 34 : c - 58; g.lineWidth = k % 5 ? 3 : 9; g.beginPath(); g.moveTo(c + Math.sin(a) * r0, c - Math.cos(a) * r0); g.lineTo(c + Math.sin(a) * (c - 22), c - Math.cos(a) * (c - 22)); g.stroke(); }
    g.fillStyle = D('#3a2a30'); g.font = '700 64px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const [n, k] of [['XII', 0], ['III', 3], ['VI', 6], ['IX', 9]]) { const a = k / 12 * 6.283; g.fillText(n, c + Math.sin(a) * (c - 108), c - Math.cos(a) * (c - 108)); }
  });
}
function shadowTex() {                    // the thing behind the door: a long body with long fingers, as a shadow on the floor
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d');
  // x = 0 is the door, x = 1024 is the far end in the room; y across the door's width
  g.translate(1024, 0); g.scale(-1, 1);              // drawn with x = 0 at the door; the plane's u runs the other way
  g.filter = 'blur(10px)';
  g.fillStyle = 'rgba(255,255,255,1)';
  g.beginPath(); g.moveTo(0, 150); g.bezierCurveTo(260, 165, 430, 175, 560, 205); g.lineTo(560, 310); g.bezierCurveTo(430, 340, 260, 350, 0, 365); g.closePath(); g.fill();   // body
  g.beginPath(); g.ellipse(600, 258, 70, 58, 0, 0, 6.29); g.fill();                                                                                                       // head
  for (const [y0, y1, len] of [[150, 40, 1.0], [365, 470, .95]]) {                                                                                                          // two arms reaching in
    g.lineWidth = 34; g.strokeStyle = '#fff'; g.lineCap = 'round';
    g.beginPath(); g.moveTo(120, (y0 + 256) / 2); g.quadraticCurveTo(420, y1, 760 * len, y1); g.stroke();
    for (let k = -2; k <= 2; k++) { g.lineWidth = 12; g.beginPath(); g.moveTo(760 * len, y1); g.quadraticCurveTo(840 * len, y1 + k * 12, 960 * len, y1 + k * 26 + (y1 < 256 ? -6 : 6)); g.stroke(); }
  }
  g.filter = 'none';
  const t = new THREE.CanvasTexture(c); return t;
}

// ---------------------------------------------------------------- OUTSIDE (x = 0)
function buildOutside(scene) {
  const g = new THREE.Group(); scene.add(g);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(150, 48, 24), new THREE.MeshBasicMaterial({ map: skyTex(), side: THREE.BackSide, fog: false }));
  sky.material.map.wrapS = THREE.RepeatWrapping; g.add(sky);
  const moon = new THREE.Mesh(new THREE.CircleGeometry(5.2, 48), new THREE.MeshBasicMaterial({ color: HDR(2.1, 2.15, 2.5) }));
  moon.position.set(-40, 46, -100); moon.lookAt(0, 2, 10); g.add(moon);
  const moonHalo = glow(scene, [-40, 46, -99], '#a9b8ff', 40, .5); dyn.moonHalo = moonHalo;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), painted(grassTex())); ground.rotation.x = -Math.PI / 2; g.add(ground);
  const path = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 12), painted(stoneTex({ base: '#8a8496', seam: '#55506a', rep: [1, 6] }))); path.rotation.x = -Math.PI / 2; path.position.set(.5, .01, 6); g.add(path);
  // the house: blue-grey planks on a stone footing, a dark red roof, a chimney
  const planks = painted(woodTex({ base: '#5c6a8c', plank: 48, vertical: true, rep: [3, 1] }));
  box(g, 7, 3.6, 6, planks, 0, 2.05, -3);
  box(g, 7.2, .5, 6.2, painted(stoneTex({ base: '#7a7488', seam: '#4a4458', rep: [4, 1] })), 0, .25, -3);
  const tri = new THREE.Shape(); tri.moveTo(-4, 0); tri.lineTo(4, 0); tri.lineTo(0, 2.5); tri.closePath();
  const roof = new THREE.Mesh(new THREE.ExtrudeGeometry(tri, { depth: 6.8, bevelEnabled: false }), painted(woodTex({ base: '#6b3846', plank: 32, rep: [.4, .4] })));
  roof.position.set(0, 3.85, -6.4); g.add(roof);
  for (const s of [-1, 1]) { const r = box(g, 4.75, .12, 7.0, flat('#4a2632'), s * 2.0, 5.1, -3); r.rotation.z = s * -.558; }   // the two slopes' edges
  box(g, .7, 2.2, .7, painted(stoneTex({ base: '#8a7a80', rep: [1, 2] })), 2.2, 5.6, -4.2);
  // windows: the left one lit (the mother's candle), the right one dark
  const frameM = flat('#d9cdb0');
  for (const [x, lit] of [[-1.75, true], [1.9, false]]) {
    box(g, 1.25, 1.45, .14, frameM, x, 2.2, .02);
    const gl = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.2), new THREE.MeshBasicMaterial({ color: lit ? HDR(1.9, 1.2, .5) : new THREE.Color('#2e3866') }));
    gl.position.set(x, 2.2, .1); g.add(gl);
    box(g, .06, 1.2, .06, flat('#3a2a30'), x, 2.2, .13); box(g, 1.0, .06, .06, flat('#3a2a30'), x, 2.25, .13);
    box(g, 1.45, .1, .3, frameM, x, 1.42, .16);
    for (const s of [-1, 1]) { const sh = box(g, .5, 1.4, .06, painted(woodTex({ base: '#3e5a5a', vertical: true, plank: 40 })), x + s * .9, 2.2, .14); sh.rotation.y = s * .35; }
    if (lit) dyn.litWin = gl;
  }
  // the front door, a step, a little lantern hook (unlit)
  box(g, 1.25, 2.3, .14, frameM, .5, 1.4, .02);
  box(g, 1.05, 2.15, .1, painted(woodTex({ base: '#4a3036', vertical: true, plank: 48 })), .5, 1.35, .08);
  box(g, 1.6, .25, .6, painted(stoneTex({ base: '#8a8496' })), .5, .38, .3);
  // a bare tree near the lens (left) and a crooked fence (right)
  const bark = flat('#2e2840');
  const limb = (p0, p1, r) => { const len = p0.distanceTo(p1), c = new THREE.Mesh(new THREE.CylinderGeometry(r * .6, r, len, 7), bark); c.position.copy(p0).lerp(p1, .5); c.quaternion.setFromUnitVectors(V(0, 1, 0), p1.clone().sub(p0).normalize()); g.add(c); return c; };
  const T0 = V(-4.4, 0, 5.6), T1 = V(-4.2, 3.4, 5.4); limb(T0, T1, .26);
  const R = rng(17);
  const grow = (p, d, len, r, n) => { if (n === 0 || r < .02) return; const q = p.clone().addScaledVector(d, len); limb(p, q, r); for (let k = 0; k < 2; k++) { const nd = d.clone().applyAxisAngle(V(0, 0, 1), (k ? 1 : -1) * (.35 + R() * .4)).applyAxisAngle(V(0, 1, 0), (R() - .5) * 1.2).normalize(); grow(q, nd, len * .72, r * .62, n - 1); } };
  grow(T1, V(.25, 1, -.1).normalize(), 1.3, .17, 4); grow(V(-4.3, 2.4, 5.5), V(.9, .7, .1).normalize(), 1.1, .12, 3);
  for (let k = 0; k < 7; k++) { const p = box(g, .1, .95 + (k % 2) * .12, .1, painted(woodTex({ base: '#6a5a58' })), 2.4 + k * .9, .48, 4.2 - k * .2); p.rotation.z = (R() - .5) * .25; }
  for (const y of [.45, .8]) { const r = box(g, 6.4, .07, .06, painted(woodTex({ base: '#6a5a58' })), 5.1, y, 3.6); r.rotation.y = .22; }
  // light: hemisphere night fill, the moon (shadows), the lit window's warm pool
  const L = new THREE.Group();
  L.add(new THREE.HemisphereLight('#6a74c8', '#2c2450', 1.5));
  const mPos = V(0, 0, -2).addScaledVector(MOON_EXT, -40);
  const mk = keySpot('#a8b8ff', 2.4, mPos.toArray(), [0, 0, -2], .42, { near: 10, far: 90 }); L.add(mk); L.add(mk.target);
  const wl = new THREE.PointLight('#ffb466', 6, 7, 1.4); wl.position.set(-1.75, 2.1, .9); L.add(wl);
  scene.add(L); sets.out = { g, L };
  shadows(g); ground.receiveShadow = true;
}

// ---------------------------------------------------------------- ROOM (x ≈ 196 – 202.5)
function bed(g, { x, z0, len, w }, quilt, wood) {
  const fz = z0 + len;
  box(g, w + .1, 1.05, .08, wood, x, .525, z0 + .02);                          // headboard
  box(g, w + .1, .7, .08, wood, x, .35, fz);                                    // footboard
  for (const s of [-1, 1]) box(g, .06, .2, len, wood, x + s * (w / 2 + .02), .33, z0 + len / 2);   // rails
  box(g, w, .2, len - .1, flat('#e8e0d2'), x, MATT - .1, z0 + len / 2);          // mattress
  const pillow = box(g, w * .72, .06, .34, flat('#f2ece0'), x, MATT + .03, z0 + .25); pillow.userData.noShadow = true;
  for (const s of [-1, 1]) cyl(g, .045, .045, .12, wood, x + s * (w / 2 + .02), 1.1, z0 + .02, 10);   // knobs on the posts
  return { pillow };
}
function buildRoom(scene) {
  const g = new THREE.Group(); scene.add(g);
  const W_ = RX1 - RX0, D_ = RZ1 - RZ0;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W_, D_), painted(woodTex({ base: '#7a5440', plank: 64, rep: [W_ / 1.6, D_ / 1.6] }))); floor.rotation.x = -Math.PI / 2; floor.position.set(RXC, 0, 0); g.add(floor);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W_, D_), painted(woodTex({ base: '#5a4648', plank: 96, rep: [3, 3] }))); ceil.rotation.x = Math.PI / 2; ceil.position.set(RXC, RH, 0); g.add(ceil);
  for (const z of [-1.8, -.2, 1.4]) box(g, W_, .16, .2, painted(woodTex({ base: '#4a3436' })), RXC, RH - .08, z);
  const wp = painted(wallpaperTex());
  // back wall with the window (one piece with a hole: the moon only comes in through it)
  const WIN = [197.0, 1.25, 198.1, 2.2];
  const back = holedWall(W_, RH, [WIN[0] - RXC, WIN[1], WIN[2] - RXC, WIN[3]], painted(wallpaperTex()));
  back.material.map.repeat.set(1 / 1.3, 1 / 1.3); back.position.set(RXC, 0, RZ0); back.castShadow = true; g.add(back);
  const left = new THREE.Mesh(new THREE.PlaneGeometry(D_, RH), wp); left.rotation.y = Math.PI / 2; left.position.set(RX0, RH / 2, 0); g.add(left);
  const front = new THREE.Mesh(new THREE.PlaneGeometry(W_, RH), wp); front.rotation.y = Math.PI; front.position.set(RXC, RH / 2, RZ1); g.add(front);
  // right wall with the front door (a hole the door leaf fills; 3 cm gap under the leaf)
  const right = holedWall(D_, RH, [DOOR.z0, 0, DOOR.z1, DOOR.h], painted(wallpaperTex()));
  right.material.map.repeat.set(1 / 1.3, 1 / 1.3); right.rotation.y = -Math.PI / 2; right.position.set(RX1, 0, 0); right.castShadow = true; g.add(right);
  // wooden wainscot on every wall, 5 cm proud, with a moulding
  const wain = painted(woodTex({ base: '#6a4a3e', plank: 48, vertical: true, rep: [4, 1] })), mould = flat('#8a6248');
  box(g, W_, .9, .04, wain, RXC, .45, RZ0 + .05); box(g, W_, .06, .08, mould, RXC, .92, RZ0 + .06);
  box(g, .04, .9, D_, wain, RX0 + .05, .45, 0); box(g, .08, .06, D_, mould, RX0 + .06, .92, 0);
  for (const [z0, z1] of [[RZ0, DOOR.z0 - .12], [DOOR.z1 + .12, RZ1]]) { box(g, .04, .9, z1 - z0, wain, RX1 - .05, .45, (z0 + z1) / 2); box(g, .08, .06, z1 - z0, mould, RX1 - .06, .92, (z0 + z1) / 2); }
  // the window: casing, cross bars, sill, curtains; outside a painted night with a bare branch
  const casing = flat('#cdbf9e');
  const [wx0, wy0, wx1, wy1] = WIN, wxc = (wx0 + wx1) / 2, wyc = (wy0 + wy1) / 2;
  box(g, wx1 - wx0 + .16, .08, .14, casing, wxc, wy1 + .04, RZ0 + .02); box(g, wx1 - wx0 + .16, .08, .14, casing, wxc, wy0 - .04, RZ0 + .02);
  for (const x of [wx0, wx1]) box(g, .08, wy1 - wy0, .14, casing, x + Math.sign(x - wxc) * .04, wyc, RZ0 + .02);
  box(g, .04, wy1 - wy0, .04, flat('#3a2a30'), wxc, wyc, RZ0 - .03); box(g, wx1 - wx0, .04, .04, flat('#3a2a30'), wxc, wyc + .1, RZ0 - .03);
  box(g, wx1 - wx0 + .34, .06, .24, casing, wxc, wy0 - .09, RZ0 + .1);
  const outside = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.4), new THREE.MeshBasicMaterial({ map: canvasTex(512, 448, (c, w, h) => {
    const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, D('#1a2050')); gr.addColorStop(1, D('#3a3a72')); c.fillStyle = gr; c.fillRect(0, 0, w, h);
    c.fillStyle = D('#e8ecff'); c.beginPath(); c.arc(w * .3, h * .3, 34, 0, 6.29); c.fill();                     // the moon, low in the corner
    c.strokeStyle = D('#14102a'); c.lineCap = 'round';
    for (const [x0, y0, x1, y1, lw] of [[w, h * .15, w * .55, h * .42, 16], [w * .7, h * .32, w * .52, h * .18, 9], [w * .6, h * .38, w * .4, h * .55, 7], [w * .8, h * .28, w * .78, h * .02, 7]]) { c.lineWidth = lw; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); }
    c.fillStyle = D('#1c1838'); c.fillRect(0, h * .82, w, h * .18);
  }) }));
  outside.position.set(wxc, wyc, RZ0 - .35); g.add(outside);
  const moonDisc = new THREE.Mesh(new THREE.CircleGeometry(.07, 24), new THREE.MeshBasicMaterial({ color: HDR(1.8, 1.85, 2.2) })); moonDisc.position.set(wxc - .26, wyc + .25, RZ0 - .34); g.add(moonDisc);
  const curtain = painted(canvasTex(128, 512, (c, w, h) => { c.fillStyle = '#8a4050'; c.fillRect(0, 0, w, h); c.strokeStyle = '#6a2c3a'; c.lineWidth = 3; for (let x = 12; x < w; x += 28) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); } }));
  for (const s of [-1, 1]) box(g, .34, 1.35, .05, curtain, wxc + s * (wx1 - wx0) / 2 + s * .22, wyc + .05, RZ0 + .12);
  box(g, (wx1 - wx0) + 1.0, .04, .04, flat('#5a3a2a'), wxc, wy1 + .2, RZ0 + .14);
  // the two beds, the nightstand with the candle, a rug, a wardrobe, a coat on a hook by the door
  const wood = painted(woodTex({ base: '#7a4a32', plank: 64 }));
  dyn.kidBed = bed(g, KID_BED, quiltTex('#4f86c6', '#7ab0d8', '#e0b84a'), wood);
  dyn.momBed = bed(g, MOM_BED, quiltTex('#b8505a', '#d98a6a', '#6a8ac8'), wood);
  // blankets: their head edge stops under each sleeper's chin
  const blanket = (b, z0, tex) => { const len = b.z0 + b.len - z0; const m = box(g, b.w + .06, .12, len, painted(tex), b.x, MATT + .07, z0 + len / 2); return m; };
  dyn.kidBlanket = blanket(KID_BED, KID_HIP.z - .3, quiltTex('#4f86c6', '#7ab0d8', '#e0b84a'));
  dyn.momBlanket = blanket(MOM_BED, MOM_HIP.z - .44, quiltTex('#b8505a', '#d98a6a', '#6a8ac8'));
  for (const [b, z] of [[KID_BED, KID_HIP.z - .3], [MOM_BED, MOM_HIP.z - .44]]) { const fold = box(g, b.w + .08, .05, .12, flat('#f2ece0'), b.x, MATT + .135, z + .06); fold.userData.noShadow = true; }   // the turned-down sheet
  const ns = { x: CANDLE.x, z: CANDLE.z };
  box(g, .5, .56, .42, painted(woodTex({ base: '#6a4030' })), ns.x, .28, ns.z + .02);
  box(g, .54, .04, .46, painted(woodTex({ base: '#8a5a3a' })), ns.x, .58, ns.z + .02);
  box(g, .4, .14, .02, flat('#5a3424'), ns.x, .4, ns.z + .24);
  cyl(g, .2, .18, .28, painted(woodTex({ base: '#7a4a2a' })), MOM_SIT.x, .14, MOM_SIT.z - .05, 16);       // her stool
  const brass = flat('#d0a040', { emissive: '#3a2808' });
  cyl(g, .07, .08, .02, brass, CANDLE.x, .61, CANDLE.z, 20); cyl(g, .015, .02, .06, brass, CANDLE.x, .65, CANDLE.z, 12);
  const wax = cyl(g, .022, .022, .14, flat('#f4eedd'), CANDLE.x, .75, CANDLE.z, 14); wax.userData.noShadow = true;
  const flame = new THREE.Mesh(kandilParts.flame(), new THREE.MeshBasicMaterial({ color: HDR(3.2, 2.0, .6) })); flame.position.set(CANDLE.x, .825, CANDLE.z); flame.scale.setScalar(.75); g.add(flame); dyn.flame = flame;
  const wick = cyl(g, .002, .002, .02, flat('#1a1418'), CANDLE.x, .83, CANDLE.z, 5); wick.userData.noShadow = true;
  dyn.flameTip = V(CANDLE.x, .9, CANDLE.z);
  // a small book and a cup on the nightstand
  box(g, .16, .03, .22, flat('#3a5a8a'), ns.x - .12, .615, ns.z + .08, .3);
  cyl(g, .035, .03, .07, flat('#e8e0d0'), ns.x + .15, .635, ns.z + .1, 14);
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.5), painted(carpetTex({ base: '#7a3442', band: '#c89a4a', rows: 2 }))); rug.rotation.x = -Math.PI / 2; rug.position.set(199.3, .005, -.4); g.add(rug);
  const ward = box(g, .55, 2.1, 1.2, painted(woodTex({ base: '#5a3a2e', vertical: true, plank: 96 })), RX0 + .3, 1.05, 1.6);
  box(g, .04, 1.7, .5, painted(woodTex({ base: '#6a4636', vertical: true })), RX0 + .59, 1.1, 1.32); box(g, .04, 1.7, .5, painted(woodTex({ base: '#6a4636', vertical: true })), RX0 + .59, 1.1, 1.88);
  box(g, .08, .32, .03, brass, RX1 - .06, 1.7, DOOR.z1 + .45);                   // coat hook + the mother's shawl
  const shawl = box(g, .05, .9, .42, painted(canvasTex(128, 256, (c, w, h) => { c.fillStyle = '#5a6a3a'; c.fillRect(0, 0, w, h); c.strokeStyle = '#3a4a24'; c.lineWidth = 6; for (let y = 20; y < h; y += 40) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); } })), RX1 - .1, 1.3, DOOR.z1 + .45);
  shawl.userData.noShadow = true;
  // the clock above the nightstand: hands are meshes so they can show 9:30 at bedtime and 3:00 at night
  box(g, .36, .56, .08, painted(woodTex({ base: '#6a3a28', vertical: true })), CLOCK.x, CLOCK.y - .06, CLOCK.z + .02);
  const face = new THREE.Mesh(new THREE.CircleGeometry(.135, 48), new THREE.MeshBasicMaterial({ map: clockFaceTex(), color: '#b8c0dc' })); face.position.set(CLOCK.x, CLOCK.y, CLOCK.z + .065); g.add(face); dyn.clockFace = face;
  const hand = (len, wid, col) => { const p = new THREE.Group(); p.position.set(CLOCK.x, CLOCK.y, CLOCK.z + .072); const m = new THREE.Mesh(new THREE.PlaneGeometry(wid, len), new THREE.MeshBasicMaterial({ color: col })); m.position.y = len * .4; p.add(m); g.add(p); return p; };
  dyn.hH = hand(.075, .012, '#2a1a24'); dyn.hM = hand(.11, .008, '#2a1a24'); dyn.hS = hand(.115, .003, '#8a2030'); dyn.hS.position.z += .002;
  const pend = new THREE.Group(); pend.position.set(CLOCK.x, CLOCK.y - .16, CLOCK.z + .07); g.add(pend);
  const rod = new THREE.Mesh(new THREE.PlaneGeometry(.008, .14), new THREE.MeshBasicMaterial({ color: '#b08a3a' })); rod.position.y = -.07; pend.add(rod);
  const bob = new THREE.Mesh(new THREE.CircleGeometry(.03, 20), new THREE.MeshBasicMaterial({ color: '#d0a040' })); bob.position.y = -.15; pend.add(bob); dyn.pend = pend;
  // the front door: a leaf with raised panels, an iron bolt, a keyhole; a cold light outside shows through the gap under it
  const doorM = painted(woodTex({ base: '#6a4434', vertical: true, plank: 56 }));
  const leaf = new THREE.Group(); leaf.position.set(RX1, 0, DOOR.z0); g.add(leaf);                            // hinge at z0
  const dw = DOOR.z1 - DOOR.z0;
  const lm = box(leaf, .07, DOOR.h - .03, dw - .01, doorM, 0, .03 + (DOOR.h - .03) / 2, dw / 2);
  for (const [y, h] of [[.55, .7], [1.5, .8]]) for (const dz of [-.22, .22]) box(leaf, .03, h, .3, doorM, -.045, y, dw / 2 + dz);
  box(leaf, .03, .05, .28, flat('#2a2630'), -.05, 1.15, dw - .25); box(leaf, .04, .07, .05, flat('#2a2630'), -.055, 1.15, dw - .1);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(.035, 14, 10), brass); knob.position.set(-.07, 1.0, dw - .12); leaf.add(knob);
  const keyhole = new THREE.Mesh(new THREE.PlaneGeometry(.012, .03), new THREE.MeshBasicMaterial({ color: HDR(.4, .45, .55) })); keyhole.rotation.y = -Math.PI / 2; keyhole.position.set(-.072, .92, dw - .12); leaf.add(keyhole); dyn.keyhole = keyhole;
  dyn.leaf = leaf;
  for (const [h, z] of [[DOOR.h + .1, DOOR.z0 - .06], [DOOR.h + .1, DOOR.z1 + .06]]) box(g, .1, h, .1, painted(woodTex({ base: '#5a3a2c', vertical: true })), RX1 - .03, h / 2, z);
  box(g, .1, .1, dw + .22, painted(woodTex({ base: '#5a3a2c' })), RX1 - .03, DOOR.h + .05, (DOOR.z0 + DOOR.z1) / 2);
  // behind the door: the cold light that leaks through the gap (only the 3 cm under the leaf shows it)
  const outM = new THREE.MeshBasicMaterial({ color: HDR(1.2, 1.4, 1.75) });
  const outL = new THREE.Mesh(new THREE.PlaneGeometry(1.6, .5), outM); outL.rotation.y = -Math.PI / 2; outL.position.set(RX1 + .25, .2, .3); g.add(outL); dyn.outLight = outM;
  const outFloor = new THREE.Mesh(new THREE.PlaneGeometry(.6, 1.6), new THREE.MeshBasicMaterial({ color: '#0a0a14' })); outFloor.rotation.x = -Math.PI / 2; outFloor.position.set(RX1 + .3, 0, .3); g.add(outFloor);
  // the feet of whatever stands outside: two dark blocks that break the strip of light at the end
  dyn.feet = [-.18, .2].map(dz => { const f = box(g, .16, .05, .14, flat('#06050a'), RX1 + .14, .025, .3 + dz); f.visible = false; f.userData.noShadow = true; return f; });
  // the spill of that light on the floor (an additive decal) and the creeping shadow over it (a dark decal)
  const spillC = document.createElement('canvas'); spillC.width = 256; spillC.height = 256; const sg = spillC.getContext('2d');
  const gr = sg.createLinearGradient(256, 0, 0, 0); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.1, 'rgba(255,255,255,.7)'); gr.addColorStop(.5, 'rgba(255,255,255,.3)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  sg.fillStyle = gr; sg.beginPath(); sg.moveTo(256, 30); sg.lineTo(0, 0); sg.lineTo(0, 256); sg.lineTo(256, 226); sg.closePath(); sg.fill();
  const spill = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 1.7), addBlend(new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(spillC), color: '#9fb6ff', opacity: 0 })));
  spill.rotation.x = -Math.PI / 2; spill.position.set(RX1 - 1.5, .006, .3); spill.layers.set(1); spill.renderOrder = 2; scene.add(spill); dyn.spill = spill;
  const shGeo = new THREE.PlaneGeometry(3.2, 1.6); shGeo.translate(-1.6, 0, 0);
  const shM = new THREE.MeshBasicMaterial({ color: '#120c1c', alphaMap: shadowTex(), transparent: true, opacity: 0, depthWrite: false });
  const shadow = new THREE.Mesh(shGeo, shM); shadow.rotation.x = -Math.PI / 2; shadow.position.set(RX1, .008, .3); shadow.layers.set(1); shadow.renderOrder = 3; scene.add(shadow); dyn.creep = shadow;
  dyn.creep.scale.set(.001, 1, 1);
  // light
  const L = new THREE.Group();
  const hemi = new THREE.HemisphereLight('#7a84d8', '#3a2c58', 1.3); L.add(hemi); dyn.hemi = hemi;
  const winGobo = gobo((c, s) => { c.fillStyle = '#fff'; c.fillRect(s * .18, s * .18, s * .64, s * .64); c.fillStyle = '#000'; c.fillRect(s * .485, 0, s * .03, s); c.fillRect(0, s * .43, s, s * .03); });
  const moon = keySpot('#9fb2ff', 5.0, [196.4, 4.6, -7.2], [198.35, .25, -1.1], .3, { map: winGobo, size: 2048, near: 2, far: 16, penumbra: .25 });
  L.add(moon); L.add(moon.target); dyn.moon = moon;
  const cl = new THREE.PointLight('#ffb466', 5.5, 6, 1.3); cl.position.set(CANDLE.x, .92, CANDLE.z + .05); cl.castShadow = true;
  cl.shadow.mapSize.set(1024, 1024); cl.shadow.camera.near = .05; cl.shadow.camera.far = 8; cl.shadow.bias = -.002; cl.shadow.normalBias = .03; cl.shadow.radius = 4; L.add(cl); dyn.candleL = cl;
  const fillL = new THREE.PointLight('#7f8ee8', 0, 6, 1.2); fillL.position.set(199.4, 2.6, .6); L.add(fillL); dyn.fill = fillL;
  const fill2 = new THREE.PointLight('#6a78d8', 0, 3.6, 1.2); fill2.position.set(201.2, 2.4, 1.3); L.add(fill2); dyn.fill2 = fill2;   // moonlight bounced off the floor
  const dl = new THREE.PointLight('#a9c0ff', 0, 3.4, 1.4); dl.position.set(RX1 - .15, .1, .3); L.add(dl); dyn.doorL = dl;
  scene.add(L); sets.room = { g, L };
  shadows(g); floor.receiveShadow = true;
  dyn.moonBeam = beam(scene, [wxc, wyc, RZ0 - .05], [198.6, .1, -.9], { r0: .55, r1: 1.0, color: '#a9bcff', strength: .12 });
  dyn.candleGlow = glow(scene, [CANDLE.x, .84, CANDLE.z], '#ffb060', .5, .35);
}

// ---------------------------------------------------------------- CAST (the same two models in every shot)
export const LOOK = {
  anne: { hat: 'topuz', hatColor: '#5a3438', cloth: '#7d3a5e', body: 'robe', trim: false, sash: '#d8a85a', height: 1.62, headW: 268, headH: 250 },
  cocuk: { hat: 'tutam', hatColor: '#4a3024', cloth: '#4f7fc4', pattern: 'stripes', buttons: '#f2e6c8', height: 1.1, headW: 262, headH: 246 },
};

// ---------------------------------------------------------------- a card that lies down: it pivots on its HIP point
// th = the card's pitch (0 = upright, -π/2 = lying on its back, head toward -z). Lying cards stop facing the camera.
function pose(toon, hip, th, cam, tint, hipY = 620) {
  const l = (1000 - hipY) * toon.px;
  const ryB = Math.atan2(cam.position.x - hip.x, cam.position.z - hip.z);
  const k = S(clamp((-th - .3) / .8, 0, 1));
  const ry = lerpAng(ryB, 0, k);
  const ox = hip.x - l * Math.sin(th) * Math.sin(ry), oy = hip.y - l * Math.cos(th), oz = hip.z - l * Math.sin(th) * Math.cos(ry);
  toon.place(ox, oy, oz, cam, tint, 1, th);
  toon.mesh.rotation.y = ry; toon.caster.rotation.copy(toon.mesh.rotation);
  toon.caster.visible = th > -.6; toon.shadow.visible = th > -.05;
}

// ---------------------------------------------------------------- CAMERA
let K1, K2, KN;                   // knock times
function cameraPath() {
  const keys = [
    // outside: the old house under the moon -> push to the lit window
    { t: 0, pos: [1.3, 1.35, 12.5], look: [-.2, 2.3, 0], fov: 50, creep: .28, drift: .06 },
    { t: W('evde') + .2, dur: 1.7, pos: [-1.3, 2.05, 4.4], look: [-1.7, 2.05, 0], fov: 44, creep: .3, drift: .03 },
    // bedtime by the candle
    { t: LS(1) + .15, dur: .34, move: 'whip', pos: [198.05, 1.3, 1.3], look: [198.0, 1.0, -2.0], fov: 50, creep: .27, drift: .04 },
    { t: W('kural') + .1, dur: 1.3, pos: [198.0, 1.25, .45], look: [197.95, 1.05, -2.0], fov: 46, creep: .25, drift: .03 },
    { t: LS(2) + .05, dur: .7, pos: [198.1, 1.45, .3], look: [198.4, 1.4, -1.8], fov: 44, creep: .3, drift: .02 },
    { t: LS(3), dur: .45, pos: [197.6, 1.08, -.8], look: [197.45, 1.0, -2.15], fov: 40, creep: .3, drift: .02 },
    { t: LS(4), dur: .45, pos: [198.2, 1.45, .15], look: [198.4, 1.4, -1.8], fov: 40, creep: .32, drift: .02 },
    { t: LE(4) + .55, dur: .6, pos: [198.8, .98, -1.95], look: [198.55, .8, -2.72], fov: 40, creep: .3, drift: .02 },     // the candle goes out
    // 3 a.m.
    { t: LS(5), move: 'cut', pos: [198.55, 2.1, -2.3], look: [198.55, 2.14, -2.95], fov: 40, creep: .3, drift: .015 },
    { t: W('çocuk', 2) - .05, dur: .9, pos: [197.45, 1.75, -1.2], look: [197.45, .55, -2.5], fov: 44, creep: .28, drift: .02 },
    { t: LS(6) + .1, dur: 1.1, pos: [198.3, 1.55, 2.4], look: [200.6, .8, -1.2], fov: 60, creep: .22, drift: .05 },
    { t: K1 + .02, dur: .3, move: 'whip', pos: [201.2, 1.05, 1.5], look: [202.5, 1.0, .3], fov: 46, creep: .25, drift: .02 },
    { t: K1 + 1.75, dur: .3, move: 'whip', pos: [198.0, 1.15, -.9], look: [197.45, .95, -2.2], fov: 44, creep: .28, drift: .02 },
    { t: LS(7) + .5, dur: 1.4, pos: [199.3, 1.35, 1.5], look: [198.5, .85, -1.5], fov: 56, creep: .22, drift: .04 },
    { t: LS(8), dur: 1.0, pos: [199.0, 1.2, 2.6], look: [201.5, .95, 0], fov: 54, creep: .3, drift: .03 },
    { t: LS(9) - .1, dur: .8, pos: [200.0, 1.05, 1.3], look: [200.95, .95, -.1], fov: 42, creep: .28, drift: .02 },
    { t: LS(10), dur: .38, move: 'whip', pos: [199.6, 1.55, -.35], look: [199.6, .55, -2.35], fov: 44, creep: .28, drift: .02 },
    { t: LS(11), dur: .36, move: 'whip', pos: [200.2, 1.1, 1.6], look: [202.5, 1.0, .3], fov: 44, creep: .35, drift: .02 },
    { t: K2 + .05, dur: .4, pos: [201.35, 1.0, 1.1], look: [202.5, 1.0, .3], fov: 44, creep: .25, drift: .02 },
    { t: LS(12) + .3, dur: 1.2, pos: [199.4, 1.1, 2.0], look: [201.4, .95, -.1], fov: 50, creep: .28, drift: .03 },
    { t: W('yavaşça') + .1, dur: 1.5, pos: [201.4, 1.45, 1.3], look: [199.9, .7, -1.6], fov: 52, creep: .22, drift: .03 },
    { t: W('uyandırdı.') + .2, dur: 1.0, pos: [200.6, 1.5, -.05], look: [200.15, .8, -1.9], fov: 48, creep: .28, drift: .02 },
    { t: LS(15) - .05, dur: .4, pos: [199.95, 1.05, -.4], look: [200.55, 1.0, -1.55], fov: 42, creep: .3, drift: .02 },
    { t: LS(16), dur: .8, pos: [199.8, 1.35, .1], look: [199.7, 1.12, -2.0], fov: 46, creep: .4, drift: .02 },
    // the shadow under the door; the boy's own voice; both freeze; black
    { t: MK.shadow + .6, dur: 1.0, pos: [199.6, .85, 2.0], look: [201.9, .1, .3], fov: 52, creep: .3, drift: .02 },
    { t: LS(17), dur: 2.8, pos: [200.9, .9, 1.25], look: [202.3, .35, .3], fov: 46, creep: .3, drift: .015 },
    { t: W('Kapıyı', 4) - .05, move: 'cut', pos: [200.05, 1.35, 1.8], look: [200.05, 1.05, -1.8], fov: 50, creep: .4, drift: .02 },
  ];
  // this story's holds are long (3-5 s): at the style's 0.25 %/frame the lens would close in by a third on one face
  for (const k of keys) k.creep = (k.creep ?? .25) * .5;
  const cp = new CamPath(keys, { fps: FPS });
  for (const k of [...K1s, ...K2s]) cp.kick(k + .02, .55);
  return cp;
}
let K1s, K2s, K3s;

// ---------------------------------------------------------------- SETUP
export async function setup(ctx) {
  C = ctx;
  const full = await (await fetch('/stories/' + NAME + '/voice/words.json')).json();
  const words = full.words;
  const norm = s => s.toLocaleLowerCase('tr-TR').replace(/[^\p{L}\p{N}]/gu, '');
  W = (w, n = 1) => { let k = 0; for (const x of words) if (norm(x.word) === norm(w) && ++k === n) return x.start; throw new Error('word not found: ' + w + ' ' + n); };
  LS = i => words.find(x => x.line === i).start;
  LE = i => { let e = 0; for (const x of words) if (x.line === i) e = x.end; return e; };
  MK = full.marks;
  SPK = t => { for (const x of words) if (t >= x.start - .02 && t < x.end + .12) return x.spk; return null; };
  DUR = Math.round(full.end * FPS) / FPS;
  K1 = MK.knock1 + .08; K2 = MK.knock2 + .08; KN = MK.black + .55;
  K1s = [K1, K1 + .78, K1 + 1.56]; K2s = [K2, K2 + .62, K2 + 1.24]; K3s = [KN, KN + .66, KN + 1.32];
  dyn.groups = groupWords(words).map(g => ({ ...g, spk: SPK(g.start + .01), until: Math.min(g.until, g.end + .6) }));   // no caption hangs over a long silence
  const { scene } = ctx;
  scene.background = new THREE.Color('#141634');
  buildOutside(scene); buildRoom(scene);
  cast.anne = new Toon(LOOK.anne, scene);
  cast.anneSit = new Toon({ ...LOOK.anne, body: 'sit' }, scene);       // the same woman, sitting on the edge of the bed
  cast.cocuk = new Toon(LOOK.cocuk, scene);
  dyn.arm = new Arm3D(scene, cast.cocuk);
  dyn.cam = cameraPath();
  // smoke: mist outside, the candle's last smoke, dust in the moonbeam, dust shaken off the door frame by the knocks
  smokes.mist = new Smoke(scene, { color: '#9a98c0', maxPoints: 1400, H: ctx.H });
  const R = rng(5);
  for (let i = 0; i < 10; i++) { const x0 = -8 + R() * 14, z0 = -1 + R() * 12, sp = .03 + R() * .03;
    smokes.mist.wisps.push({ n: 120, size: 1.6, alpha: .1, speed: sp, seed: i, on: t => t < LS(1) + .2, path: (u, t) => [x0 + u * 6 - 3 + Math.sin(t * .3 + i) * .5, .25 + Math.sin(u * 7 + i) * .12, z0 + Math.sin(u * 3 + t * .2) * .6] }); }
  smokes.candle = new Smoke(scene, { color: '#b9adb8', maxPoints: 300, H: ctx.H });
  smokes.candle.wisps.push({ n: 70, size: .05, alpha: .45, speed: .28, on: t => t > dyn.tOut && t < LS(5),
    fade: t => 1 - ramp(t, dyn.tOut + 1.0, LS(5)),
    path: (u, t) => [CANDLE.x + Math.sin(u * 9 + t * 2.4) * .03 * (1 + u * 4), .85 + u * .7, CANDLE.z + Math.cos(u * 7 + t * 1.7) * .02 * (1 + u * 3)] });
  smokes.motes = new Smoke(scene, { color: '#dfe6ff', maxPoints: 500, H: ctx.H, additive: true, near: 1.2 });
  const hash = (i, k) => { const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };
  smokes.motes.wisps.push({ n: 160, size: .006, alpha: .45, speed: .04, on: t => t > LS(1),
    path: (u, t, i) => { const a = hash(i, 1); const p = V(197.55, 1.7, -2.95).lerp(V(198.6, .1, -.9), a); return [p.x + (hash(i, 2) - .5) * .8 + Math.sin(t * .4 + i) * .05, p.y + (hash(i, 3) - .5) * .5 + (u - .5) * .3, p.z + (hash(i, 4) - .5) * .7]; } });
  smokes.dust = new Smoke(scene, { color: '#c8c0d8', maxPoints: 400, H: ctx.H });
  const allKnocks = [...K1s, ...K2s];
  smokes.dust.wisps.push({ n: 120, size: .02, alpha: .5, speed: 0, on: t => allKnocks.some(k => t > k && t < k + 1.2),
    path: (u, t, i) => { const k = allKnocks.filter(k => t > k).pop(); const dt = t - k, h = hash(i, 5); return [RX1 - .08 - hash(i, 6) * .2, DOOR.h + .05 - dt * (.6 + h * .8) - 1.5 * dt * dt, DOOR.z0 + hash(i, 7) * (DOOR.z1 - DOOR.z0)]; },
    fade: t => { const k = allKnocks.filter(k => t > k).pop() ?? 0; return 1 - clamp((t - k) / 1.2, 0, 1); } });
  // when the candle goes out: just after "Sadece söz ver." — she blows it out
  dyn.tOut = LE(4) + .75;
  // ---- sound cue table for audio/mix_korku.py
  const cue = (t, type, extra = {}) => CUES.push({ t: +t.toFixed(3), type, ...extra });
  cue(0, 'night', { dur: LS(1) + .3 });
  cue(0, 'lullaby', { dur: LS(5) - .3 });
  for (const t of [LS(1) + .15, K1 + .02, K1 + 1.75, LS(10), LS(11)]) cue(t - .2, 'whoosh');
  cue(LS(1), 'room', { dur: MK.black - LS(1) });
  cue(LS(1), 'candle', { dur: dyn.tOut - LS(1) });
  cue(dyn.tOut - .25, 'blow');
  cue(LS(5) - .05, 'hit');
  cue(LS(5), 'clock', { dur: LS(6) + 2 - LS(5) });
  for (let k = 0; k < 3; k++) cue(W('üçte', 2) + .1 + k * 1.0, 'chime');
  cue(LS(5), 'drone', { dur: MK.black - LS(5) + .1 });
  allKnocks.forEach((t, i) => cue(t, 'knock', { g: i < 3 ? .9 : 1.0 }));
  cue(K1 + .5, 'heart', { dur: LS(9) - K1, bpm: 100 });
  cue(K2 + .2, 'heart', { dur: LE(13) - K2, bpm: 112 });
  cue(MK.shadow, 'heart', { dur: MK.black - MK.shadow + .1, bpm: 124 });
  for (const t of [LS(8) - .15, LS(10) - .1, LS(12) - .15, LS(14) - .15]) cue(t, 'sting', { g: .6 });
  cue(LS(17) - .1, 'sting', { g: 1 });
  cue(MK.shadow, 'creep', { dur: LS(17) - MK.shadow + 2.6 });
  for (let k = 0; k < 6; k++) cue(W('yataktan') + .7 + k * .45, 'creak', { g: .35 + (k % 2) * .2 });
  for (let k = 0; k < 4; k++) cue(W('yavaşça') + .1 + k * .48, 'creak', { g: .3 + (k % 2) * .2 });
  cue(W('Kapıyı', 4) - .05, 'hit');
  cue(MK.black, 'cutblack');
  K3s.forEach(t => cue(t, 'knock', { g: 1.15, dry: true }));
}

// ---------------------------------------------------------------- PER FRAME
const GRADE = { out: [.96, .98, 1.06], warm: [1.03, .99, .97], dark: [.93, .97, 1.08] };
const FACE = { out: [.94, .95, 1.0], warm: [1, .985, .955], dark: [.9, .93, 1.0] };
const NIGHT = '#d4cff0', WARM = '#ffb45a', MOONC = '#b8c8ff';
export function frame(t, ctx) {
  const { cam, env } = ctx;
  const cp = dyn.cam.apply(cam, t);
  const where = cam.position.x < 100 ? 'out' : 'room';
  for (const s of ['out', 'room']) { sets[s].g.visible = sets[s].L.visible = s === where; }
  dyn.moonHalo.visible = where === 'out';
  const night = t >= LS(5);                                         // after the cut to the clock: 3 a.m.
  const mood = where === 'out' ? 'out' : night ? 'dark' : 'warm';
  const tint = FACE[mood].map((v, i) => v / GRADE[mood][i]);
  const A = t => t - 2 / FPS;                                       // acting lands two frames before its word
  const bl = (seed, ...swaps) => blinkAt(t, seed, swaps, FPS);
  const spk = SPK(t);
  // ---- room dynamics
  const out = clamp((t - dyn.tOut) / .25, 0, 1);                    // the candle dies
  const fl = 1 + .14 * Math.sin(t * 31) * Math.sin(t * 17) + .06 * Math.sin(t * 53);
  dyn.flame.visible = out < 1; dyn.flame.scale.set(.75 * (1 - out), .75 * fl * (1 - out * .7), .75 * (1 - out));
  dyn.candleL.intensity = night ? 0 : 5.5 * (.92 + .08 * fl) * (1 - out);
  dyn.candleGlow.visible = where === 'room' && out < 1; dyn.candleGlow.material.opacity = .35 * (1 - out);
  dyn.hemi.intensity = night ? 2.1 : lerpN(1.3, 1.0, out);
  dyn.moon.intensity = night ? 11 : 4.0;
  dyn.fill.intensity = night ? 2.4 : 0; dyn.fill2.intensity = night ? 1.8 : 0;
  // the light under the door: it comes on with the first knock, flickers like something moves behind it
  const dOn = ramp(t, K1 - .6, K1) * (t < MK.black ? 1 : 0);
  const blocked = ramp(t, MK.shadow + .3, LS(17));
  const fk = .85 + .15 * Math.sin(t * 7.3) * Math.sin(t * 2.1);
  dyn.doorL.intensity = 4.0 * dOn * fk * (1 - .4 * blocked);
  dyn.outLight.color.setRGB(1.2, 1.4, 1.75).multiplyScalar(Math.max(.02, dOn * fk));
  dyn.spill.material.opacity = .85 * dOn * fk * (1 - .25 * blocked); dyn.spill.visible = where === 'room';
  dyn.keyhole.material.color.setRGB(.4, .45, .55).multiplyScalar(.3 + 3 * dOn * fk);
  dyn.feet.forEach(f => { f.visible = blocked > .05; });
  const grow = ramp(t, MK.shadow + .3, LS(17) + .2);
  dyn.creep.visible = where === 'room' && grow > 0; dyn.creep.scale.set(Math.max(.001, grow), 1, 1 + .1 * grow); dyn.creep.material.opacity = .92 * Math.min(1, grow * 3);
  // the door shudders at every knock
  let shake = 0; for (const k of [...K1s, ...K2s]) { const d = t - k; if (d >= 0 && d < .25) shake += Math.sin(d * 90) * Math.exp(-d * 18); }
  dyn.leaf.rotation.y = shake * .012; dyn.leaf.position.x = RX1 + shake * .006;
  dyn.moonBeam.visible = where === 'room'; dyn.moonBeam.material.uniforms.uT.value = t;
  // the clock: 9:30 at bedtime, 3:00 at night (the second hand ticks, the pendulum swings)
  const sec = Math.floor(t - LS(5) + 2);
  if (!night) { dyn.hH.rotation.z = -(9.5 / 12) * Math.PI * 2; dyn.hM.rotation.z = -.5 * Math.PI * 2; dyn.hS.rotation.z = -(Math.floor(t) % 60) / 60 * Math.PI * 2; }
  else { dyn.hH.rotation.z = -(3 + sec / 3600) / 12 * Math.PI * 2; dyn.hM.rotation.z = -(sec / 3600) * Math.PI * 2; dyn.hS.rotation.z = -(sec % 60) / 60 * Math.PI * 2; }
  dyn.pend.rotation.z = .22 * Math.sin(t * Math.PI);
  dyn.clockFace.material.color.set(night ? '#a8b2d6' : '#e8d8b8');
  // ---- cast
  for (const c of Object.values(cast)) c.hide();
  dyn.arm.hide();
  if (where === 'room') {
    const talking = who => spk === who ? flap(env, t) : 0;
    const lit = night ? -1 : 1;                                     // the candle is right of the beds, the window left
    const rim = night ? { color: MOONC, a: .3 } : { color: WARM, a: .42 };
    const shadeC = night ? '#c7c6ee' : NIGHT;
    // ---- the boy
    const kid = cast.cocuk; kid.show();
    const sweat = night && t > K1 ? .5 + .5 * (t > LS(17)) : 0;
    let kHip, kTh = -.25, kExpr = 'neutral', kLook = 0, kLookY = 0, kBlink = bl(2), kBob = 0, kLean = 0, kGazeX, kGazeY, noArmL = false;
    const standHip = (p) => V(p.x, (1000 - 620) * kid.px, p.z);
    if (!night) {                                                    // sitting up in bed, listening
      kHip = KID_HIP.clone(); kTh = -.22;
      kExpr = t < A(LS(2)) ? 'smile' : t < A(LE(2)) ? 'worried' : spk === 'C' ? 'worried' : t > A(LS(4)) ? 'worried' : 'neutral';
      kLook = .55; kLookY = -.1; kBlink = bl(2, A(LS(2)), A(LS(3)), A(LS(4)));
    } else {
      const sitUp = ramp(t, K1 + .9, K1 + 1.2), getUp = ramp(t, W('yataktan') - .1, W('yataktan') + .55);
      const tw0 = W('yataktan') + .6, tw1 = LS(8) - .1, tm0 = W('yavaşça'), tm1 = W('uyandırdı.') - .3;
      if (t < tw0) {
        const hipA = KID_HIP.clone(), hipB = standHip(KID_OUT);
        kHip = hipA.lerp(hipB, getUp); kTh = lerpN(lerpN(-1.5, -.28, sitUp), 0, getUp);
        const awake = t > A(W('uyandı.'));
        kExpr = sitUp > 0 ? 'surprised' : awake ? (t > A(LS(6)) ? 'worried' : 'neutral') : 'neutral';
        kBlink = awake ? bl(2, A(W('uyandı.')), K1 + .9) : 1;
        kLookY = sitUp > .5 ? 0 : -.2; kGazeX = awake && sitUp === 0 ? Math.sin(t * 1.3) * .8 : undefined; kGazeY = awake && sitUp === 0 ? -.6 : undefined;
        kLook = sitUp > .5 ? .6 : 0;
      } else {
        // walk to the door, stop; later tiptoe to the mother's bed
        const p1 = KID_OUT, p2 = KID_DOOR, p3 = KID_MOM;
        let p, walking = false;
        if (t < tw1) {                                              // round the foot of the mother's bed, not through it
          const u = lin(t, tw0, tw1), mid = V(198.8, 0, -.6), a = p1.distanceTo(mid), b = mid.distanceTo(p2), d = u * (a + b);
          p = d < a ? p1.clone().lerp(mid, d / a) : mid.clone().lerp(p2, (d - a) / b); walking = u < 1;
        }
        else if (t < tm0) p = p2.clone();
        else { const u = ramp(t, tm0, tm1); p = p2.clone().lerp(p3, u); walking = u > 0 && u < 1; }
        kHip = standHip(p); kTh = 0;
        kBob = walking ? -Math.abs(Math.sin(t * 8.5)) * 14 : 0;
        const toDoor = t < LS(9) + .4 || (t > LS(11) - .1 && t < tm0);
        kLook = toDoor ? .85 : -.75;
        if (t >= tm0) kLook = -.7;
        if (t > MK.shadow - .3) kLook = .9;
        const trem = (t > LS(8) && t < LS(9)) || (t > K2 && t < tm0) || t > MK.shadow;
        kLean = trem ? Math.sin(t * 38) * 1.2 : 0;
        kExpr = t < A(LS(8)) ? 'worried' : t < A(W('döndü.')) ? 'worried' : t < A(LS(11)) ? 'surprised' : t < A(K2) ? 'surprised' : t < tm0 ? 'worried' : t < A(LS(17)) ? 'worried' : 'surprised';
        kBlink = bl(2, A(LS(8)), A(W('döndü.')), A(LS(11)), A(K2), A(LS(17)));
        if (t > A(LS(17))) kBlink = 0;                              // frozen: no more blinks
        // waking the mother: his hand on her shoulder, shaking
        if (t > W('onu') - .2 && t < LS(14) + .4) {
          noArmL = true;
          dyn.armShake = Math.sin(t * 16) * .02 * (t < LS(14) ? 1 : 0);
        }
      }
    }
    if (kTh > -.05) kid.place(kHip.x, 0, kHip.z, cam, tint), kid.castFrom(night ? (dyn.doorL.intensity > .5 ? dyn.doorL.position : dyn.moon.position) : dyn.candleL.position);
    else { pose(kid, kHip, kTh, cam, tint); if (kid.caster.visible) kid.castFrom(night ? dyn.moon.position : dyn.candleL.position); }
    kid.draw({ expr: kExpr, mouth: talking('C'), blink: kBlink, look: kLook, lookY: kLookY, gazeX: kGazeX, gazeY: kGazeY, bob: kBob, lean: kLean, sweat,
      noArmL, armL: [14, 10], armR: [14 + (kExpr === 'surprised' ? 30 : 0), 12 + (kExpr === 'surprised' ? 40 : 0)], lit, shade: shadeC, rim });
    // ---- the mother
    if (!night) {                                                    // sitting on the edge of his bed
      const m = cast.anneSit; m.show();
      const ox = MOM_SIT.x, oz = MOM_SIT.z, oy = .3 - (1000 - 820) * m.px;
      m.place(ox, oy, oz, cam, tint); m.castFrom(dyn.candleL.position);
      const talk = spk === 'A';
      const mExpr = t < A(LS(2)) ? 'smile' : t < A(LS(3)) ? 'focused' : t < A(LS(4)) ? 'neutral' : t < A(LE(4) + .3) ? 'focused' : 'neutral';
      m.draw({ expr: mExpr, mouth: talk ? flap(env, t) : 0, blink: bl(1, A(LS(2)), A(LS(3)), A(LS(4))), look: -.55, lookY: .2, brow: t > A(LS(4)) && t < A(LE(4) + .3) ? .5 : 0,
        lean: t > dyn.tOut - .45 && t < dyn.tOut + .2 ? 6 : 0, armL: [24, 40], armR: [18, 30], lit, shade: NIGHT, rim });
    } else {                                                         // asleep in her own bed; woken; she sits up
      const m = cast.anne; m.show();
      const woke = A(W('uyandırdı.') + .35);
      const rise = ramp(t, LS(16) - .3, LS(16) + .8) * .75 + ramp(t, LS(14) - .2, LS(14) + .6) * .12;
      const th = lerpN(-1.48, -.35, rise);
      pose(m, MOM_HIP, th, cam, tint);
      if (m.caster.visible) m.castFrom(dyn.moon.position);
      let mExpr = 'neutral', mBlink = 1;
      if (t > woke) {
        mBlink = bl(1, woke + .02, A(LS(14)), A(LS(16)), A(W('sakın', 2)), A(LS(17)));
        mExpr = t < A(LS(14)) ? 'surprised' : t < A(W('sakın', 2)) ? 'worried' : t < A(LE(16)) ? 'angry' : t < A(LS(17)) ? 'worried' : 'surprised';
        if (t > A(LS(17))) mBlink = 0;
      }
      const talk = spk === 'AF';
      const lookTo = t > MK.shadow - .3 ? .9 : .7;
      m.draw({ expr: mExpr, mouth: talk ? flap(env, t) * .7 : 0, blink: mBlink, look: t > woke ? lookTo : 0, lookY: th < -1 ? -.3 : 0, lid: mExpr === 'angry' ? -.15 : 0,
        sweat: t > A(LS(17)) ? 1 : 0, lean: t > MK.shadow ? Math.sin(t * 34) * .8 : 0, armL: [14, 8], armR: [rise > .5 ? 40 : 14, rise > .5 ? 60 : 8], lit, shade: shadeC, rim });
    }
    // the boy's hand on his mother's shoulder (after she is placed this frame, so the hand never lags)
    if (noArmL) dyn.arm.set(-1, cast.anne.toWorld(92, 300, .1).add(V(dyn.armShake || 0, 0, 0)), { sag: .04, tint });
  }
  for (const s of Object.values(smokes)) s.update(t);
  // ---- look (lens, grade)
  const focusOn = (p, coc, range) => ({ focus: cam.position.distanceTo(p), coc, range });
  let look;
  if (where === 'out') look = { ...focusOn(V(-1.2, 2.0, 0), 5, 8), sat: 1.15, lift: [.06, .06, .13], bloom: .95, vignette: .32 };
  else if (!night) look = { ...focusOn(t > LS(3) - .2 && t < LS(4) - .2 ? V(197.45, 1.0, -2.15) : V(198.4, 1.36, -1.8), 5, 2.0), sat: 1.15, lift: [.07, .055, .11], bloom: .85, vignette: .3 };
  else {
    let f = V(198.55, 2.14, -2.95);
    if (t > W('çocuk', 2)) f = V(197.45, .7, -2.5);
    if (t > LS(6)) f = V(200, 1, -1);
    if (t > K1) f = DOOR_C;
    if (t > K1 + 1.6) f = V(197.45, 1.0, -2.1);
    if (t > LS(7) + .5) f = cast.cocuk.mesh.position.clone().add(V(0, .9, 0));
    if (t > LS(10) - .2 && t < LS(11) - .2) f = V(199.6, .6, -2.3);
    if (t > LS(11) - .2 && t < LS(12)) f = DOOR_C;
    if (t > W('uyandırdı.')) f = V(199.6, .8, -2.2);
    if (t > LS(15) - .2 && t < LS(16)) f = V(200.55, 1.0, -1.5);
    if (t > MK.shadow) f = V(201.6, .1, .3);
    if (t > W('Kapıyı', 4) - .1) f = V(200.1, 1.0, -1.7);
    look = { ...focusOn(f, 6, 2.2), sat: 1.0, lift: [.07, .065, .15], bloom: 1.0, vignette: .4, contrast: 1.08 };
  }
  look.tint = GRADE[mood];
  look.blur = cp.moving > .15 ? 12 : 0;
  look.flash = (t >= LS(5) && t < LS(5) + 2 / FPS) ? .25 : 0;
  look.captions = false;                                             // drawn in overlay(): coloured by who speaks
  return look;
}

// ---------------------------------------------------------------- 2D overlay: captions by speaker, the 03:00 stamp, the black end
const CAP = { N: '#ffffff', A: '#ffe6c8', AF: '#ffe6c8', C: '#d2e8ff', K: '#ff9a9a', KC: '#ff9a9a' };
export function overlay(g, t, ctx) {
  const { W: w, H: h } = ctx;
  if (t >= MK.black) { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); return; }
  if (t >= LS(5) && t < W('çocuk', 2) - .05) {                         // a stamp: 03:00
    const a = Math.min(1, (t - LS(5)) / .15) * (Math.floor(t * 3) % 2 || t > LS(5) + 1 ? 1 : .6);
    g.save(); g.globalAlpha = a; g.font = `900 ${Math.round(110 * w / 1080)}px "Courier New", monospace`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 12 * w / 1080; g.strokeStyle = '#140c1c'; g.strokeText('03:00', w / 2, h * .09); g.fillStyle = '#ff6a6a'; g.fillText('03:00', w / 2, h * .09); g.restore();
  }
  const c = dyn.groups.find(c => t >= c.start - .02 && t < c.until);
  if (!c) return;
  const text = c.text.replace(/["…]/g, (m) => m === '…' ? '…' : '');
  const age = t - c.start, pop = age < .07 ? 1.06 - age / .07 * .06 : 1;
  const s = 74 * w / 1080 * pop;
  g.save();
  g.font = `900 ${s}px "Segoe UI Black", "Arial Black", "DejaVu Sans", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.miterLimit = 2;
  g.shadowColor = 'rgba(10,6,20,.55)'; g.shadowBlur = s * .18; g.shadowOffsetY = s * .06;
  g.strokeStyle = '#140c1c'; g.lineWidth = s * .2; g.strokeText(text, w / 2, h * .7);
  g.shadowColor = 'transparent'; g.fillStyle = CAP[c.spk] || '#fff'; g.fillText(text, w / 2, h * .7);
  g.restore();
}
