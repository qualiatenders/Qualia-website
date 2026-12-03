import * as THREE from 'three';
import { halfBeam, sheerY, STATIONS, BULKHEADS } from './hullform.js';

// Hoogtes (romp-assenstelsel, m)
export const RIG = {
  beamZ: 2.32, beamW: 0.22, beamY0: 2.36, beamY1: 2.62,
  beamX0: -0.6, beamX1: 13.0,
  railTop: 2.665,
  truckY0: 2.70, truckY1: 2.90,
  girderY0: 2.90, girderY1: 3.16,
  gxMin: -0.35, gxMax: 12.4,
  czMax: 1.55,
  byMin: 1.75, byMax: 2.78,
  // robot
  h1: 0.30, a1: 0.15, L2: 0.95, L3: 0.95, Lt: 0.40,
};

function box(w, h, d, mat, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
function cyl(r, h, mat, seg = 20) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), mat);
  m.castShadow = true;
  return m;
}
function hexBolt(M, len) {
  const g = new THREE.Group();
  const head = cyl(0.016, 0.011, M.zinc, 6); head.rotation.x = Math.PI / 2; g.add(head);
  const wash = cyl(0.02, 0.003, M.zinc, 16); wash.rotation.x = Math.PI / 2; wash.position.z = -0.007; g.add(wash);
  const shank = cyl(0.008, len, M.zinc, 10); shank.rotation.x = Math.PI / 2; shank.position.z = -len / 2; g.add(shank);
  return g;
}
function hexNut(M) {
  const g = new THREE.Group();
  const nut = cyl(0.016, 0.014, M.zinc, 6); nut.rotation.x = Math.PI / 2; g.add(nut);
  const wash = cyl(0.02, 0.003, M.zinc, 16); wash.rotation.x = Math.PI / 2; wash.position.z = 0.0085; g.add(wash);
  return g;
}

