import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';

import { makeMaterials } from './materials.js';
import { buildHull, buildCradle } from './hull.js';
import { buildRig, RIG } from './rig.js';
import { buildHall, buildCrane } from './hall.js';
import {
  SCENES, DURATION, buildSeams, buildProgram, programState, ease, ease5, clamp01, lerp,
} from './timeline.js';
import { computeJointTrack } from './motion.js';
import { STATIONS } from './hullform.js';

const params = new URLSearchParams(location.search);
const RENDER_MODE = params.has('render');
const W0 = +params.get('w') || 0, H0 = +params.get('h') || 0;

// ---------------------------------------------------------------- renderer
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: RENDER_MODE });
renderer.setPixelRatio(RENDER_MODE ? 1 : Math.min(2, devicePixelRatio));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.82;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x30353b);
scene.fog = new THREE.Fog(0x3a4047, 34, 80);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.55;

const camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.05, 200);

// licht
scene.add(new THREE.HemisphereLight(0xe8eef5, 0x3a3835, 0.55));
const sun = new THREE.DirectionalLight(0xfff3e2, 1.9);
sun.position.set(-8, 16, 10);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -11; sun.shadow.camera.right = 11;
sun.shadow.camera.top = 9; sun.shadow.camera.bottom = -9;
sun.shadow.camera.near = 2; sun.shadow.camera.far = 40;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.02;
scene.add(sun);
const fill = new THREE.DirectionalLight(0xdfe8ff, 0.7);
fill.position.set(10, 9, -12);
scene.add(fill);

// ---------------------------------------------------------------- model
const M = makeMaterials(renderer);
M.frameSteel = M.steel.clone();
M.railHi = M.rail.clone();

scene.add(buildHall(M));
const crane = buildCrane(M);
scene.add(crane.group);

const OFF = new THREE.Vector3(-7, 0.45, 0); // romp-assenstelsel -> wereld
const Wv = (x, y, z) => new THREE.Vector3(x + OFF.x, y + OFF.y, z + OFF.z);

const hull = buildHull(M);
scene.add(hull.group);
const cradle = buildCradle(M, OFF.y);
cradle.position.copy(OFF);
scene.add(cradle);

const rig = buildRig(M, hull.lugs);
rig.frame.add(rig.gantry);
rig.frame.traverse((o) => { if (o.isMesh && o.material === M.steel) o.material = M.frameSteel; });
for (const p of rig.railParts) p.material = M.railHi;
scene.add(rig.frame);

// maatlijn 14,00 m
const dimGroup = new THREE.Group();
{
  const z = 3.0, y = 0.015;
  const pts = [Wv(0, -OFF.y + y, z), Wv(14, -OFF.y + y, z)];
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const bar = new THREE.Mesh(new THREE.BoxGeometry(14, 0.004, 0.025), mat);
  bar.position.copy(pts[0]).add(pts[1]).multiplyScalar(0.5);
  dimGroup.add(bar);
  for (const p of pts) {
    const tick = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.004, 0.5), mat);
    tick.position.copy(p); dimGroup.add(tick);
    const ext = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.004, 1.0), mat);
    ext.position.copy(p).add(new THREE.Vector3(0, 0, -0.7)); dimGroup.add(ext);
  }
}
scene.add(dimGroup);

// ---------------------------------------------------------------- lasnaden + programma
const seams = buildSeams();
const prog = buildProgram(seams);
const track = computeJointTrack(prog, seams, DURATION);
const weldWin = seams.map(() => null);
for (const s of prog.segs) if (s.type === 'weld') weldWin[s.seam] = [s.t0, s.t1];

