import * as THREE from 'three';
import { buildSeams, buildProgram, programState } from './timeline.js';
import { computeJointTrack } from './motion.js';
import { RIG } from './rig.js';
const seams = buildSeams();
const prog = buildProgram(seams);
const tr = computeJointTrack(prog, seams, 114);
const stats = {};
const thr = +process.argv[2] || 1e9; let c = 0;
for (let i = 1; i < tr.n - 1; i++) {
  const t = i * tr.dt;
  const st = t >= 46 ? programState(prog, seams, t) : null;
  const key = (t < 46 ? 'pre' : t < 68 ? 'S4' : 'S5') + ':' + (st ? st.seg.type : 'park');
  const S = stats[key] ??= { n: 0, maxRate: 0, at: 0, j: 0, maxEy: -9, eyAt: 0 };
  S.n++;
  const q = Array.from(tr.Q.slice(i * 6, i * 6 + 6)), p = Array.from(tr.Q.slice(i * 6 - 6, i * 6));
  const rates = q.slice(0, 5).map((v, k) => Math.abs(v - p[k]) / tr.dt);
  const r = Math.max(...rates);
  if (r > S.maxRate) { S.maxRate = r; S.at = t; S.j = rates.indexOf(r); }
  const gx = tr.AX[i * 3], cz = tr.AX[i * 3 + 1], by = tr.AX[i * 3 + 2];
  const el = new THREE.Vector3(RIG.a1 + RIG.L2 * Math.cos(q[1]), -RIG.h1 + RIG.L2 * Math.sin(q[1]), 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), q[0]).add(new THREE.Vector3(gx, by, cz));
  const hit = Math.abs(el.x - gx) < 0.36 && el.y > 2.78;
  if (hit) { S.maxEy = Math.max(S.maxEy, el.y); S.eyAt = t; }
  if ((r > thr) && c++ < 30) console.log(t.toFixed(3), key, st?.seg.seam, 'j' + rates.indexOf(r), r.toFixed(1), q.map(v => v.toFixed(2)).join(','));
}
for (const [k, S] of Object.entries(stats)) console.log(k.padEnd(16), 'n', S.n, 'maxRate', S.maxRate.toFixed(1), 'j' + S.j, '@', S.at.toFixed(2), 'girderHitMaxY', S.maxEy.toFixed(2), '@', S.eyAt.toFixed(2));
// hits detail
for (let i = 1; i < tr.n - 1; i++) {
  const t = i * tr.dt; if (t < 90) continue;
  const q = Array.from(tr.Q.slice(i * 6, i * 6 + 6));
  const gx = tr.AX[i * 3], cz = tr.AX[i * 3 + 1], by = tr.AX[i * 3 + 2];
  const el = new THREE.Vector3(RIG.a1 + RIG.L2 * Math.cos(q[1]), -RIG.h1 + RIG.L2 * Math.sin(q[1]), 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), q[0]).add(new THREE.Vector3(gx, by, cz));
  if (Math.abs(el.x - gx) < 0.36 && el.y > 2.78 && (i % 3 == 0)) { const st = programState(prog, seams, t); console.log('HIT', t.toFixed(2), st.seg.type, st.seg.seam, seams[st.seg.seam]?.x, 'by', by.toFixed(2), 'q', q.map(v=>v.toFixed(2)).join(','), 'el', el.toArray().map(v=>v.toFixed(2)).join(',')); }
}
