import * as THREE from 'three';
import { section, hullPoint, inwardNormal, STATIONS, PLATE_T, OPENING, BENCH, halfBeam, sheerY } from './hullform.js';
import { RIG } from './rig.js';

const ease = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
const ease5 = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * u * (u * (6 * u - 15) + 10));
const clamp01 = (u) => Math.max(0, Math.min(1, u));
const lerp = (a, b, u) => a + (b - a) * u;
export { ease, ease5, clamp01, lerp };

// ---------- Lasnaden ----------
// Per spant twee doorlopende hoeknaden aan de achterzijde van het spant:
// stuurboord kiel -> knik -> gangboord, bakboord gangboord -> knik -> kiel.
/** Vlakken in het ruim: achterschot, spanten, voorschot. */
export const HOLD_PLANES = [OPENING.xa, ...STATIONS.filter((x) => x > OPENING.xa + 1e-6 && x < BENCH.x0)]; // tot aan de voorbank

export function buildSeams() {
  const seams = [];
  const list = [];
  for (let i = 0; i < HOLD_PLANES.length - 1; i++) {
    // per vak: voorzijde van het achterste spant, dan achterzijde van het voorste spant
    list.push({ x: HOLD_PLANES[i], face: -1 }, { x: HOLD_PLANES[i + 1], face: 1 });
  }
  for (const { x, face } of list) {
    // face 1 = achterzijde (toorts kijkt naar voren), -1 = voorzijde (toorts kijkt naar achteren)
    const X = new THREE.Vector3(face, 0, 0);
    const xc = x - face * PLATE_T / 2;
    for (const side of [1, -1]) {
      const pts = [], nrm = [], partOf = [];
      const pc = hullPoint(xc, 'bottom', 1, 1);
      const s0 = Math.min(0.4, (x > 9 ? 0.2 : 0.12) / Math.max(0.05, Math.abs(pc[2])));
      const NB = 16, NS = 14;
      for (let i = 0; i <= NB; i++) {
        const s = s0 + (0.985 - s0) * (i / NB);
        pts.push(new THREE.Vector3(...hullPoint(xc, 'bottom', s, side)));
        const n = inwardNormal(xc, 'bottom'); nrm.push(new THREE.Vector3(0, n[1], side * n[0])); partOf.push(0);
      }
      for (let i = 0; i <= NS; i++) {
        const { C: Cs, S: Ss } = section(xc);
        const sTop = Math.min(0.915, (Ss[1] - 0.18 - Cs[1]) / (Ss[1] - Cs[1]));
        const s = 0.015 + (sTop - 0.015) * (i / NS);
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
      // beide boorden van kiel naar boven (stijgend lassen)
      const dirs = P.map((p, i) => {
        const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)];
        const tr = b.clone().sub(a).normalize();
        // bodem: duwend lassen (toorts helt naar buiten, weg van de middenlijn en de andere robot); zijkant: slepend
        const wb = clamp01((i - (NB - 4)) / 8);
        const k = lerp(-0.3, 0.18, wb);
        return new THREE.Vector3().addScaledVector(X, 0.8).addScaledVector(N[i], -1).addScaledVector(tr, k).normalize();
      });
      // lengtes
      const cum = [0];
      for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + P[i].distanceTo(P[i - 1]));
      const length = cum[cum.length - 1];
      const iKnik = NB;
      const uKnik = cum[iKnik] / length;
      const midB = pts[Math.floor(NB / 2)], midS = pts[NB + 1 + Math.floor(NS / 2)];
      seams.push({ x, face, side, pts: P, dirs, cum, length, uKnik, iKnik, midB, midS, curve: new THREE.CatmullRomCurve3(P, false, 'catmullrom', 0.2) });
    }
  }
  // ---------- Boven dek: dekspant <-> doorgetrokken huidplaat (verticale hoeknaad) ----------
  // Robot staat 1,6 m verder in langsrichting, slede aan het boord; elleboog boven de railligger.
  for (const side of [1, -1]) {
    const list = [];
    for (const x of HOLD_PLANES) {
      if (x - DECK_REACH >= RIG.gxMin - 1e-6) list.push({ x, face: 1 });
      if (x + DECK_REACH <= RIG.gxMax + 1e-6) list.push({ x, face: -1 });
    }
    // per boord: eerst alle achterzijden (portaal achter het spant) van achter naar voren, dan de voorzijden terug
    list.sort((a, b) => (b.face - a.face) || (a.face > 0 ? a.x - b.x : b.x - a.x));
    for (const { x, face } of list) {
      const X = new THREE.Vector3(face, 0, 0);
      const xc = x - face * (PLATE_T / 2 + 0.006);
      const zc = side * (halfBeam(x) - 0.008 - 0.006);
      const y0 = sheerY(x) + 0.05, y1 = sheerY(x) + 0.75;
      const P = [], dirs = [];
      const NN = 10;
      for (let i = 0; i <= NN; i++) {
        P.push(new THREE.Vector3(xc, y0 + (y1 - y0) * (i / NN), zc));
        dirs.push(new THREE.Vector3().addScaledVector(X, 0.8).add(new THREE.Vector3(0, -0.9, side)).normalize());
      }
      const cum = [0];
      for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + P[i].distanceTo(P[i - 1]));
      const axes = { gx: x - face * DECK_REACH, cz: side * 1.3, by: 2.75 };
      seams.push({ x, face, side, deck: true, axes, pts: P, dirs, cum, length: cum[cum.length - 1], uKnik: 0, iKnik: 0,
        midB: P[0], midS: P[5], curve: new THREE.CatmullRomCurve3(P, false, 'catmullrom', 0.2) });
    }
  }
  return seams;
}
export const DECK_REACH = 1.1;