/** Het geïntegreerde stalen bouw- en robotframe incl. rails, portaal en robot. */
export function buildRig(M, lugs) {
  const R = RIG;
  const frame = new THREE.Group(); frame.name = 'bouwframe';
  const beamLen = R.beamX1 - R.beamX0, beamCx = (R.beamX0 + R.beamX1) / 2;
  const beamCy = (R.beamY0 + R.beamY1) / 2, beamH = R.beamY1 - R.beamY0;
  const steelParts = [];
  const railParts = [];

  for (const side of [1, -1]) {
    // kokerligger (langs)
    const b = box(beamLen, beamH, R.beamW, M.steel, beamCx, beamCy, side * R.beamZ);
    frame.add(b); steelParts.push(b);
    // kopplaten
    for (const x of [R.beamX0, R.beamX1]) {
      const p = box(0.02, beamH + 0.04, R.beamW + 0.04, M.steelDark, x, beamCy, side * R.beamZ);
      frame.add(p);
    }
    // geleiderail (profielrail)
    const rail = box(beamLen - 0.1, 0.045, 0.045, M.rail, beamCx, R.beamY1 + 0.0225, side * R.beamZ);
    frame.add(rail); railParts.push(rail);
    // tandheugel op de buitenzijde
    const rackZ = side * (R.beamZ + R.beamW / 2 + 0.018);
    const rack = box(beamLen - 0.1, 0.05, 0.03, M.rail, beamCx, R.beamY1 - 0.005, rackZ);
    frame.add(rack); railParts.push(rack);
    const nT = Math.floor((beamLen - 0.12) / 0.025);
    const teeth = new THREE.InstancedMesh(new THREE.BoxGeometry(0.011, 0.012, 0.03), M.rail, nT);
    const mtx = new THREE.Matrix4();
    for (let i = 0; i < nT; i++) {
      mtx.makeTranslation(R.beamX0 + 0.06 + i * 0.025, R.beamY1 + 0.026, rackZ);
      teeth.setMatrixAt(i, mtx);
    }
    frame.add(teeth);
    // kabelrupsgoot aan stuurboord
    if (side > 0) {
      const tray = box(beamLen - 0.2, 0.012, 0.16, M.steelDark, beamCx, 2.335, 2.58);
      frame.add(tray);
      for (let x = R.beamX0 + 0.3; x < R.beamX1; x += 1.5) {
        frame.add(box(0.05, 0.1, 0.16, M.steelDark, x, 2.38, 2.53));
      }
    }
  }

  // Consoles per spantpositie, vastgebout aan de aluminium lippen
  const consoles = [];
  for (const lug of lugs) {
    const { x, side, z: lz, y: ly } = lug;
    const innerFace = R.beamZ - R.beamW / 2;
    const clampZ = Math.abs(lz) + 0.006 + 0.004 + 0.006;
    const armLen = innerFace - clampZ + 0.006;
    const g = new THREE.Group();
    // horizontale arm
    const arm = box(0.1, 0.1, Math.max(armLen, 0.02), M.steel, x, R.beamY0 + 0.05, side * (clampZ + armLen / 2));
    g.add(arm); steelParts.push(arm);
    // knieplaat
    const kneeH = R.beamY0 + 0.1 - (ly - 0.08);
    const clamp = box(0.2, kneeH, 0.012, M.steel, x, (R.beamY0 + 0.1 + ly - 0.08) / 2, side * clampZ);
    g.add(clamp); steelParts.push(clamp);
    // schoorplaat
    if (armLen > 0.25) {
      const len = Math.hypot(armLen * 0.7, kneeH * 0.6);
      const br = box(0.012, 0.08, len, M.steel, x, ly + 0.12 + kneeH * 0.15, side * (clampZ + armLen * 0.35));
      br.rotation.x = side * Math.atan2(kneeH * 0.6, armLen * 0.7);
      g.add(br);
    }
    // isolatieplaat (geel, voorkomt contact staal-aluminium)
    const ins = box(0.23, 0.2, 0.004, M.insul, x, ly, side * (Math.abs(lz) + 0.006 + 0.002));
    g.add(ins);
    // bouten (2x M16)
    const bolts = new THREE.Group();
    const nuts = new THREE.Group();
    const boltList = [];
    for (const dx of [-0.045, 0.045]) {
      const bolt = hexBolt(M, 0.06);
      bolt.position.set(x + dx, ly + 0.01, side * (clampZ + 0.006 + 0.0055));
      if (side < 0) bolt.rotation.y = Math.PI;
      bolts.add(bolt);
      const nut = hexNut(M);
      nut.position.set(x + dx, ly + 0.01, side * (Math.abs(lz) - 0.006 - 0.007));
      if (side < 0) nut.rotation.y = Math.PI;
      nuts.add(nut);
      boltList.push({ bolt, nut, z0: bolt.position.z, nz0: nut.position.z });
    }
    g.add(bolts, nuts);
    frame.add(g);
    consoles.push({ x, side, group: g, bolts: boltList, boltsGroup: bolts, nutsGroup: nuts, ly });
  }

  // Schotconsoles: zwaardere consoles op de schotposities (4 bouten), het schot werkt als dwarsverband
  const ties = [];
  for (const x of BULKHEADS) {
    for (const side of [1, -1]) {
      const hb = halfBeam(x), sy = sheerY(x);
      const plate = box(0.34, 0.02, R.beamZ - hb + 0.12, M.steel, x + 0.09, R.beamY0 - 0.01, side * (hb + (R.beamZ - hb) / 2 - 0.04));
      frame.add(plate); steelParts.push(plate); ties.push(plate);
    }
  }
  // kop-jukken (achter de spiegel en bij de boeg), op ligger-niveau
  for (const x of [R.beamX0 + 0.1, R.beamX1 - 0.1]) {
    const t = box(0.2, beamH, 2 * R.beamZ - R.beamW, M.steel, x, beamCy, 0);
    frame.add(t); steelParts.push(t);
  }
  // hijsogen frame
  const frameLift = [];
  for (const x of [2.1, 10.5]) for (const side of [1, -1]) {
    const e = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.018, 8, 16), M.steelDark);
    e.position.set(x, R.beamY1 + 0.07, side * R.beamZ); e.rotation.y = Math.PI / 2;
    frame.add(e); frameLift.push(e.position);
  }

  // ---------- Portaal (rijdt over de rails) ----------
  const gantry = new THREE.Group(); gantry.name = 'portaal';
  for (const side of [1, -1]) {
    const truck = box(0.7, R.truckY1 - R.truckY0, 0.3, M.steel, 0, (R.truckY0 + R.truckY1) / 2, side * R.beamZ);
    gantry.add(truck);
    for (const dx of [-0.22, 0.22]) {
      gantry.add(box(0.12, 0.035, 0.09, M.rail, dx, R.railTop + 0.017, side * R.beamZ));
    }
    // aandrijving: servomotor + haakse vertraging + rondsel
    const gb = box(0.16, 0.14, 0.12, M.steelDark, 0.18, R.truckY0 + 0.07, side * (R.beamZ + 0.2));
    gantry.add(gb);
    const motor = cyl(0.055, 0.24, M.robotDark); motor.position.set(0.18, R.truckY1 + 0.1, side * (R.beamZ + 0.2));
    gantry.add(motor);
    const cap = cyl(0.057, 0.03, M.accent); cap.position.set(0.18, R.truckY1 + 0.23, side * (R.beamZ + 0.2));
    gantry.add(cap);
    const pin = cyl(0.04, 0.03, M.rail, 16); pin.rotation.x = Math.PI / 2;
    pin.position.set(0.18, R.beamY1 + 0.06, side * (R.beamZ + R.beamW / 2 + 0.018));
    gantry.add(pin);
  }
  // tweeling-brugliggers
  const span = 2 * (R.beamZ + 0.15);
  for (const dx of [-0.2, 0.2]) {
    gantry.add(box(0.14, R.girderY1 - R.girderY0, span, M.steel, dx, (R.girderY0 + R.girderY1) / 2, 0));
    gantry.add(box(0.03, 0.025, span - 0.4, M.rail, dx, R.girderY1 + 0.0125, 0));
  }
  // bevestiging kabelrups
  gantry.add(box(0.08, 0.06, 0.25, M.steelDark, -0.25, 2.66, 2.5));

  // dwarsslede
  const carriage = new THREE.Group();
  carriage.add(box(0.62, 0.05, 0.42, M.steelDark, 0, R.girderY1 + 0.05, 0));
  for (const dx of [-0.2, 0.2]) for (const dz of [-0.13, 0.13]) carriage.add(box(0.08, 0.03, 0.1, M.rail, dx, R.girderY1 + 0.04, dz));
  const cm = cyl(0.045, 0.2, M.robotDark); cm.rotation.x = Math.PI / 2; cm.position.set(0.25, R.girderY1 + 0.13, 0.18); carriage.add(cm);
  // Z-as (telescopisch)
  const housing = box(0.24, 0.66, 0.24, M.robot, 0, 3.22, 0);
  carriage.add(housing);
  carriage.add(box(0.245, 0.05, 0.245, M.robotDark, 0, 3.53, 0));
  const zm = cyl(0.045, 0.18, M.robotDark); zm.position.set(0, 3.64, 0.0); carriage.add(zm);
  const stage = box(0.19, 0.66, 0.19, M.robot, 0, 0, 0);
  const stage2 = box(0.15, 0.68, 0.15, M.robot, 0, 0, 0);
  carriage.add(stage, stage2);
  gantry.add(carriage);

  // ---------- Robot (6-assig, hangend gemonteerd) ----------
  const robot = buildRobot(M);
  carriage.add(robot.base);

  // kabelrups (instanced schakels)
  const chain = buildChain(M);
  frame.add(chain.mesh);

  return {
    frame, gantry, carriage, stage, stage2, robot, consoles, chain, ties, frameLift,
    steelParts, railParts,
    setAxes(gx, cz, by) {
      gantry.position.x = gx;
      carriage.position.z = cz;
      const e = R.byMax - by;
      stage.position.y = 2.85 - e / 2 + 0.33;
      stage2.position.y = by + 0.34;
      robot.base.position.y = by;
      chain.update(gx);
    },
  };
}

