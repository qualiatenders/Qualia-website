import * as THREE from 'three';
import { hullPoint, inwardNormal, STATIONS, PLATE_T, keelY, sheerY } from './hullform.js';
import { RIG } from './rig.js';

export const SCENES = [
  { id: 1, t0: 0, t1: 14, title: 'Overzicht', sub: 'Het 14,00 m aluminium casco wordt op het bouwbed in de productiehal geplaatst.' },
  { id: 2, t0: 14, t1: 32, title: 'Bouwframe', sub: 'Het stalen bouw- en robotframe wordt op het casco gezet en per spant vastgebout.' },
  { id: 3, t0: 32, t1: 46, title: 'Robotinstallatie', sub: 'Laag portaal op rails over de volle lengte, met dwarsslede, Z-as en 6-assige lasrobot.' },
  { id: 4, t0: 46, t1: 68, title: 'Lasproces', sub: 'De robot positioneert zich tussen de spanten en last de hoeknaad spant – bodemplaat.' },
  { id: 5, t0: 68, t1: 100, title: 'Volledig productieproces', sub: 'Spant voor spant, van achter naar voren, afwisselend stuurboord en bakboord.' },
  { id: 6, t0: 100, t1: 114, title: 'Eindbeeld', sub: 'Eén systeem: het frame borgt de maatvoering én positioneert de robot.' },
];
export const DURATION = 114;

const ease = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
const ease5 = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * u * (u * (6 * u - 15) + 10));
const clamp01 = (u) => Math.max(0, Math.min(1, u));
const lerp = (a, b, u) => a + (b - a) * u;
export { ease, ease5, clamp01, lerp };

// ---------- Lasnaden ----------
// Per spant twee doorlopende hoeknaden aan de achterzijde van het spant:
// stuurboord kiel -> knik -> gangboord, bakboord gangboord -> knik -> kiel.
export function buildSeams() {
  const seams = [];
  const X = new THREE.Vector3(1, 0, 0);
  for (const x of STATIONS) {
    const xc = x - PLATE_T / 2;
    for (const side of [1, -1]) {
      const pts = [], nrm = [], partOf = [];
      const pc = hullPoint(xc, 'bottom', 1, 1);
      const s0 = Math.min(0.3, 0.05 / Math.max(0.05, Math.abs(pc[2])));
      const NB = 16, NS = 14;
      for (let i = 0; i <= NB; i++) {
        const s = s0 + (0.985 - s0) * (i / NB);
        pts.push(new THREE.Vector3(...hullPoint(xc, 'bottom', s, side)));
        const n = inwardNormal(xc, 'bottom'); nrm.push(new THREE.Vector3(0, n[1], side * n[0])); partOf.push(0);
      }
      for (let i = 0; i <= NS; i++) {
        const s = 0.015 + 0.9 * (i / NS);
        pts.push(new THREE.Vector3(...hullPoint(xc, 'side', s, side)));
        const n = inwardNormal(xc, 'side'); nrm.push(new THREE.Vector3(0, n[1], side * n[0])); partOf.push(1);
      }
      // hoekpunt knik: normaal = gemiddelde
      let N = nrm.map((v, i) => {
        const acc = new THREE.Vector3();
        for (let k = -3; k <= 3; k++) { const j = Math.max(0, Math.min(nrm.length - 1, i + k)); acc.add(nrm[j]); }
        return acc.normalize();
      });
      let P = pts.map((p, i) => p.clone().addScaledVector(N[i], 0.006).addScaledVector(X, -0.006));
      if (side < 0) { P = P.reverse(); N = N.reverse(); partOf.reverse(); }
      const dirs = P.map((p, i) => {
        const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)];
        const tr = b.clone().sub(a).normalize();
        return new THREE.Vector3().addScaledVector(X, 0.8).addScaledVector(N[i], -1).addScaledVector(tr, 0.18).normalize();
      });
      // lengtes
      const cum = [0];
      for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + P[i].distanceTo(P[i - 1]));
      const length = cum[cum.length - 1];
      const iKnik = side > 0 ? NB : NS;
      const uKnik = cum[iKnik] / length;
      const midB = pts[Math.floor(NB / 2)], midS = pts[NB + 1 + Math.floor(NS / 2)];
      seams.push({ x, side, pts: P, dirs, cum, length, uKnik, iKnik, midB, midS, curve: new THREE.CatmullRomCurve3(P, false, 'catmullrom', 0.2) });
    }
  }
  return seams;
}