export function seamDirAt(seam, u) {
  const L = u * seam.length, c = seam.cum;
  let i = 1;
  while (i < c.length - 1 && c[i] < L) i++;
  const f = clamp01((L - c[i - 1]) / Math.max(1e-6, c[i] - c[i - 1]));
  return seam.dirs[i - 1].clone().lerp(seam.dirs[i], f).normalize();
}

/** Kies de Z-hoogte zo dat de pols op ca. 1,55 m van de schouder ligt (arm half gestrekt). */
function byFor(gx, cz, seam, i, p = seam.pts[i], d = seam.dirs[i]) {
  const wc = p.clone().addScaledVector(d, -RIG.Lt);
  const horiz = Math.max(0, Math.hypot(wc.x - gx, wc.z - cz) - RIG.a1);
  const reach = 1.55 * RIG.K;
  const dy = Math.sqrt(Math.max(0.04, reach * reach - horiz * horiz));
  return Math.max(RIG.byMin, Math.min(RIG.byMax, wc.y + RIG.h1 + dy));
}
const gxFor = (seam) => {
  // robot een vak verder dan de las; bij de schotten (rand van de opening) in hetzelfde vak
  let g = seam.x - seam.face * 0.9;
  if (g < OPENING.xa + 0.45 || g > BENCH.x0 - 0.45) g = seam.x - seam.face * 0.55;
  return Math.max(RIG.gxMin, Math.min(RIG.gxMax, g));
};
function axesSide(seam) {
  // zijhuid tot onder het dek: Z-as diep uitgeschoven, slede ver naar het boord
  const gx = gxFor(seam), cz = seam.side * Math.min(1.35, halfBeam(seam.x) - 1.17);
  return { gx, cz, by: Math.max(RIG.byMin, Math.min(RIG.byMax, seam.midS.y + 0.45)) };
}
/** Assen tijdens het lassen: gecoördineerd meebewegen rond de knik. */
export function weldAxes(seam, u) {
  if (seam.deck) return seam.axes;
  const B = axesSide(seam);
  // bodem: slede volgt de naad dwarsscheeps mee (brede romp)
  const ub = Math.min(u, seam.uKnik), pz = Math.abs(seam.curve.getPointAt(ub).z);
  const gx = gxFor(seam), cz = seam.side * Math.max(0.35, Math.min(Math.min(1.2, halfBeam(seam.x) - 1.32), pz - 0.8));
  const A = { gx, cz, by: byFor(gx, cz, seam, 0, seam.curve.getPointAt(ub), seamDirAt(seam, ub)) };
  const w = ease(clamp01((u - (seam.uKnik - 0.18)) / 0.36));
  return { gx: lerp(A.gx, B.gx, w), cz: lerp(A.cz, B.cz, w), by: lerp(A.by, B.by, w) };
}

/** Rustpositie: robot boven het ruim, arm naar beneden gevouwen. */
export const HOME = { gx: 1.4, cz: 0.8, by: RIG.byMax };
export function parkTarget(axes) {
  const base = new THREE.Vector3(axes.gx, axes.by, axes.cz);
  const d = new THREE.Vector3(0.35, -1, 0).normalize();
  return { tip: base.clone().add(new THREE.Vector3(0.95 * RIG.K, -1.35 * RIG.K, 0)), dir: d };
}

