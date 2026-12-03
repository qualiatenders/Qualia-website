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
import { buildRig } from './rig.js';
import { buildHall } from './hall.js';
import { buildSeams, buildProgram, clamp01, HOLD_PLANES } from './timeline.js';
import { computeJointTrack } from './motion.js';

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

const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.03, 200);

scene.add(new THREE.HemisphereLight(0xe8eef5, 0x3a3835, 0.55));
const sun = new THREE.DirectionalLight(0xfff3e2, 1.9);
sun.position.set(-8, 16, 10);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 9, bottom: -9, near: 2, far: 40 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.02;
scene.add(sun);
const fill = new THREE.DirectionalLight(0xdfe8ff, 0.7);
fill.position.set(10, 9, -12);
scene.add(fill);
// werklamp in het ruim, zodat de binnenkant onder het dek leesbaar blijft
const holdLight = new THREE.PointLight(0xfff1dc, 1.2, 9, 1.4);
scene.add(holdLight);

// ---------------------------------------------------------------- model
const M = makeMaterials(renderer);
scene.add(buildHall(M));

const OFF = new THREE.Vector3(-7, 0.45, 0); // romp-assenstelsel -> wereld
const Wv = (x, y, z) => new THREE.Vector3(x + OFF.x, y + OFF.y, z + OFF.z);

const hull = buildHull(M);
hull.group.position.copy(OFF);
scene.add(hull.group);
const cradle = buildCradle(M, OFF.y);
cradle.position.copy(OFF);
scene.add(cradle);
const rig = buildRig(M);
rig.frame.position.copy(OFF);
scene.add(rig.frame);
holdLight.position.copy(Wv(4.5, 1.6, 0));

// ---------------------------------------------------------------- lasprogramma
const seams = buildSeams();
const prog = buildProgram(seams);
const DURATION = prog.duration;
const track = computeJointTrack(prog, seams, DURATION, 1 / 60);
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
arcGroup.add(new THREE.Mesh(new THREE.SphereGeometry(0.008, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(14, 16, 20) })));
arcGroup.add(new THREE.Mesh(new THREE.SphereGeometry(0.012, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 6, 3) })));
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
composer.addPass(new UnrealBloomPass(new THREE.Vector2(512, 512), 0.5, 0.3, 4.0));
composer.addPass(new OutputPass());

// ---------------------------------------------------------------- vrije camera
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 0.4;
controls.maxDistance = 40;
controls.maxPolarAngle = Math.PI * 0.495;
const HOME_CAM = () => { camera.position.copy(Wv(-0.8, 6.0, 4.4)); controls.target.copy(Wv(4.2, 0.7, 0)); };
HOME_CAM();
if (params.has('cam')) {
  const c = params.get('cam').split(',').map(Number);
  camera.position.copy(Wv(c[0], c[1], c[2])); controls.target.copy(Wv(c[3], c[4], c[5]));
}
controls.update();
let follow = false;

// ---------------------------------------------------------------- staat op tijd t
const _q = new Float32Array(6), _ax = new Float32Array(3);
const ui = {
  counter: document.getElementById('counter'),
  bar: document.getElementById('bar'), fill: document.getElementById('barFill'), time: document.getElementById('time'),
};
let tipW = new THREE.Vector3();
const isBh = (x) => x === HOLD_PLANES[0] || x === HOLD_PLANES[HOLD_PLANES.length - 1];