function buildChain(M) {
  const pitch = 0.06, r = 0.1, yl = 2.4, z = 2.58, xf = RIG.beamX0 + 0.1;
  const runLen = 13.0;
  const n = Math.floor((runLen + Math.PI * r) / pitch);
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.055, 0.05, 0.12), M.cable, n);
  mesh.castShadow = true;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
  const e = new THREE.Euler();
  return {
    mesh,
    update(gx) {
      const xm = gx - 0.25;
      const xb = (runLen + xf + xm) / 2; // bocht
      const lower = xb - xf;
      for (let i = 0; i < n; i++) {
        const sArc = i * pitch;
        let ang = 0;
        if (sArc < lower) { p.set(xf + sArc, yl, z); ang = 0; }
        else if (sArc < lower + Math.PI * r) {
          const a = (sArc - lower) / r; // 0..pi
          p.set(xb + Math.sin(a) * r, yl + r - Math.cos(a) * r, z); ang = a;
        } else {
          const u = sArc - lower - Math.PI * r;
          p.set(xb - u, yl + 2 * r, z); ang = Math.PI;
          if (xb - u < xm) { p.set(xm, yl + 2 * r, z); }
        }
        e.set(0, 0, ang); q.setFromEuler(e);
        m.compose(p, q, s);
        mesh.setMatrixAt(i, m);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

function buildRobot(M) {
  const R = RIG;
  const base = new THREE.Group(); base.name = 'robot';
  const flange = cyl(0.17, 0.04, M.robotDark); flange.position.y = -0.02; base.add(flange);
  const j1 = new THREE.Group(); base.add(j1);
  const turret = cyl(0.15, 0.2, M.robot, 28); turret.position.y = -0.12; j1.add(turret);
  const sh = box(0.3, 0.16, 0.3, M.robot, R.a1 * 0.5, -0.27, 0); j1.add(sh);
  const shMotor = cyl(0.07, 0.12, M.robotDark); shMotor.rotation.x = Math.PI / 2; shMotor.position.set(R.a1, -R.h1, -0.21); j1.add(shMotor);

  const j2 = new THREE.Group(); j2.position.set(R.a1, -R.h1, 0); j1.add(j2);
  const hub2 = cyl(0.13, 0.26, M.robot, 28); hub2.rotation.x = Math.PI / 2; j2.add(hub2);
  const ua = new THREE.Mesh(new THREE.BoxGeometry(R.L2, 0.17, 0.15), M.robot);
  ua.position.x = R.L2 / 2; ua.castShadow = true; j2.add(ua);
  const uaSide = box(R.L2 * 0.7, 0.1, 0.02, M.robotDark, R.L2 * 0.5, 0, 0.085); j2.add(uaSide);

  const j3 = new THREE.Group(); j3.position.set(R.L2, 0, 0); j2.add(j3);
  const hub3 = cyl(0.1, 0.22, M.robot, 24); hub3.rotation.x = Math.PI / 2; j3.add(hub3);
  const fa0 = box(0.34, 0.15, 0.15, M.robot, 0.08, 0, 0); j3.add(fa0);
  const rear = box(0.16, 0.13, 0.13, M.robotDark, -0.14, 0, 0); j3.add(rear);
  // draadaanvoer op onderarm
  const feeder = box(0.22, 0.12, 0.14, M.robotDark, 0.02, 0.13, 0); j3.add(feeder);
  const spool = cyl(0.05, 0.06, M.accent); spool.rotation.x = Math.PI / 2; spool.position.set(0.02, 0.13, 0.1); j3.add(spool);

  const j4 = new THREE.Group(); j4.position.set(0.25, 0, 0); j3.add(j4);
  const fa = cyl(0.065, R.L3 - 0.33, M.robot, 24); fa.rotation.z = Math.PI / 2; fa.position.x = (R.L3 - 0.33) / 2; j4.add(fa);
  const ring = cyl(0.072, 0.03, M.robotDark, 24); ring.rotation.z = Math.PI / 2; ring.position.x = 0.01; j4.add(ring);
  // laskabel (slangpakket) langs de onderarm
  const hose = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.2, 0.15, 0), new THREE.Vector3(0.1, 0.12, 0.02), new THREE.Vector3(0.45, 0.1, 0.03), new THREE.Vector3(R.L3 - 0.3, 0.06, 0.02),
    ]), 20, 0.022, 8, false), M.cable);
  j4.add(hose);

  const j5 = new THREE.Group(); j5.position.set(R.L3 - 0.25, 0, 0); j4.add(j5);
  const wrist = cyl(0.06, 0.13, M.robot, 20); wrist.rotation.x = Math.PI / 2; j5.add(wrist);
  const j6 = new THREE.Group(); j5.add(j6);
  const fl6 = cyl(0.045, 0.04, M.robotDark, 20); fl6.rotation.z = Math.PI / 2; fl6.position.x = 0.07; j6.add(fl6);
  // lastoorts
  const torch = cyl(0.028, 0.2, M.robotDark, 16); torch.rotation.z = Math.PI / 2; torch.position.x = 0.19; j6.add(torch);
  const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.02, 0.1, 16), M.copper);
  nozzle.rotation.z = -Math.PI / 2; nozzle.position.x = 0.34; nozzle.castShadow = true; j6.add(nozzle);
  const tip = new THREE.Object3D(); tip.position.x = R.Lt; j6.add(tip);

  const robot = {
    base, j1, j2, j3, j4, j5, j6, tip,
    q: [0, 0, 0, 0, 0, 0],
    setJoints(q) {
      this.q = q;
      j1.rotation.y = q[0]; j2.rotation.z = q[1]; j3.rotation.z = q[2];
      j4.rotation.x = q[3]; j5.rotation.z = q[4]; j6.rotation.x = q[5];
    },
  };
  return robot;
}