export function seamDirAt(seam, u) {
  const L = u * seam.length, c = seam.cum;
  let i = 1;
  while (i < c.length - 1 && c[i] < L) i++;
  const f = clamp01((L - c[i - 1]) / Math.max(1e-6, c[i] - c[i - 1]));
  return seam.dirs[i - 1].clone().lerp(seam.dirs[i], f).normalize();
}

/** Kies de Z-hoogte zo dat de pols op ca. 1,55 m van de schouder ligt (arm half gestrekt). */
function byFor(gx, cz, seam, i) {
  const p = seam.pts[i], d = seam.dirs[i];
  const wc = p.clone().addScaledVector(d, -RIG.Lt);
  const horiz = Math.max(0, Math.hypot(wc.x - gx, wc.z - cz) - RIG.a1);
  const reach = 1.55;
  const dy = Math.sqrt(Math.max(0.04, reach * reach - horiz * horiz));
  return Math.max(RIG.byMin, Math.min(RIG.byMax, wc.y + RIG.h1 + dy));
}
const gxFor = (seam) => Math.max(RIG.gxMin, Math.min(RIG.gxMax, seam.x - (seam.x > 12.9 ? 1.6 : seam.x > 11.5 ? 1.2 : 0.9)));
function axesBottom(seam) {
  const gx = gxFor(seam), cz = seam.side * 0.5;
  const i = seam.side > 0 ? Math.floor(seam.iKnik / 2) : seam.pts.length - 1 - Math.floor((seam.pts.length - 1 - seam.iKnik) / 2);
  return { gx, cz, by: byFor(gx, cz, seam, i) };
}
function axesSide(seam) {
  const gx = gxFor(seam), cz = seam.side * 0.95;
  const i = seam.side > 0 ? Math.floor((seam.iKnik + seam.pts.length - 1) / 2) : Math.floor(seam.iKnik / 2);
  return { gx, cz, by: byFor(gx, cz, seam, i) };
}
/** Assen tijdens het lassen: gecoördineerd meebewegen rond de knik. */
export function weldAxes(seam, u) {
  const A = axesBottom(seam), B = axesSide(seam);
  let w = ease(clamp01((u - (seam.uKnik - 0.18)) / 0.36));
  if (seam.side < 0) w = 1 - w;
  return { gx: lerp(A.gx, B.gx, w), cz: lerp(A.cz, B.cz, w), by: lerp(A.by, B.by, w) };
}

/** Parkeerstand: gestrekte arm naar voren, ruim boven de dwarsjukken. */
export function parkTarget(axes) {
  const base = new THREE.Vector3(axes.gx, axes.by, axes.cz);
  const d = new THREE.Vector3(1, -0.3, 0).normalize();
  const wc = base.clone().add(new THREE.Vector3(RIG.a1 + 1.83, -RIG.h1 + 0.1, 0));
  return { tip: wc.addScaledVector(d, RIG.Lt), dir: d };
}