const beads = seams.map((s) => {
  const segs = s.pts.length * 4;
  const geo = new THREE.TubeGeometry(s.curve, segs, 0.0075, 6, false);
  const mat = M.weldDone.clone();
  mat.emissive = new THREE.Color(0xff8a3a);
  mat.emissiveIntensity = 0;
  const m = new THREE.Mesh(geo, mat);
  m.userData.segs = segs;
  m.visible = false;
  hull.group.add(m);
  return m;
});
// roetrand naast de las (lichte verkleuring)
const soot = seams.map((s) => {
  const geo = new THREE.TubeGeometry(s.curve, s.pts.length * 2, 0.02, 6, false);
  const m = new THREE.Mesh(geo, M.weldSoot);
  m.userData.segs = s.pts.length * 2;
  m.visible = false;
  hull.group.add(m);
  return m;
});

// ---------------------------------------------------------------- lasboog
function radialTex(stops) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [o, col] of stops) gr.addColorStop(o, col);
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const glowTex = radialTex([[0, 'rgba(255,255,255,1)'], [0.12, 'rgba(220,235,255,0.95)'], [0.35, 'rgba(120,170,255,0.35)'], [1, 'rgba(60,100,255,0)']]);
const sparkTex = radialTex([[0, 'rgba(255,255,240,1)'], [0.3, 'rgba(255,200,120,0.9)'], [1, 'rgba(255,120,40,0)']]);
const arcGroup = new THREE.Group();
const arcSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: new THREE.Color(4, 4.6, 5.5), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
arcSprite.scale.setScalar(0.12);
arcGroup.add(arcSprite);
const arcCore = new THREE.Mesh(new THREE.SphereGeometry(0.008, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(14, 16, 20) }));
arcGroup.add(arcCore);
const pool = new THREE.Mesh(new THREE.SphereGeometry(0.012, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 6, 3) }));
arcGroup.add(pool);
const arcLight = new THREE.PointLight(0xcfe0ff, 0, 3.5, 2);
arcGroup.add(arcLight);
scene.add(arcGroup);
const NSP = 120;
const spGeo = new THREE.BufferGeometry();
spGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(NSP * 3), 3));
const sparks = new THREE.Points(spGeo, new THREE.PointsMaterial({ map: sparkTex, size: 0.016, color: new THREE.Color(8, 5.5, 2.8), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
sparks.frustumCulled = false;
scene.add(sparks);
const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

// ---------------------------------------------------------------- post
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.5, 0.3, 4.0);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// ---------------------------------------------------------------- overlay / labels
const ui = {
  labels: document.getElementById('labels'),
  svg: document.getElementById('leaders'),
  sceneNo: document.getElementById('sceneNo'),
  sceneTitle: document.getElementById('sceneTitle'),
  sceneSub: document.getElementById('sceneSub'),
  fade: document.getElementById('fade'),
  counter: document.getElementById('counter'),
  note: document.getElementById('note'),
};

const LBL = [];
function label(t0, t1, text, anchor, dx, dy, kind = '') {
  const el = document.createElement('div');
  el.className = 'lbl ' + kind;
  el.innerHTML = text;
  ui.labels.appendChild(el);
  const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
  ui.svg.appendChild(line);
  const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  dot.setAttribute('r', '3.5');
  ui.svg.appendChild(dot);
  LBL.push({ t0, t1, el, line, dot, anchor, dx, dy });
}
const live = { gx: 0, cz: 0, by: 2.78, tip: new THREE.Vector3(), hullLift: 0, frameLift: 0 };
const H = (x, y, z) => () => Wv(x, y + live.hullLift, z);
const F = (x, y, z) => () => Wv(x, y + live.frameLift, z);
const G = (dx, y, z) => () => Wv(live.gx + dx, y + live.frameLift, z);

label(2, 7.5, '<b>Aluminium casco</b>14,00 m · open bovenzijde · in constructiefase', H(9.5, 2.1, 2.1), 70, -150);
label(9.2, 14, '<b>14,00 m</b>', () => Wv(7, -OFF.y + 0.02, 3.0), 0, 60, 'dim');
label(14.4, 20.4, '<b>Geïntegreerd stalen bouw- en robotframe</b>wordt als één geheel op het casco gezet', F(9, 2.62, 2.32), 40, -140);
label(21.0, 25.4, '<b>Stalen console</b>vast aan de langsligger', F(1.8, 2.43, 2.16), -230, -110);
label(21.6, 25.4, '<b>2 × M16 boutverbinding</b>', F(1.845, 2.085, 2.1), 120, -40);
label(22.2, 25.4, '<b>Isolatieplaat</b>geen contact staal – aluminium', F(1.8, 1.995, 2.078), 110, 70);
label(25.8, 28.3, '<b>Tijdelijke aluminium bevestigingslip</b>op het gangboord gelast, na het lassen verwijderd', H(1.75, 2.06, 2.07), -330, -90);
label(26.4, 28.3, '<b>Moer aangehaald</b>frame en casco vormen één stijf geheel', F(1.755, 2.085, 2.055), 90, 80);
label(28.8, 31.8, '<b>Console op elk spant</b>2 × 22 boutverbindingen', F(5.4, 2.4, 2.2), 30, -150);
label(29.4, 31.8, '<b>Gangboord vastgehouden op maat</b>breedte, rechtheid en zeeg', F(9.6, 2.4, -2.2), -60, -140);
label(32.4, 35, '<b>Profielrail + tandheugel</b>op de langsligger', F(1.6, 2.66, 2.4), 60, 70);
label(32.8, 35, '<b>Servo-aandrijving rijas</b>', G(0.18, 3.05, 2.52), 70, -90);
label(33.2, 35, '<b>Laag portaal</b>geen staanders, rijdt direct op het frame', G(0, 3.16, -1.4), -260, -90);
label(35.5, 39.6, '<b>Rijas X</b>12,75 m slag – volle romplengte', G(0, 3.2, -0.6), -40, -110);
label(40.1, 42.5, '<b>Dwarsslede Y</b>± 1,55 m', () => Wv(live.gx + 0.2, 3.2 + live.frameLift, live.cz), 80, -110);
label(40.5, 42.5, '<b>Telescopische Z-as</b>1,0 m slag', () => Wv(live.gx, live.by + 0.35, live.cz), -250, 30);
label(43.0, 45.8, '<b>Kabelrups</b>energie, lasdraad en beschermgas', F(6.3, 2.5, 2.58), 40, 80);
label(46.5, 50.4, '<b>6-assige lasrobot</b>hangend gemonteerd, reikwijdte ca. 2 m', () => robotJ2World(), -280, -60);
label(51.2, 59.8, '<b>Hoeknaad spant – bodemplaat</b>MIG-puls aluminium, AlMg5-draad', () => live.tipW, 90, -130);
label(53, 59.8, '<b>Spant (wrang)</b>', H(0.6, 0.5, 0.25), -180, -40);
label(61.4, 67.6, '<b>Doorlopende naad</b>bodem → knik → zijhuid, assen bewegen gecoördineerd mee', () => live.tipW, 80, -120);
label(100.6, 113.6, '<b>BOUWMAL</b>langsliggers + consoles houden het casco<br>tijdens het lassen exact op maat', F(4.2, 2.62, 2.32), 40, 90, 'big');
label(101.6, 113.6, '<b>ROBOTDRAGER</b>dezelfde liggers dragen de rails<br>en positioneren de lasrobot', F(4.5, 2.67, -2.32), -340, -110, 'big');
label(103, 113.6, '<b>Eén geïntegreerd systeem</b>laag, direct op het casco gebout – geen staanders', G(0, 3.2, 0), 40, -170, 'big');

const _v = new THREE.Vector3();
function robotJ2World() { return rig.robot.j2.getWorldPosition(new THREE.Vector3()); }

function updateLabels(t, w, h) {
  for (const L of LBL) {
    const vis = t >= L.t0 && t <= L.t1;
    const a = clamp01(Math.min((t - L.t0) / 0.35, (L.t1 - t) / 0.35));
    if (!vis || a <= 0) { L.el.style.opacity = 0; L.line.style.opacity = 0; L.dot.style.opacity = 0; continue; }
    const p = L.anchor().project(camera);
    if (p.z > 1) { L.el.style.opacity = 0; L.line.style.opacity = 0; L.dot.style.opacity = 0; continue; }
    const sx = (p.x * 0.5 + 0.5) * w, sy = (-p.y * 0.5 + 0.5) * h;
    const k = Math.min(1, w / 1600);
    let lx = sx + L.dx * k, ly = sy + L.dy * k;
    const rect = L.el.getBoundingClientRect();
    lx = Math.max(12, Math.min(w - rect.width - 12, lx));
    ly = Math.max(70, Math.min(h - rect.height - 110, ly));
    L.el.style.transform = `translate(${lx}px, ${ly}px)`;
    L.el.style.opacity = a;
    const ex = lx + (L.dx < 0 ? rect.width : 0), ey = ly + rect.height / 2;
    L.line.setAttribute('points', `${sx},${sy} ${ex + (L.dx < 0 ? 8 : -8)},${ey} ${ex},${ey}`);
    L.line.style.opacity = a;
    L.dot.setAttribute('cx', sx); L.dot.setAttribute('cy', sy);
    L.dot.style.opacity = a;
  }
}

// ---------------------------------------------------------------- camera-regie
function catmull(keys, t) {
  // keys: [{t, p:Vector3, q:Vector3}] -> gladde interpolatie
  if (t <= keys[0].t) return { p: keys[0].p.clone(), q: keys[0].q.clone() };
  const n = keys.length;
  if (t >= keys[n - 1].t) return { p: keys[n - 1].p.clone(), q: keys[n - 1].q.clone() };
  let i = 0; while (keys[i + 1].t < t) i++;
  const k0 = keys[Math.max(0, i - 1)], k1 = keys[i], k2 = keys[i + 1], k3 = keys[Math.min(n - 1, i + 2)];
  const u = ease((t - k1.t) / (k2.t - k1.t));
  const cr = (a, b, c, d) => {
    const u2 = u * u, u3 = u2 * u;
    return new THREE.Vector3(
      0.5 * (2 * b.x + (-a.x + c.x) * u + (2 * a.x - 5 * b.x + 4 * c.x - d.x) * u2 + (-a.x + 3 * b.x - 3 * c.x + d.x) * u3),
      0.5 * (2 * b.y + (-a.y + c.y) * u + (2 * a.y - 5 * b.y + 4 * c.y - d.y) * u2 + (-a.y + 3 * b.y - 3 * c.y + d.y) * u3),
      0.5 * (2 * b.z + (-a.z + c.z) * u + (2 * a.z - 5 * b.z + 4 * c.z - d.z) * u2 + (-a.z + 3 * b.z - 3 * c.z + d.z) * u3));
  };
  return { p: cr(k0.p, k1.p, k2.p, k3.p), q: cr(k0.q, k1.q, k2.q, k3.q) };
}
const K = (t, p, q, fov) => ({ t, p: Wv(...p), q: Wv(...q), fov });
const gxSmooth = (t) => {
  let s = 0, n = 0;
  for (let d = -1.2; d <= 1.2; d += 0.1) { track.sample(Math.max(0, Math.min(DURATION, t + d)), _q, _ax); s += _ax[0]; n++; }
  return s / n;
};
const _q = new Float32Array(6), _ax = new Float32Array(3);
const tipSmooth = (t) => {
  const acc = new THREE.Vector3(); let n = 0;
  for (let d = -0.6; d <= 0.6; d += 0.1) { const st = programState(prog, seams, Math.max(46, t + d)); if (st) { acc.add(st.tip); n++; } }
  return acc.multiplyScalar(1 / n);
};

const SHOTS = [
  { t0: 0, t1: 14, fov: 36, keys: [K(0, [21, 7.6, 14.5], [7, 1.9, 0]), K(8, [19, 5.8, 13.2], [7, 1.4, 0]), K(14, [17.6, 4.8, 12.2], [7, 1.2, 0])] },
  { t0: 14, t1: 20.6, fov: 36, keys: [K(14, [-6.5, 6.8, 10.5], [6, 2.4, 0]), K(20.6, [-4.2, 5.4, 8.4], [4.5, 2.2, 0.4])] },
  { t0: 20.6, t1: 25.6, fov: 30, keys: [K(20.6, [2.75, 2.3, 2.6], [1.8, 2.1, 2.1]), K(25.6, [2.55, 2.27, 2.5], [1.8, 2.08, 2.1])] },
  { t0: 25.6, t1: 28.6, fov: 30, keys: [K(25.6, [2.55, 2.55, 1.35], [1.8, 2.06, 2.06]), K(28.6, [2.45, 2.5, 1.45], [1.8, 2.06, 2.06])] },
  { t0: 28.6, t1: 32, fov: 38, keys: [K(28.6, [-2.4, 4.4, 6.2], [5.5, 2.2, 1.2]), K(32, [-1.2, 5.2, 7.4], [6.5, 2.0, 0.6])] },
  { t0: 32, t1: 35, fov: 36, keys: [K(32, [-3.2, 3.9, 3.9], [0.2, 2.75, 0.4]), K(35, [-2.8, 4.1, 4.4], [0.6, 2.7, 0.3])] },
  { t0: 35, t1: 40, fov: 38, fn: (t) => { const g = gxSmooth(t); return { p: Wv(g - 1.5, 4.3, 5.6), q: Wv(g + 0.8, 2.4, 0) }; } },
  { t0: 40, t1: 42.6, fov: 36, keys: [K(40, [7.6, 4.3, 4.3], [10.4, 2.5, 0]), K(42.6, [7.9, 4.0, 4.6], [10.3, 2.5, 0])] },
  { t0: 42.6, t1: 46, fov: 38, keys: [K(42.6, [7, 7.0, 12.5], [6, 1.8, 0]), K(46, [5, 6.4, 11.5], [5, 1.8, 0])] },
  { t0: 46, t1: 50.6, fov: 42, keys: [K(46, [2.3, 2.25, -1.0], [-0.1, 1.5, 0.6]), K(50.6, [1.9, 2.15, -0.9], [0.1, 0.9, 0.8])] },
  { t0: 50.6, t1: 60.6, fov: 44, fn: (t) => { const p = tipSmooth(t); const u = ease((t - 50.6) / 10); return { p: Wv(0.16, p.y + lerp(0.55, 0.45, u), p.z - lerp(0.62, 0.7, u)), q: Wv(0.45, p.y - 0.02, p.z) }; } },
  { t0: 60.6, t1: 68, fov: 42, keys: [K(60.6, [2.0, 2.2, 1.1], [0.0, 1.0, -0.7]), K(68, [1.7, 2.1, 1.0], [0.1, 0.7, -0.8])] },
  { t0: 68, t1: 100, fov: 40, fn: (t) => { const g = gxSmooth(t); const s = Math.sin((t - 68) * 0.15); return { p: Wv(g - 3.6, 5.8 + 0.4 * s, 6.4 - 0.5 * s), q: Wv(g + 1.4, 0.9, 0) }; } },
  { t0: 100, t1: DURATION, fov: 36, fn: (t) => { const u = ease((t - 100) / 14); const a = lerp(0.95, 0.55, u) * Math.PI; return { p: Wv(6.6 + Math.cos(a) * -17, lerp(8.5, 6.2, u), Math.sin(a) * 17), q: Wv(6.6, 1.5, 0) }; } },
];
const CUTS = SHOTS.slice(1).map((s) => s.t0);

function cameraAt(t) {
  if (params.has('cam')) { const c = params.get('cam').split(',').map(Number); camera.position.copy(Wv(c[0], c[1], c[2])); camera.lookAt(Wv(c[3], c[4], c[5])); camera.fov = c[6] || 40; camera.updateProjectionMatrix(); return; }
  const s = SHOTS.find((x) => t >= x.t0 && t < x.t1) || SHOTS[SHOTS.length - 1];
  const r = s.fn ? s.fn(t) : catmull(s.keys, t);
  camera.position.copy(r.p);
  camera.lookAt(r.q);
  if (camera.fov !== s.fov) { camera.fov = s.fov; camera.updateProjectionMatrix(); }
}

// ---------------------------------------------------------------- staat op tijd t
const consoleCU = rig.consoles.find((c) => Math.abs(c.x - 1.8) < 1e-6 && c.side > 0);
const spreaderOff = 1.7;

function boltState(c, t) {
  // [bout insteken 0..1, moer 0..1]
  if (c === consoleCU) {
    return [clamp01((t - 21.2) / 1.6), clamp01((t - 22.4) / 1.6), clamp01((t - 25.9) / 2.0)];
  }
  const d = 27.2 + (c.x / 13) * 3.2 + (c.side < 0 ? 0.25 : 0);
  return [clamp01((t - d) / 0.5), clamp01((t - d - 0.2) / 0.5), clamp01((t - d - 0.4) / 0.5)];
}

function setTime(t) {
  t = Math.max(0, Math.min(DURATION, t));
  // --- casco plaatsen
  const hullLift = t < 1 ? 3.4 : 3.4 * (1 - ease5((t - 1) / 7));
  live.hullLift = hullLift;
  hull.eyes.forEach((e) => (e.visible = t < 9));
  hull.group.position.copy(OFF).add(new THREE.Vector3(0, hullLift, 0));
  // --- frame plaatsen
  const frameLift = t < 14 ? 3.2 : 3.2 * (1 - ease5((t - 14) / 6));
  live.frameLift = frameLift;
  rig.frame.visible = t >= 14;
  rig.frame.position.copy(OFF).add(new THREE.Vector3(0, frameLift, 0));
  // --- kraan
  const lifts = hull.liftPts.map((p) => p.clone().add(hull.group.position));
  const flifts = rig.frameLift.map((p) => p.clone().add(rig.frame.position));
  const cx0 = 6.3 + OFF.x;
  if (t < 14) {
    const attached = t < 8.6;
    const baseY = Math.max(...lifts.map((p) => p.y)) + spreaderOff;
    const sy = attached ? baseY : lerp(baseY, 7.6, ease((t - 8.6) / 4));
    crane.update(cx0, 0, sy, attached ? lifts : null);
  } else if (t < 32) {
    const attached = t < 20.8;
    const baseY = Math.max(...flifts.map((p) => p.y)) + spreaderOff;
    const sy = attached ? baseY : lerp(baseY, 7.8, ease((t - 20.8) / 3));
    const cx = t < 24 ? cx0 : lerp(cx0, -19, ease((t - 24) / 6));
    crane.update(cx, 0, sy, attached ? flifts : null);
  } else crane.update(-19, 0, 7.8, null);
  // --- bouten
  for (const c of rig.consoles) {
    const [b1, b2, n] = boltState(c, t);
    const bs = [b1, b2];
    c.bolts.forEach((b, i) => {
      const p = bs[i];
      b.bolt.visible = p > 0;
      b.bolt.position.z = b.z0 + c.side * 0.14 * (1 - ease(p));
      b.nut.visible = n > 0;
      b.nut.position.z = b.nz0 - c.side * 0.05 * (1 - ease(Math.min(1, n * 1.6)));
      b.nut.rotation.z = (1 - n) * 14;
    });
  }
  // --- robot
  const arcOn = track.sample(t, _q, _ax);
  live.gx = _ax[0]; live.cz = _ax[1]; live.by = _ax[2];
  rig.setAxes(_ax[0], _ax[1], _ax[2]);
  rig.robot.setJoints(Array.from(_q));
  rig.frame.updateMatrixWorld(true);
  const tipW = rig.robot.tip.getWorldPosition(new THREE.Vector3());
  live.tipW = tipW;
  // --- lassen
  let welded = 0, stationDone = 0;
  seams.forEach((s, k) => {
    const w = weldWin[k];
    const b = beads[k], so = soot[k];
    if (!w) { b.visible = false; so.visible = false; return; }
    const p = clamp01((t - w[0]) / (w[1] - w[0]));
    b.visible = p > 0; so.visible = p > 0;
    if (p > 0) {
      b.geometry.setDrawRange(0, Math.floor(p * b.userData.segs) * 6 * 6);
      so.geometry.setDrawRange(0, Math.floor(p * so.userData.segs) * 6 * 6);
      const heat = p < 1 ? 0.9 : Math.max(0, 0.9 * (1 - (t - w[1]) / 1.6));
      b.material.emissiveIntensity = heat;
    }
    if (p >= 1) welded++;
  });
  stationDone = Math.floor(welded / 2);
  arcGroup.visible = arcOn;
  sparks.visible = arcOn;
  if (arcOn) {
    arcGroup.position.copy(tipW);
    const fl = 0.75 + 0.25 * hash(Math.floor(t * 60)) + 0.15 * Math.sin(t * 91);
    arcLight.intensity = 2.2 * fl;
    arcSprite.scale.setScalar(0.08 + 0.04 * fl);
    const pos = spGeo.attributes.position.array;
    const dir = new THREE.Vector3(); track.sample(t, _q, _ax);
    for (let i = 0; i < NSP; i++) {
      const P = 0.25 + 0.3 * hash(i + 1);
      const ph = hash(i + 7) * P;
      const age = (t + ph) % P;
      const k = Math.floor((t + ph) / P);
      const r1 = hash(i * 13 + k * 7.1), r2 = hash(i * 7 + k * 3.3), r3 = hash(i * 3 + k * 11.7);
      const sp = 0.8 + 2.6 * r1;
      const th = r2 * Math.PI * 2, el = 0.15 + r3 * 0.9;
      const vx = Math.cos(th) * Math.cos(el) * sp, vz = Math.sin(th) * Math.cos(el) * sp, vy = Math.sin(el) * sp;
      pos[i * 3] = tipW.x + vx * age;
      pos[i * 3 + 1] = tipW.y + vy * age - 4.9 * age * age;
      pos[i * 3 + 2] = tipW.z + vz * age;
      if (pos[i * 3 + 1] < tipW.y - 0.25 || r1 > 0.85) pos[i * 3 + 1] = -100;
    }
    spGeo.attributes.position.needsUpdate = true;
  }
  // --- maatlijn
  const dimA = Math.max(clamp01((t - 9) / 0.6) * clamp01((14 - t) / 0.4), t > 100.5 ? clamp01((t - 100.5) / 0.6) : 0);
  dimGroup.visible = dimA > 0.01;
  // --- highlights eindbeeld
  const hl1 = t > 100.4 ? Math.sin(clamp01((t - 100.4) / 6) * Math.PI) : 0;
  const hl2 = t > 101.4 ? Math.sin(clamp01((t - 101.4) / 6) * Math.PI) : 0;
  M.frameSteel.emissive.setHex(0x2aa7a0); M.frameSteel.emissiveIntensity = 0.5 * hl1;
  M.railHi.emissive.setHex(0x3a8cff); M.railHi.emissiveIntensity = 1.2 * hl2;

  // --- overlay
  const sc = SCENES.find((s) => t >= s.t0 && t < s.t1) || SCENES[SCENES.length - 1];
  ui.sceneNo.textContent = `Scène ${sc.id} / 6`;
  ui.sceneTitle.textContent = sc.title;
  ui.sceneSub.textContent = sc.sub;
  ui.counter.style.opacity = t >= 66 && t < 100.2 ? 1 : 0;
  ui.counter.innerHTML = `<span>Lasnaden</span><b>${welded}</b> / ${seams.length}<br><span>Spanten gereed</span><b>${stationDone}</b> / ${STATIONS.length}` + (t >= 68 ? '<br><em>tijdsverloop versneld</em>' : '');
  ui.note.style.opacity = t >= 50.6 && t < 68 ? 1 : 0;
  // fade bij camerawissel
  let f = 0;
  for (const c of CUTS) f = Math.max(f, 1 - Math.abs(t - c) / 0.22);
  f = Math.max(f, 1 - t / 0.6, 1 - (DURATION - t) / 0.8);
  ui.fade.style.opacity = clamp01(f);

  currentT = t;
}

// ---------------------------------------------------------------- loop + UI
let currentT = 0;
let playing = !RENDER_MODE;
let free = false;
const controls = new OrbitControls(camera, renderer.domElement);
controls.enabled = false;
controls.enableDamping = true;

function resize() {
  const w = W0 || innerWidth, h = H0 || innerHeight;
  renderer.setSize(w, h, false);
  canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
  composer.setSize(w, h);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  document.getElementById('stage').style.width = w + 'px';
  document.getElementById('stage').style.height = h + 'px';
}
addEventListener('resize', resize);
resize();

function frame(t) {
  setTime(t);
  if (!free) cameraAt(currentT); else controls.update();
  composer.render();
  const w = W0 || innerWidth, h = H0 || innerHeight;
  updateLabels(free ? -1 : currentT, w, h);
}

// chapters
const chapters = document.getElementById('chapters');
for (const s of SCENES) {
  const b = document.createElement('button');
  b.innerHTML = `<i>${s.id}</i>${s.title}`;
  b.onclick = () => { free = false; controls.enabled = false; document.body.classList.remove('free'); seek(s.t0 + 0.01); };
  chapters.appendChild(b);
}
const bar = document.getElementById('bar');
const barFill = document.getElementById('barFill');
for (const s of SCENES.slice(1)) {
  const m = document.createElement('span'); m.className = 'tick'; m.style.left = (s.t0 / DURATION) * 100 + '%'; bar.appendChild(m);
}
function seek(t) { currentT = t; }
bar.addEventListener('pointerdown', (e) => {
  const r = bar.getBoundingClientRect();
  const go = (ev) => seek(clamp01((ev.clientX - r.left) / r.width) * DURATION);
  go(e);
  const up = () => { removeEventListener('pointermove', go); removeEventListener('pointerup', up); };
  addEventListener('pointermove', go); addEventListener('pointerup', up);
});
const playBtn = document.getElementById('play');
playBtn.onclick = () => { playing = !playing; playBtn.textContent = playing ? '❚❚' : '►'; };
document.getElementById('free').onclick = () => {
  free = !free;
  controls.enabled = free;
  document.body.classList.toggle('free', free);
  if (free) { controls.target.copy(Wv(6, 1.5, 0)); }
};
document.getElementById('proposalBtn').onclick = () => document.body.classList.toggle('show-proposal');
document.getElementById('closeProposal').onclick = () => document.body.classList.remove('show-proposal');
document.getElementById('export').onclick = () => {
  const exp = new GLTFExporter();
  const root = new THREE.Group();
  for (const o of [hull.group, cradle, rig.frame]) root.add(o.clone());
  exp.parse(root, (glb) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([glb], { type: 'model/gltf-binary' }));
    a.download = 'robotlasinstallatie-casco-14m.glb';
    a.click();
  }, (e) => alert('Export mislukt: ' + e.message), { binary: true });
};
addEventListener('keydown', (e) => {
  if (e.code === 'Space') { e.preventDefault(); playBtn.click(); }
  if (e.code === 'ArrowRight') seek(Math.min(DURATION, currentT + 2));
  if (e.code === 'ArrowLeft') seek(Math.max(0, currentT - 2));
});

if (RENDER_MODE) {
  document.body.classList.add('render');
  window.__renderAt = (t) => { frame(t); return true; };
  window.__duration = DURATION;
  window.__ready = true;
} else {
  let last = performance.now();
  const loop = (now) => {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (playing) { currentT += dt; if (currentT > DURATION) currentT = 0; }
    frame(currentT);
    barFill.style.width = (currentT / DURATION) * 100 + '%';
    document.getElementById('time').textContent = fmt(currentT) + ' / ' + fmt(DURATION);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
function fmt(s) { const m = Math.floor(s / 60); return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`; }
// in een ingesloten viewer (geen downloads toegestaan) de exportknop verbergen
try { if (window.top !== window) document.getElementById('export').style.display = 'none'; } catch { document.getElementById('export').style.display = 'none'; }