/**
 * Analytische inverse kinematica (5 DOF: positie + toortsrichting).
 * Geeft alle geldige oplossingen (voor/achter, elleboog boven/onder, pols).
 */
export function ikCandidates(baseW, tipW, dir) {
  const R = RIG;
  const wc = tipW.clone().addScaledVector(dir, -R.Lt);
  const rel = wc.clone().sub(baseW);
  const dist = Math.hypot(rel.x, rel.z);
  const q1a = Math.atan2(-rel.z, rel.x);
  const out = [];
  let worst = -Infinity;
  for (const back of [0, 1]) {
    const q1 = back ? q1a + Math.PI : q1a;
    const r = back ? -dist - R.a1 : dist - R.a1;
    const dy = rel.y + R.h1;
    let D = (r * r + dy * dy - R.L2 * R.L2 - R.L3 * R.L3) / (2 * R.L2 * R.L3);
    if (!back) worst = D;
    const ok = D <= 1 && D >= -1;
    D = Math.max(-1, Math.min(1, D));
    const phi = Math.atan2(dy, r);
    for (const sgn of [1, -1]) {
      const q3 = sgn * Math.acos(D);
      const q2 = phi - Math.atan2(R.L3 * Math.sin(q3), R.L2 + R.L3 * Math.cos(q3));
      const Rf = new THREE.Matrix4().makeRotationY(q1).multiply(new THREE.Matrix4().makeRotationZ(q2 + q3));
      const d = dir.clone().applyMatrix4(Rf.clone().transpose());
      const q5 = Math.acos(Math.max(-1, Math.min(1, d.x)));
      const q4 = Math.atan2(d.z, d.y);
      const ey = R.L2 * Math.sin(q2);
      out.push({ q: [q1, q2, q3, q4, q5, 0], ok, back, ey });
      out.push({ q: [q1, q2, q3, q4 + (q4 > 0 ? -Math.PI : Math.PI), -q5, 0], ok, back, ey });
    }
  }
  return { cands: out, reach: worst };
}

