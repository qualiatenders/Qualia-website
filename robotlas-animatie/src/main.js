import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

import { makeMaterials } from './materials.js';
import { buildHull, buildCradle } from './hull.js';
import { buildRig } from './rig.js';
import { buildWorkshop } from './workshop.js';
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
// opbouw naast de boot, handmatig gelast door twee lassers
const workshop = buildWorkshop(M);
workshop.group.position.set(1.5, 0, 7.6);
scene.add(workshop.group);

// ---------------------------------------------------------------- lasprogramma
// Twee robots op één portaal: het programma is voor bakboord, stuurboord last tegelijk het spiegelbeeld.
const seams = buildSeams();
const progSeams = seams.filter((s) => s.side === 1);
const prog = buildProgram(progSeams);
const DURATION = prog.duration;
const track = computeJointTrack(prog, progSeams, DURATION, 1 / 60);
const winA = progSeams.map(() => null);
for (const s of prog.segs) if (s.type === 'weld') winA[s.seam] = [s.t0, s.t1];
const weldWin = seams.map((s) => winA[progSeams.findIndex((p) => p.x === s.x && p.face === s.face && !!p.deck === !!s.deck)]);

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
const NSP = 120;
function makeArc() {
  const group = new THREE.Group();
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: new THREE.Color(4, 4.6, 5.5), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  sprite.scale.setScalar(0.12);
  group.add(sprite);
  group.add(new THREE.Mesh(new THREE.SphereGeometry(0.008, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(14, 16, 20) })));
  group.add(new THREE.Mesh(new THREE.SphereGeometry(0.012, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 6, 3) })));
  const light = new THREE.PointLight(0xcfe0ff, 0, 3.5, 2);
  group.add(light);
  scene.add(group);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(NSP * 3), 3));
  const sparks = new THREE.Points(geo, new THREE.PointsMaterial({ map: sparkTex, size: 0.016, color: new THREE.Color(8, 5.5, 2.8), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  sparks.frustumCulled = false;
  scene.add(sparks);
  return { group, sprite, light, geo, sparks };
}
const arcs = [makeArc(), makeArc(), makeArc(), makeArc()];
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
const HOME_CAM = () => {
  // hele boot in beeld; bij smal (staand) scherm verder terug
  const portrait = camera.aspect < 1;
  const k = portrait ? Math.min(1.5, 0.75 / camera.aspect) : Math.min(1.4, Math.max(1, 1.5 / camera.aspect));
  const tgt = Wv(7.0, 0.8, 0);
  // staand scherm: meer vanaf de spiegel in de lengterichting kijken, zodat de boot verticaal in beeld past
  const off = (portrait ? new THREE.Vector3(-17.5, 16.0, 6.0) : new THREE.Vector3(-13.6, 12.6, 12.8)).multiplyScalar(k);
  controls.target.copy(tgt); camera.position.copy(tgt).add(off);
};
HOME_CAM();
if (params.has('cam')) {
  const c = params.get('cam').split(',').map(Number);
  camera.position.copy(Wv(c[0], c[1], c[2])); controls.target.copy(Wv(c[3], c[4], c[5]));
}
controls.update();

// ---------------------------------------------------------------- staat op tijd t
const _q = new Float32Array(6), _ax = new Float32Array(3);
let tipW = new THREE.Vector3();

function setTime(t) {
  const arcOn = track.sample(t, _q, _ax);
  rig.setAxes(_ax[0], _ax[1], _ax[2]);
  rig.robot.setJoints(Array.from(_q));
  rig.robotB.setJoints(Array.from(_q));
  rig.updateHoses();
  rig.frame.updateMatrixWorld(true);
  tipW = rig.robot.tip.getWorldPosition(new THREE.Vector3());
    seams.forEach((s, k) => {
    const w = weldWin[k], b = beads[k], so = soot[k];
    const p = clamp01((t - w[0]) / (w[1] - w[0]));
    b.visible = so.visible = p > 0;
    if (p > 0) {
      b.geometry.setDrawRange(0, Math.floor(p * b.userData.segs) * 36);
      so.geometry.setDrawRange(0, Math.floor(p * so.userData.segs) * 36);
      b.material.emissiveIntensity = p < 1 ? 0.9 : Math.max(0, 0.9 * (1 - (t - w[1]) / 1.6));
    }
  });
  const ws = workshop.update(t);
  const tips = [tipW, rig.robotB.tip.getWorldPosition(new THREE.Vector3()), ws[0].tip, ws[1].tip];
  const ons = [arcOn, arcOn, ws[0].on, ws[1].on];
  arcs.forEach((A, ai) => {
    A.group.visible = A.sparks.visible = ons[ai];
    if (!ons[ai]) return;
    const tw = tips[ai];
    A.group.position.copy(tw);
    const fl = 0.75 + 0.25 * hash(Math.floor(t * 60) + ai * 17) + 0.15 * Math.sin(t * 91 + ai * 2.1);
    A.light.intensity = 2.2 * fl;
    A.sprite.scale.setScalar(0.08 + 0.04 * fl);
    const pos = A.geo.attributes.position.array;
    for (let i = 0; i < NSP; i++) {
      const j = i + ai * 977;
      const P = 0.25 + 0.3 * hash(j + 1);
      const ph = hash(j + 7) * P;
      const age = (t + ph) % P;
      const k = Math.floor((t + ph) / P);
      const r1 = hash(j * 13 + k * 7.1), r2 = hash(j * 7 + k * 3.3), r3 = hash(j * 3 + k * 11.7);
      const sp = 0.8 + 2.6 * r1, th = r2 * Math.PI * 2, el = 0.15 + r3 * 0.9;
      pos[i * 3] = tw.x + Math.cos(th) * Math.cos(el) * sp * age;
      pos[i * 3 + 1] = tw.y + Math.sin(el) * sp * age - 4.9 * age * age;
      pos[i * 3 + 2] = tw.z + Math.sin(th) * Math.cos(el) * sp * age;
      if (pos[i * 3 + 1] < tw.y - 0.25 || r1 > 0.85) pos[i * 3 + 1] = -100;
    }
    A.geo.attributes.position.needsUpdate = true;
  });
}

// ---------------------------------------------------------------- loop + UI
let currentT = 0;
const SPEED = 3;

function resize() {
  const w = W0 || innerWidth, h = H0 || innerHeight;
  renderer.setSize(w, h, false);
  canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
  composer.setSize(w, h);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();
if (!params.has('cam')) { HOME_CAM(); controls.update(); }

function frame(t) {
  setTime(t);
  controls.update();
  composer.render();
}

{
  document.getElementById('fallback')?.remove();
  const hint = document.getElementById('hint');
  if (RENDER_MODE) hint.remove();
  else {
    const hide = () => hint.classList.add('hide');
    controls.addEventListener('start', () => setTimeout(hide, 1500), { once: true });
    setTimeout(hide, 12000);
  }
}

if (RENDER_MODE) {
  // ?orbit: camera draait om de boot (heldvideo); t = videotijd, programma loopt 3x
  const ORBIT = params.has('orbit');
  const oT = +params.get('T') || 30, oR = +params.get('R') || 17, oY = +params.get('Y') || 8.5, oT0 = +params.get('t0') || 30;
  window.__renderAt = (t) => {
    if (ORBIT) {
      const a = 2.39 + (t / oT) * Math.PI * 2, tgt = Wv(7.0, 0.7, 0);
      camera.position.set(tgt.x - oR * Math.cos(a - Math.PI), tgt.y + oY, tgt.z + oR * Math.sin(a));
      controls.target.copy(tgt);
      camera.lookAt(tgt);
      frame(oT0 + t * 3);
    } else frame(t);
    return true;
  };
  window.__duration = DURATION;
  window.__ready = true;
} else {
  let last = performance.now();
  const loop = (now) => {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    currentT += dt * SPEED; if (currentT >= DURATION) currentT = 0;
    frame(currentT);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