// ---------- Programma (volgorde van bewegingen), herhaalt zich ----------
/** Tussenstand om van elleboog-onder (ruim) naar elleboog-boven (dek) te wisselen: arm gestrekt het ruim in. */
function viaDown(gx, sgForce) {
  const vz = 0.85;
  const axes = { gx, cz: vz, by: RIG.byMax };
  const sg = sgForce || (gx > (OPENING.xa + BENCH.x0) / 2 ? -1 : 1);
  return { axes, tip: new THREE.Vector3(gx + sg * 0.55, RIG.byMax - RIG.h1 - 1.55 * RIG.K, vz), dir: new THREE.Vector3(sg * 0.25, -1, 0).normalize() };
}
export function buildProgram(seams) {
  const segs = [];
  let t = 0;
  const p0 = parkTarget(HOME);
  let state = { axes: HOME, tip: p0.tip, dir: p0.dir, elbow: 'low' };
  const push = (dur, to, type, seamIdx = -1) => {
    segs.push({ t0: t, t1: t + dur, from: state, to, type, seam: seamIdx });
    t += dur; state = to;
  };
  // elleboog wisselen via gestrekte arm in het ruim
  const switchElbow = (gx, elbow, linear = false, sg = 0) => {
    const v = viaDown(Math.min(gx, BENCH.x0 - 1.0), sg);
    push(2.4, { ...v, elbow: state.elbow, side: undefined, face: undefined }, linear ? 'move' : 'travel');
    push(2.0, { ...v, elbow }, 'travel');
  };
  // tussenpunt in de opening, boven het ruim, aan de kant van de naad
  const midFor = (s, axes) => ({ axes, tip: new THREE.Vector3(axes.gx + s.face * 0.55, 1.6, s.side * 0.75), dir: s.dirs[0], elbow: 'high', side: s.side, face: s.face });
  const leaveDeck = () => {
    if (state.elbow !== 'high') return;
    const s = state.seamRef;
    // omgekeerde route van het binnenkomen: PTP naar het tussenpunt in de opening
    const m = midFor(s, state.axes);
    m.tip.x = Math.max(OPENING.xa + 0.5, Math.min(BENCH.x0 - 0.5, state.axes.gx + s.face * 0.75)); m.tip.y = 1.6; m.tip.z = s.side * 0.78;
    // toorts recht omlaag, zodat de pols niet naar de middenlijn (andere robot) zwaait
    m.dir = new THREE.Vector3(s.face * 0, -1, 0).normalize();
    push(2.2, { ...m, seamRef: s }, 'travel');
    switchElbow(Math.max(RIG.gxMin, Math.min(RIG.gxMax, state.axes.gx)), 'low', true, s.face);
  };
  t = 1.0;
  seams.forEach((s, k) => {
    const elbow = s.deck ? 'high' : 'low';
    const a0 = weldAxes(s, 0), a1 = weldAxes(s, 1);
    const groupChange = s.deck && (state.side !== s.side || state.face !== s.face);
    if (elbow !== state.elbow || groupChange) {
      if (state.elbow === 'low' && state.side && state.tip.z * state.side > 0.6) {
        // eerst vrij van de zijhuid naar een punt midden in het eigen boord
        const vax = { ...state.axes, cz: state.side * 0.55, by: 2.4 };
        push(1.3, { axes: vax, tip: new THREE.Vector3(vax.gx, 0.8, state.side * 0.8), dir: new THREE.Vector3(0.3, -1, 0).normalize(), elbow: 'low', side: state.side, face: state.face }, 'travel');
      }
      leaveDeck();
      if (s.deck) {
        switchElbow(Math.max(RIG.gxMin, Math.min(RIG.gxMax, a0.gx)), 'high');
        push(1.6, midFor(s, a0), 'move');
      } else if (state.elbow !== 'low') switchElbow(a0.gx, 'low');
    }
    const d0 = s.dirs[0], d1 = s.dirs[s.dirs.length - 1];
    const start = s.pts[0], end = s.pts[s.pts.length - 1];
    const far = Math.abs(state.axes.gx - a0.gx) > 0.05;
    const back = s.deck ? 0.12 : 0.3;
    // boven dek: van boven aankomen, zijwaarts naar binnen terugtrekken (vrij van railligger en portaal)
    // boven dek: wachten recht boven de naad (net boven de dekspanten), langs de naad omlaag naar het startpunt
    const over = s.deck ? new THREE.Vector3(end.x, sheerY(s.x) + 0.95, end.z - s.side * 0.25) : null;
    const pre = s.deck ? over.clone() : start.clone().addScaledVector(d0, -back);
    const post = s.deck ? over.clone() : end.clone().addScaledVector(d1, -back);
    if (!s.deck && state.elbow === 'low' && (state.tip.z * s.side > 0.6 || k === 0)) {
      // van de zijkant naar de bodem: eerst omhoog-binnen langs een tussenpunt aan het eigen boord
      const vax = { gx: Math.max(1.6, a0.gx), cz: s.side * 0.55, by: 2.4 };
      push(1.3, { axes: vax, tip: new THREE.Vector3(vax.gx + s.face * 0.35, 0.8, s.side * 0.8), dir: new THREE.Vector3(s.face * 0.3, -1, 0).normalize(), elbow, side: s.side, face: s.face }, 'travel', k);
    }
    push(far ? 2.6 : 2.0, { axes: a0, tip: pre, dir: d0, elbow, side: s.side, face: s.face }, 'travel', k);
    push(s.deck ? 1.4 : 0.9, { axes: a0, tip: start.clone(), dir: d0, elbow, side: s.side, face: s.face }, 'approach', k);
    push(s.length * 2.2, { axes: a1, tip: end.clone(), dir: d1, elbow, side: s.side, face: s.face }, 'weld', k);
    push(s.deck ? 0.9 : 0.7, { axes: a1, tip: post, dir: d1, elbow, side: s.side, face: s.face, seamRef: s }, 'retract', k);
  });
  leaveDeck();
  const pe = parkTarget(HOME);
  push(4.0, { axes: HOME, tip: pe.tip, dir: pe.dir, elbow: 'low' }, 'travel');
  t += 2.0;
  return { segs, duration: t };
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

