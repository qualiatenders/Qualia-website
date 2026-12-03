import * as THREE from 'three';
import { programState, parkTarget, HOME, ease5, clamp01, lerp } from './timeline.js';
import { solveIKContinuous, refitWrist } from './rig.js';

/**
 * Berekent vooraf het volledige gewrichtsverloop (deterministisch, continu).
 * Verplaatsingen ('travel') zijn PTP-bewegingen in gewrichtsruimte; naderen,
 * lassen en terugtrekken zijn lineaire bewegingen van de toortspunt.
 */
export function computeJointTrack(prog, seams, duration, dt = 1 / 120) {
  const n = Math.ceil(duration / dt) + 2;
  const Q = new Float32Array(n * 6);
  const AX = new Float32Array(n * 3);
  const ARC = new Uint8Array(n);
  let prev = null;
  const travelCache = new Map();
  const v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const t = i * dt;
    let st = t >= prog.segs[0].t0 ? programState(prog, seams, t) : null;
    let q;
    let axes;
    if (!st) {
      axes = HOME;
      const p = parkTarget(axes);
      q = solveIKContinuous(v.set(axes.gx, axes.by, axes.cz), p.tip, p.dir, prev).q;
    } else if (st.seg.type === 'travel' && st.u < 1) {
      axes = st.axes;
      let tc = travelCache.get(st.seg);
      if (!tc) {
        const qa = prev.slice();
        const B = st.seg.to.axes;
        const qb = solveIKContinuous(new THREE.Vector3(B.gx, B.by, B.cz), st.seg.to.tip, st.seg.to.dir, qa, st.seg.to.elbow).q;
        tc = { qa, qb };
        travelCache.set(st.seg, tc);
      }
      const e = ease5(st.u);
      q = tc.qa.map((a, k) => lerp(a, tc.qb[k], e));
    } else {
      axes = st.axes;
      q = solveIKContinuous(v.set(axes.gx, axes.by, axes.cz), st.tip, st.dir, prev, st.seg.to.elbow).q;
      // polssingulariteit: draaisnelheid as 4 begrenzen (max. 2,5 rad/s)
      const maxStep = 2.5 * dt;
      if (prev && Math.abs(q[3] - prev[3]) > maxStep) {
        q[3] = prev[3] + Math.sign(q[3] - prev[3]) * maxStep;
        refitWrist(q, st.dir);
      }
    }
    Q.set(q, i * 6);
    AX[i * 3] = axes.gx; AX[i * 3 + 1] = axes.cz; AX[i * 3 + 2] = axes.by;
    ARC[i] = st && st.arc ? 1 : 0;
    prev = q;
  }
  return {
    dt, n, Q, AX, ARC,
    sample(t, outQ, outAx) {
      const f = clamp01(t / (dt * (n - 1))) * (n - 1);
      const i = Math.min(n - 2, Math.floor(f)), w = f - i;
      for (let k = 0; k < 6; k++) outQ[k] = Q[i * 6 + k] * (1 - w) + Q[(i + 1) * 6 + k] * w;
      for (let k = 0; k < 3; k++) outAx[k] = AX[i * 3 + k] * (1 - w) + AX[(i + 1) * 3 + k] * w;
      return ARC[i] === 1 && ARC[i + 1] === 1;
    },
  };
}