// ---------- Programma (volgorde van bewegingen) ----------
export function buildProgram(seams) {
  const segs = [];
  let t = 46;
  const park0 = { gx: 0.1, cz: 0, by: RIG.byMax };
  const p0 = parkTarget(park0);
  let state = { axes: park0, tip: p0.tip, dir: p0.dir };

  const push = (dur, to, type, seamIdx = -1) => {
    segs.push({ t0: t, t1: t + dur, from: state, to, type, seam: seamIdx });
    t += dur;
    state = to;
  };
  const doSeam = (k, d) => {
    const s = seams[k];
    const a0 = weldAxes(s, 0), a1 = weldAxes(s, 1);
    const d0 = s.dirs[0], d1 = s.dirs[s.dirs.length - 1];
    const start = s.pts[0], end = s.pts[s.pts.length - 1];
    push(d[0], { axes: a0, tip: start.clone().addScaledVector(d0, -0.3), dir: d0 }, 'travel', k);
    push(d[1], { axes: a0, tip: start.clone(), dir: d0 }, 'approach', k);
    push(d[2], { axes: a1, tip: end.clone(), dir: d1 }, 'weld', k);
    push(d[3], { axes: a1, tip: end.clone().addScaledVector(d1, -0.3), dir: d1 }, 'retract', k);
  };

  // Scène 4: twee naden in detail
  doSeam(0, [3.2, 1.4, 9.0, 1.0]);
  doSeam(1, [2.0, 0.8, 4.0, 0.6]);
  // Scène 5: rest in tijdsverloop
  t = SCENES[4].t0;
  const startIdx = segs.length;
  for (let k = 2; k < seams.length; k++) doSeam(k, [seams[k].x !== seams[k - 1].x ? 1.3 : 1.0, 0.3, seams[k].length * 0.9, 0.3]);
  const T0 = SCENES[4].t0, T1 = SCENES[4].t1 - 2.2;
  const scale = (T1 - T0) / (t - T0);
  for (let i = startIdx; i < segs.length; i++) {
    segs[i].t0 = T0 + (segs[i].t0 - T0) * scale;
    segs[i].t1 = T0 + (segs[i].t1 - T0) * scale;
  }
  t = T1 + 0.2;
  const parkEnd = { gx: RIG.gxMax, cz: 0, by: RIG.byMax };
  const pe = parkTarget(parkEnd);
  push(1.8, { axes: parkEnd, tip: pe.tip, dir: pe.dir }, 'travel');
  return { segs, timeScale5: scale };
}

/** Staat van assen + gereedschapsdoel op tijd t (alleen binnen het programma). */
export function programState(prog, seams, t) {
  const segs = prog.segs;
  if (t < segs[0].t0) return null;
  let seg = segs[segs.length - 1];
  for (let i = 0; i < segs.length; i++) {
    if (t < segs[i].t0) { const p = segs[i - 1]; return { axes: p.to.axes, tip: p.to.tip.clone(), dir: p.to.dir.clone(), arc: false, seg: p, u: 1 }; }
    if (t < segs[i].t1) { seg = segs[i]; break; }
  }
  const u = clamp01((t - seg.t0) / (seg.t1 - seg.t0));
  const A = seg.from.axes, B = seg.to.axes;
  if (seg.type === 'weld') {
    const s = seams[seg.seam];
    return { axes: weldAxes(s, u), tip: s.curve.getPointAt(u), dir: seamDirAt(s, u), arc: u > 0.004 && u < 0.996, seg, u };
  }
  const e = ease5(u);
  const axes = { gx: lerp(A.gx, B.gx, e), cz: lerp(A.cz, B.cz, e), by: lerp(A.by, B.by, e) };
  let tip;
  if (seg.type === 'travel') {
    const a = seg.from.tip, b = seg.to.tip;
    const lift = 0.3 + 0.5 * Math.min(1, Math.abs(B.gx - A.gx) + 0.5 * Math.abs(B.cz - A.cz));
    const c = a.clone().add(b).multiplyScalar(0.5);
    c.y = Math.max(a.y, b.y) + lift;
    const ia = 1 - e;
    tip = a.clone().multiplyScalar(ia * ia).addScaledVector(c, 2 * ia * e).addScaledVector(b, e * e);
  } else {
    tip = seg.from.tip.clone().lerp(seg.to.tip, e);
  }
  const dir = seg.from.dir.clone().lerp(seg.to.dir, e).normalize();
  return { axes, tip, dir, arc: false, seg, u };
}

/** Assen tijdens scène 1–3 (robot in parkeerstand). */
export function preAxes(t) {
  const park = { gx: RIG.gxMin + 0.05, cz: 0, by: RIG.byMax };
  if (t < 33) return park;
  // 33-35 stil, 35-40 naar voren, 40-42.5 slede + Z demo, 42.5-45.5 terug
  const g0 = park.gx, g1 = 10.0;
  let gx = g0, cz = 0, by = RIG.byMax;
  if (t < 35) gx = g0;
  else if (t < 40) gx = lerp(g0, g1, ease5((t - 35) / 5));
  else if (t < 42.6) {
    gx = g1;
    const u = (t - 40) / 2.6;
    cz = Math.sin(u * Math.PI * 2) * 1.2 * Math.sin(u * Math.PI);
    by = RIG.byMax - 0.45 * Math.sin(Math.PI * clamp01((u - 0.15) / 0.7));
  } else gx = lerp(g1, 0.1, ease5((t - 42.6) / 3.2));
  return { gx, cz, by };
}
