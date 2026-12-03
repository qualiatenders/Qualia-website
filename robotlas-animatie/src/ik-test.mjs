// Controle: bereikbaarheid, gewrichtssnelheden en botsing arm <-> dek/portaal.
import * as THREE from 'three';
import { buildSeams, buildProgram, programState } from './timeline.js';
import { computeJointTrack } from './motion.js';
import { RIG } from './rig.js';
import { sheerY, openingHalf } from './hullform.js';
const seams = buildSeams();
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
  for (const P of pts) {
    if (P.y > sheerY(P.x) - 0.09 && Math.abs(P.z) > openingHalf(P.x) - 0.08) hit = 'dek';
    if (Math.abs(P.x - gx) < 0.36 && P.y > RIG.girderY0 - 0.1) hit = 'portaal';
  }
  if (hit) { hits++; if (process.env.ALL || c++ < 12) console.log('BOTSING', hit, t.toFixed(2), key, st?.seg.seam, seams[st?.seg.seam]?.x, seams[st?.seg.seam]?.side, 'u', (st?.u ?? 0).toFixed(2), 'tipY', st?.tip.y.toFixed(2), 'tipZ', st?.tip.z.toFixed(2), 'by', by.toFixed(2), 'cz', cz.toFixed(2)); }
}
for (const [k, S] of Object.entries(stats)) console.log(k.padEnd(10), 'n', S.n, 'max gewrichtssnelheid', S.maxRate.toFixed(2), 'rad/s @', S.at.toFixed(1));
console.log('botsingen (samples):', hits);