function setTime(t) {
  const arcOn = track.sample(t, _q, _ax);
  rig.setAxes(_ax[0], _ax[1], _ax[2]);
  rig.robot.setJoints(Array.from(_q));
  rig.frame.updateMatrixWorld(true);
  tipW = rig.robot.tip.getWorldPosition(new THREE.Vector3());
  let welded = 0, active = -1;
  seams.forEach((s, k) => {
    const w = weldWin[k], b = beads[k], so = soot[k];
    const p = clamp01((t - w[0]) / (w[1] - w[0]));
    b.visible = so.visible = p > 0;
    if (p > 0) {
      b.geometry.setDrawRange(0, Math.floor(p * b.userData.segs) * 36);
      so.geometry.setDrawRange(0, Math.floor(p * so.userData.segs) * 36);
      b.material.emissiveIntensity = p < 1 ? 0.9 : Math.max(0, 0.9 * (1 - (t - w[1]) / 1.6));
    }
    if (p >= 1) welded++;
    if (active < 0 && t >= w[0] - 4 && t <= w[1] + 0.7) active = k;
  });
  arcGroup.visible = sparks.visible = arcOn;
  if (arcOn) {
    arcGroup.position.copy(tipW);
    const fl = 0.75 + 0.25 * hash(Math.floor(t * 60)) + 0.15 * Math.sin(t * 91);
    arcLight.intensity = 2.2 * fl;
    arcSprite.scale.setScalar(0.08 + 0.04 * fl);
    const pos = spGeo.attributes.position.array;
    for (let i = 0; i < NSP; i++) {
      const P = 0.25 + 0.3 * hash(i + 1);
      const ph = hash(i + 7) * P;
      const age = (t + ph) % P;
      const k = Math.floor((t + ph) / P);
      const r1 = hash(i * 13 + k * 7.1), r2 = hash(i * 7 + k * 3.3), r3 = hash(i * 3 + k * 11.7);
      const sp = 0.8 + 2.6 * r1, th = r2 * Math.PI * 2, el = 0.15 + r3 * 0.9;
      pos[i * 3] = tipW.x + Math.cos(th) * Math.cos(el) * sp * age;
      pos[i * 3 + 1] = tipW.y + Math.sin(el) * sp * age - 4.9 * age * age;
      pos[i * 3 + 2] = tipW.z + Math.sin(th) * Math.cos(el) * sp * age;
      if (pos[i * 3 + 1] < tipW.y - 0.25 || r1 > 0.85) pos[i * 3 + 1] = -100;
    }
    spGeo.attributes.position.needsUpdate = true;
  }
  const s = active >= 0 ? seams[active] : null;
  const where = s ? `${isBh(s.x) ? 'Schot' : 'Spant'} ${s.x.toFixed(1).replace('.', ',')} m · ${s.face > 0 ? 'achterzijde' : 'voorzijde'} · ${s.side > 0 ? 'SB' : 'BB'}` : '–';
  ui.counter.innerHTML = `<div><span>Lasnaden</span><b>${welded}</b> / ${seams.length}</div><div><span>Naad</span>${where}</div><div><span>Status</span>${arcOn ? '<i class="on">lassen</i>' : 'positioneren'}</div>`;
}

// ---------------------------------------------------------------- loop + UI
let currentT = 0, playing = !RENDER_MODE, speed = 3;

function resize() {
  const w = W0 || innerWidth, h = H0 || innerHeight;
  renderer.setSize(w, h, false);
  canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
  composer.setSize(w, h);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

const prevTip = new THREE.Vector3();
function frame(t) {
  setTime(t);
  if (follow) {
    const d = tipW.clone().sub(prevTip);
    if (prevTip.lengthSq() > 0 && d.length() < 0.5) { camera.position.add(d); controls.target.add(d); }
    prevTip.copy(tipW);
  }
  controls.update();
  composer.render();
}

const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const seek = (t) => { currentT = Math.max(0, Math.min(DURATION, t)); };
ui.bar.addEventListener('pointerdown', (e) => {
  const r = ui.bar.getBoundingClientRect();
  const go = (ev) => seek(clamp01((ev.clientX - r.left) / r.width) * DURATION);
  go(e);
  const up = () => { removeEventListener('pointermove', go); removeEventListener('pointerup', up); };
  addEventListener('pointermove', go); addEventListener('pointerup', up);
});
const playBtn = document.getElementById('play');
playBtn.onclick = () => { playing = !playing; playBtn.textContent = playing ? '❚❚' : '►'; };
for (const b of document.querySelectorAll('[data-speed]')) {
  b.onclick = () => {
    speed = +b.dataset.speed;
    document.querySelectorAll('[data-speed]').forEach((x) => x.classList.toggle('on', x === b));
  };
}
const aim = () => {
  const d = camera.position.clone().sub(controls.target).normalize().multiplyScalar(1.6);
  controls.target.copy(tipW);
  camera.position.copy(tipW).add(d);
};
document.getElementById('aim').onclick = aim;
const followBtn = document.getElementById('follow');
followBtn.onclick = () => { follow = !follow; prevTip.set(0, 0, 0); followBtn.classList.toggle('on', follow); if (follow) aim(); };
document.getElementById('overview').onclick = () => { follow = false; followBtn.classList.remove('on'); HOME_CAM(); };
document.getElementById('proposalBtn').onclick = () => document.body.classList.toggle('show-proposal');
document.getElementById('closeProposal').onclick = () => document.body.classList.remove('show-proposal');
const exportBtn = document.getElementById('export');
exportBtn.onclick = () => {
  const root = new THREE.Group();
  for (const o of [hull.group, cradle, rig.frame]) root.add(o.clone());
  new GLTFExporter().parse(root, (glb) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([glb], { type: 'model/gltf-binary' }));
    a.download = 'robotlasinstallatie-casco-14m.glb';
    a.click();
  }, () => {}, { binary: true });
};
try { if (window.top !== window) exportBtn.style.display = 'none'; } catch { exportBtn.style.display = 'none'; }
addEventListener('keydown', (e) => {
  if (e.code === 'Space' && !e.target.closest('button')) { e.preventDefault(); playBtn.click(); }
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
    if (playing) { currentT += dt * speed; if (currentT >= DURATION) currentT = 0; }
    frame(currentT);
    ui.fill.style.width = (currentT / DURATION) * 100 + '%';
    ui.time.textContent = fmt(currentT) + ' / ' + fmt(DURATION);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
