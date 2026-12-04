// Controle: bereikbaarheid, gewrichtssnelheden en botsing arm <-> dek/portaal.
import * as THREE from 'three';
import { buildSeams, buildProgram, programState } from './timeline.js';
import { computeJointTrack } from './motion.js';
import { RIG } from './rig.js';
import { sheerY, openingHalf, halfBeam, STATIONS } from './hullform.js';
const seams = buildSeams().filter((s) => s.side === 1); // robot bakboord; stuurboord is het spiegelbeeld
const prog = buildProgram(seams);
const tr = computeJointTrack(prog, seams, prog.duration, 1 / 60);
console.log('naden', seams.length, 'programmaduur', prog.duration.toFixed(1), 's');
const Y = new THREE.Vector3(0, 1, 0);
const stats = {}; let hits = 0; const thr = +process.argv[2] || 1e9; let c = 0;
for (let i = 1; i < tr.n - 1; i++) {
  const t = i * tr.dt;
  const st = programState(prog, seams, t);
  const key = st ? st.seg.type : 'home';
  const S = stats[key] ??= { n: 0, maxRate: 0, at: 0, unreach: 0 };
  S.n++;
  const q = Array.from(tr.Q.slice(i * 6, i * 6 + 6)), p = Array.from(tr.Q.slice(i * 6 - 6, i * 6));
  const r = Math.max(...q.slice(0, 5).map((v, k) => Math.abs(v - p[k]) / tr.dt));
  if (r > S.maxRate) { S.maxRate = r; S.at = t; }
  const gx = tr.AX[i * 3], cz = tr.AX[i * 3 + 1], by = tr.AX[i * 3 + 2];
  const base = new THREE.Vector3(gx, by, cz);
  const sh = new THREE.Vector3(RIG.a1, -RIG.h1, 0).applyAxisAngle(Y, q[0]).add(base);
  const el = new THREE.Vector3(RIG.a1 + RIG.L2 * Math.cos(q[1]), -RIG.h1 + RIG.L2 * Math.sin(q[1]), 0).applyAxisAngle(Y, q[0]).add(base);
  const a = q[1] + q[2];
  const wr = el.clone().add(new THREE.Vector3(RIG.L3 * Math.cos(a), RIG.L3 * Math.sin(a), 0).applyAxisAngle(Y, q[0]));
  const pts = [];
  for (let k = 0; k <= 6; k++) pts.push(sh.clone().lerp(el, k / 6), el.clone().lerp(wr, k / 6));
  let hit = null;
  if (st && (key === 'weld' || key === 'approach' || key === 'retract')) {
    const wc = st.tip.clone().addScaledVector(st.dir, -RIG.Lt);
    if (wc.distanceTo(wr) > 0.01) { hit = 'onbereikbaar'; globalThis.HP = wc.clone(); globalThis.HSE = [sh.clone(), el.clone(), wr.clone()]; }
  }
  // spiegelvlak: de andere robot is het spiegelbeeld in z=0
  const tipP = wr.clone().add(new THREE.Vector3(RIG.Lt*0.0,0,0));
  { const st2 = st; if (st2 && Math.min(st2.tip.z, wr.z) < 0.04) hit = 'andere robot (toorts)'; }
  for (const P of pts) {
    const az = Math.abs(P.z), sy = sheerY(P.x);
    if (P.z < 0.085) { hit = 'andere robot'; globalThis.HP = P.clone(); globalThis.HSE = [sh.clone(), el.clone(), wr.clone()]; }
    // dek + malring + consoles (laag op het dek, buiten de opening)
    const outb = az > RIG.beamZ + 0.13;
    if (P.y > sy - 0.09 && P.y < sy + (outb ? 0.02 + 0.075 : 0.22) && az > openingHalf(P.x) - 0.08) { hit = 'dek'; globalThis.HP = P.clone(); globalThis.HSE = [sh.clone(), el.clone(), wr.clone()]; }
    // railligger + rail/tandheugel
    if (az > RIG.beamZ - RIG.beamW / 2 - 0.07 && az < RIG.beamZ + RIG.beamW / 2 + 0.07 && P.y > sy - 0.05 && P.y < RIG.railTop + 0.09) hit = 'railligger';
    // dekspanten (bij een station) en de huidplaat erboven
    const ns = STATIONS.reduce((a, b) => (Math.abs(b - P.x) < Math.abs(a - P.x) ? b : a));
    if (Math.abs(P.x - ns) < 0.07 && az > halfBeam(ns) - 0.42 - 0.06 && P.y > sy - 0.05 && P.y < sy + 0.85 + 0.06) hit = 'dekspant';
    if (az > halfBeam(P.x) - 0.07 && P.y > sy - 0.05 && P.y < sy + 0.9) hit = 'huid';
    // portaal: twee liggers over de volle breedte, wagens op de rails
    const ar = 0.075; // armstraal
    for (const dx of [-0.2, 0.2]) if (Math.abs(P.x - gx - dx) < 0.07 + ar && P.y > RIG.girderY0 - ar && P.y < RIG.girderY1 + 0.03 + ar && az < RIG.beamZ + 0.2) { hit = 'portaal'; globalThis.HP = P.clone(); globalThis.HSE = [sh.clone(), el.clone(), wr.clone()]; }
    if (Math.abs(P.x - gx) < RIG.truckHX + ar && az > RIG.beamZ - 0.12 - ar && az < RIG.beamZ + 0.12 + ar && P.y > RIG.truckY0 - ar && P.y < RIG.truckY0 + 0.16 + ar) hit = 'portaalwagen';
    if (Math.abs(P.x - gx) < 0.08 + ar && Math.abs(az - RIG.beamZ) < 0.08 + ar && P.y > RIG.truckY0 && P.y < RIG.truckY1) hit = 'portaalpoot';
    if (Math.abs(P.x - gx) < 0.4 + ar && az > 1.6 - ar && P.y > RIG.girderY1 - 0.08 - ar) hit = 'lasmachine';
  }
  if (hit) { const kk = key + '/' + hit; (globalThis.SUM ??= {})[kk] = (SUM[kk] || 0) + 1; hits++; if (process.env.ALL || c++ < +(process.env.NP ?? 12)) console.log('BOTSING', hit, t.toFixed(2), key, st?.seg.seam, seams[st?.seg.seam]?.x, seams[st?.seg.seam]?.side, 'u', (st?.u ?? 0).toFixed(2), 'tipY', st?.tip.y.toFixed(2), 'tipZ', st?.tip.z.toFixed(2), 'by', by.toFixed(2), 'cz', cz.toFixed(2), 'deck', !!seams[st?.seg.seam]?.deck, hit === 'portaal' || hit === 'dek' || hit === 'andere robot' || hit === 'onbereikbaar' ? 'P ' + HP.toArray().map((v) => v.toFixed(2)) + ' sh/el/wr ' + HSE.map((v) => v.toArray().map((w) => w.toFixed(2)).join(',')).join(' | ') + ' gx ' + gx.toFixed(2) : ''); }
}
for (const [k, S] of Object.entries(stats)) console.log(k.padEnd(10), 'n', S.n, 'max gewrichtssnelheid', S.maxRate.toFixed(2), 'rad/s @', S.at.toFixed(1));
console.log('botsingen (samples):', hits, JSON.stringify(globalThis.SUM || {}));