const W = [1, 1.2, 1, 0.35, 0.35];
function wrapNear(a, ref) {
  while (a - ref > Math.PI) a -= 2 * Math.PI;
  while (a - ref < -Math.PI) a += 2 * Math.PI;
  return a;
}
/** Kies de oplossing die het dichtst bij de vorige stand ligt (continuïteit). */
export function solveIKContinuous(baseW, tipW, dir, prev) {
  const { cands, reach } = ikCandidates(baseW, tipW, dir);
  // voorwaartse configuratie, elleboog omhoog; pols kiest op continuïteit
  const front = cands.filter((c) => !c.back);
  const pool = front.filter((c) => c.q[2] <= 1e-9);
  let best = null, bestCost = Infinity;
  for (const c of pool) {
    const q = c.q.slice();
    let cost = 0;
    if (prev) {
      for (let i = 0; i < 5; i++) {
        q[i] = wrapNear(q[i], prev[i]);
        cost += W[i] * Math.abs(q[i] - prev[i]);
      }
      cost += 0.6 * Math.max(0, Math.abs(q[3]) - 2.6);
    } else cost = Math.abs(q[3]);
    if (cost < bestCost) { bestCost = cost; best = q; }
  }
  best[5] = -best[3] * 0.6;
  return { q: best, reach };
}
