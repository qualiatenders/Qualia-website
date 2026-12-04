import * as THREE from 'three';
import { halfBeam, sheerY, STATIONS, OPENING, openingHalf, openingOutline } from './hullform.js';

// Hoogtes (romp-assenstelsel, m). Het frame staat op het dek, rond de ruimopening.
const STAGE_L = 1.05;
export const RIG = {
  beamZ: 1.82, beamW: 0.2, beamY0: 2.08, beamY1: 2.28,
  beamX0: 0.75, beamX1: 11.1,
  railTop: 2.325,
  truckY0: 2.36, truckY1: 3.25, truckHX: 0.16,
  // portaal hoog genoeg dat de schouder van de robot boven de railligger komt; slanke poten
  girderY0: 3.25, girderY1: 3.49,
  housY0: 3.43, housY1: 4.03,
  gxMin: 1.1, gxMax: 10.75,
  czMax: 1.45,
  czMin: 0.26, // twee dwarswagens op het portaal: elke wagen blijft aan zijn eigen boord
  byMin: 0.95, byMax: 3.15,
  // robot: las-cobot (bereik ca. 1,4 m), geschaald model
  K: 0.72,
  h1: 0.30 * 0.72, a1: 0.15 * 0.72, L2: 0.95 * 0.72, L3: 0.95 * 0.72, Lt: 0.40 * 0.72,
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

/** Het geïntegreerde RVS bouw- en robotframe met twee robots (bakboord + stuurboord), op het dek rond de ruimopening gebout. */
export function buildRig(M) {
  const R = RIG;
  const frame = new THREE.Group(); frame.name = 'bouwframe';
  const steelParts = [], railParts = [];
  const beamLen = R.beamX1 - R.beamX0, beamCx = (R.beamX0 + R.beamX1) / 2;
  const beamCy = (R.beamY0 + R.beamY1) / 2, beamH = R.beamY1 - R.beamY0;
  const boltGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.012, 6);
  const bolts = [];
  const addBolt = (x, y, z) => bolts.push([x, y, z]);

  // Twee rechte railliggers op het dek
  for (const side of [1, -1]) {
    const z = side * R.beamZ;
    const b = box(beamLen, beamH, R.beamW, M.rvs, beamCx, beamCy, z);
    frame.add(b); steelParts.push(b);
    const rail = box(beamLen - 0.1, 0.045, 0.045, M.rail, beamCx, R.beamY1 + 0.0225, z + side * 0.03);
    frame.add(rail); railParts.push(rail);
    const rackZ = z - side * 0.06;
    const rack = box(beamLen - 0.1, 0.04, 0.025, M.rail, beamCx, R.beamY1 + 0.02, rackZ);
    frame.add(rack); railParts.push(rack);
    const nT = Math.floor((beamLen - 0.12) / 0.025);
    const teeth = new THREE.InstancedMesh(new THREE.BoxGeometry(0.011, 0.012, 0.025), M.rail, nT);
    const mtx = new THREE.Matrix4();
    for (let i = 0; i < nT; i++) { mtx.makeTranslation(R.beamX0 + 0.06 + i * 0.025, R.beamY1 + 0.046, rackZ); teeth.setMatrixAt(i, mtx); }
    frame.add(teeth);
    // voetplaten met stelplaten naar het (zeeg-volgende) dek, gebout
    for (let x = R.beamX0 + 0.15; x <= R.beamX1 - 0.1; x += 0.6) {
      const dy = sheerY(x) + 0.004;
      const ped = box(0.12, R.beamY0 - dy, 0.12, M.rvsDark, x, (R.beamY0 + dy) / 2, z);
      frame.add(ped);
      const fp = box(0.26, 0.016, 0.26, M.rvs, x, dy + 0.008, z);
      frame.add(fp);
      for (const dx of [-0.09, 0.09]) for (const dz of [-0.09, 0.09]) addBolt(x + dx, dy + 0.022, z + dz);
    }
  }
  // Dwarsliggers voor en achter de opening (op het dek)
  for (const x of [R.beamX0 + 0.1, R.beamX1 - 0.1].filter((x) => openingHalf(x) === 0)) {
    const t = box(0.2, beamH, 2 * R.beamZ - R.beamW, M.rvs, x, beamCy, 0);
    frame.add(t); steelParts.push(t);
    for (const zz of [-0.6, 0, 0.6]) {
      if (openingHalf(x) > Math.abs(zz)) continue; // boven de open romp: geen voeten
      const dy = sheerY(x) + 0.004;
      frame.add(box(0.1, R.beamY0 - dy, 0.1, M.rvsDark, x, (R.beamY0 + dy) / 2, zz));
      frame.add(box(0.22, 0.016, 0.22, M.rvs, x, dy + 0.008, zz));
      for (const dx of [-0.07, 0.07]) for (const dz of [-0.07, 0.07]) addBolt(x + dx, dy + 0.022, zz + dz);
    }
  }
  // Malring: volgt de omtrek van de dekopening (rode lijn) en houdt de opening op maat
  const ol = openingOutline(30);
  const ringOff = 0.07;
  const ringPts = ol.map(([x, z], i) => {
    const [xp, zp] = ol[(i - 1 + ol.length) % ol.length], [xn, zn] = ol[(i + 1) % ol.length];
    let tx = xn - xp, tz = zn - zp; const l = Math.hypot(tx, tz); tx /= l; tz /= l;
    // buitenwaartse normaal (opening is tegen de klok in vanaf boven -> rechts = buiten)
    return [x + tz * ringOff, z - tx * ringOff];
  });
  for (let i = 0; i < ringPts.length; i++) {
    const [x0, z0] = ringPts[i], [x1, z1] = ringPts[(i + 1) % ringPts.length];
    const len = Math.hypot(x1 - x0, z1 - z0);
    if (len < 1e-4) continue;
    const xm = (x0 + x1) / 2, zm = (z0 + z1) / 2;
    const seg = box(len + 0.01, 0.1, 0.09, M.rvs, xm, sheerY(xm) + 0.054, zm);
    seg.rotation.y = -Math.atan2(z1 - z0, x1 - x0);
    frame.add(seg); steelParts.push(seg);
  }
  // klemmen + bouten op de malring per ca. 0,3 m, en verbindingsplaten naar de railliggers per spant
  for (let x = OPENING.xa + 0.3; x < OPENING.xf - 0.1; x += 0.3) {
    for (const side of [1, -1]) {
      const zr = side * (openingHalf(x) + ringOff);
      addBolt(x, sheerY(x) + 0.11, zr);
    }
  }
  for (const x of STATIONS) {
    if (x <= OPENING.xa || x >= OPENING.xf) continue;
    for (const side of [1, -1]) {
      const zr = openingHalf(x) + ringOff;
      const span = R.beamZ - zr;
      if (span < 0.05) continue;
      const dy = sheerY(x) + 0.004;
      const pl = box(0.012, R.beamY0 - dy - 0.1, span, M.rvs, x, (R.beamY0 + dy + 0.1) / 2, side * (zr + span / 2));
      frame.add(pl); steelParts.push(pl);
    }
  }
  const boltMesh = new THREE.InstancedMesh(boltGeo, M.zinc, bolts.length);
  const mm = new THREE.Matrix4();
  bolts.forEach(([x, y, z], i) => { mm.makeTranslation(x, y, z); boltMesh.setMatrixAt(i, mm); });
  frame.add(boltMesh);

  // ---------- Portaal (rijdt over de rails) ----------
  const gantry = new THREE.Group(); gantry.name = 'portaal';
  for (const side of [1, -1]) {
    // wagen op de rail + slanke poot naar de portaalliggers
    gantry.add(box(2 * R.truckHX, 0.16, 0.24, M.rvs, 0, R.truckY0 + 0.08, side * R.beamZ));
    gantry.add(box(0.16, R.truckY1 - R.truckY0 - 0.16, 0.16, M.rvs, 0, (R.truckY0 + 0.16 + R.truckY1) / 2, side * R.beamZ));
    for (const dx of [-(R.truckHX - 0.05), R.truckHX - 0.05]) gantry.add(box(0.08, 0.035, 0.09, M.rail, dx, R.railTop + 0.017, side * (R.beamZ + 0.03)));
    // aandrijving: servomotor + vertraging aan de buitenkant van de wagen
    const gb = box(0.15, 0.12, 0.1, M.rvsDark, 0.0, R.truckY0 + 0.1, side * (R.beamZ + 0.17));
    gantry.add(gb);
    const motor = cyl(0.05, 0.2, M.robotDark); motor.position.set(0.0, R.truckY0 + 0.26, side * (R.beamZ + 0.17));
    gantry.add(motor);
    const cap = cyl(0.052, 0.03, M.accent); cap.position.set(0.0, R.truckY0 + 0.37, side * (R.beamZ + 0.17)); gantry.add(cap);
  }
  const span = 2 * (R.beamZ + 0.1);
  for (const dx of [-0.2, 0.2]) {
    gantry.add(box(0.14, R.girderY1 - R.girderY0, span, M.rvs, dx, (R.girderY0 + R.girderY1) / 2, 0));
    gantry.add(box(0.03, 0.025, span - 0.4, M.rail, dx, R.girderY1 + 0.0125, 0));
  }
  for (const sd of [1, -1]) gantry.add(box(0.08, 0.1, 0.06, M.rvsDark, -0.25, 2.28, sd * (R.beamZ + 0.125)));

  // Twee dwarswagens op hetzelfde portaal: A werkt aan bakboord (+z), B is het spiegelbeeld aan stuurboord (-z).
  const makeCarriage = () => {
    const carriage = new THREE.Group();
    carriage.add(box(0.62, 0.05, 0.42, M.rvsDark, 0, R.girderY1 + 0.05, 0));
    for (const dx of [-0.2, 0.2]) for (const dz of [-0.13, 0.13]) carriage.add(box(0.08, 0.03, 0.1, M.rail, dx, R.girderY1 + 0.04, dz));
    const cm = cyl(0.045, 0.2, M.robotDark); cm.rotation.x = Math.PI / 2; cm.position.set(0.25, R.girderY1 + 0.13, 0.18); carriage.add(cm);
    const housH = R.housY1 - R.housY0;
    carriage.add(box(0.24, housH, 0.24, M.robot, 0, (R.housY0 + R.housY1) / 2, 0));
    carriage.add(box(0.245, 0.05, 0.245, M.robotDark, 0, R.housY1 - 0.02, 0));
    const zm = cyl(0.045, 0.18, M.robotDark); zm.position.set(0, R.housY1 + 0.09, 0); carriage.add(zm);
    // telescopische Y-as: drie in elkaar schuivende delen
    const stages = [0.13, 0.16, 0.19].map((w, i) => box(w, STAGE_L, w, i === 1 ? M.rvsDark : M.rvs, 0, 0, 0));
    stages.forEach((st) => carriage.add(st));
    const stage = stages[2], stage2 = stages[0];
    const robot = buildRobot(M);
    carriage.add(robot.base);
    return { carriage, stage, stage2, stages, robot };
  };
  const A = makeCarriage(), B = makeCarriage();
  gantry.add(A.carriage);
  const mirror = new THREE.Group(); mirror.scale.z = -1; mirror.name = 'stuurboord';
  mirror.add(B.carriage);
  gantry.add(mirror);
  const carriage = A.carriage, stage = A.stage, stage2 = A.stage2, robot = A.robot, robotB = B.robot;
  // Lasstroombron per robot op het einde van de portaalliggers (boven de poot), slangpakket via korte kabelrups
  const wA = buildWelder(M), wB = buildWelder(M);
  gantry.add(wA); mirror.add(wB);
  const zcA = buildGirderChain(M), zcB = buildGirderChain(M);
  gantry.add(zcA.mesh); mirror.add(zcB.mesh);

  const chain = buildChain(M);
  frame.add(chain.mesh);
  const chainB = buildChain(M);
  const chainMirror = new THREE.Group(); chainMirror.scale.z = -1; chainMirror.add(chainB.mesh); frame.add(chainMirror);
  frame.add(gantry);

  const hoseA = makeHose(M), hoseB = makeHose(M);
  frame.add(hoseA.mesh, hoseB.mesh);
  const hoseLocal = (C, rb) => {
    const pts = [];
    const c = (x, y, z) => pts.push(C.carriage.localToWorld(new THREE.Vector3(x, y, z)));
    const r = (o, x, y, z) => pts.push(o.localToWorld(new THREE.Vector3(x, y, z)));
    const by = C.robot.base.position.y;
    c(0.37, R.girderY1 + 0.085, 0.32);           // meenemer kabelrups
    c(0.3, R.girderY1 - 0.06, 0.26);
    c(0.17, R.housY0 - 0.12, 0.15);              // langs de Z-as
    c(0.16, Math.max(by + 0.3, R.housY0 - 0.5), 0.15);
    c(0.16, by + 0.06, 0.15);                    // klem boven de robotvoet
    r(rb.j1, 0.0, -0.1, 0.2);                    // langs de draaivoet
    r(rb.j2, -0.05, 0.12, 0.2);                  // over de schouder
    r(rb.j3, -0.15, 0.2, 0.05);                  // achter de elleboog naar de draadaanvoer
    r(rb.j4, -0.2, 0.15, 0);                     // begin slangpakket op de onderarm
    return pts.map((p) => frame.worldToLocal(p));
  };
  return {
    updateHoses() {
      frame.updateMatrixWorld(true);
      hoseA.update(hoseLocal(A, A.robot)); hoseB.update(hoseLocal(B, B.robot));
    },
    frame, gantry, carriage, stage, stage2, robot, robotB, chain, steelParts, railParts,
    setAxes(gx, cz, by) {
      gantry.position.x = gx;
      const T = R.housY1 - 0.03, step = Math.max(0, T - STAGE_L - by) / 2;
      for (const C of [A, B]) {
        C.carriage.position.z = cz;
        C.stages.forEach((st, i) => { st.position.y = by + i * step + STAGE_L / 2; });
        C.robot.base.position.y = by;
      }
      chain.update(gx); chainB.update(gx);
      zcA.update(cz); zcB.update(cz);
    },
  };
}

/** Slangpakket (stroom, gas, draad) als buis die elk frame de punten volgt. */
function makeHose(M) {
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), M.cable);
  mesh.castShadow = true; mesh.frustumCulled = false;
  return {
    mesh,
    update(pts) {
      mesh.geometry.dispose();
      mesh.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'centripetal'), 64, 0.017, 8, false);
    },
  };
}

/** Lasstroombron + draadhaspel, staand op de portaalliggers boven de poot (+z-zijde). */
export const WELDER = { z0: 1.7, z1: 2.04, hx: 0.31, h: 0.46 };
function buildWelder(M) {
  const R = RIG, W = WELDER, g = new THREE.Group();
  const zc = (W.z0 + W.z1) / 2, wz = W.z1 - W.z0, y0 = R.girderY1 + 0.03;
  // console op de liggers
  g.add(box(2 * W.hx + 0.06, 0.03, wz + 0.04, M.rvs, 0, R.girderY1 + 0.015, zc));
  // stroombron
  const body = box(2 * W.hx, W.h, wz, M.robotDark, 0, y0 + W.h / 2, zc); g.add(body);
  g.add(box(2 * W.hx + 0.01, 0.03, wz + 0.01, M.accent, 0, y0 + W.h - 0.06, zc)); // accentband
  // bedieningspaneel aan de binnenzijde (naar de robot toe) met display en knoppen
  const panel = box(0.3, 0.2, 0.01, M.robot, 0.08, y0 + W.h * 0.55, W.z0 - 0.005);
  panel.rotation.y = 0; g.add(panel);
  const disp = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 0.006), new THREE.MeshStandardMaterial({ color: 0x0b2a33, emissive: 0x1e9bd7, emissiveIntensity: 0.9, roughness: 0.3 }));
  disp.position.set(0.03, y0 + W.h * 0.6, W.z0 - 0.012); g.add(disp);
  for (const dx of [0.14, 0.19]) { const k = cyl(0.016, 0.02, M.rvs, 12); k.rotation.x = Math.PI / 2; k.position.set(dx, y0 + W.h * 0.6, W.z0 - 0.015); g.add(k); }
  // ventilatierooster aan de buitenzijde
  for (let i = 0; i < 6; i++) g.add(box(0.36, 0.012, 0.006, M.cable, 0, y0 + 0.08 + i * 0.045, W.z1 + 0.003));
  // handgrepen
  for (const dx of [-W.hx + 0.06, W.hx - 0.06]) g.add(box(0.025, 0.025, wz * 0.7, M.rvs, dx, y0 + W.h + 0.03, zc));
  // draadhaspel: open spoel (Ø 300 mm) met twee flenzen en zichtbare draadwikkeling, in een beugel bovenop
  {
    const cx = -0.06, cy = y0 + W.h + 0.2, rF = 0.15, wS = 0.1;
    const holder = new THREE.Group(); holder.position.set(cx, cy, zc); g.add(holder);
    const flangeMat = new THREE.MeshStandardMaterial({ color: 0x2b2e33, metalness: 0.3, roughness: 0.5 });
    const wireMat = new THREE.MeshStandardMaterial({ color: 0xd9dde2, metalness: 1.0, roughness: 0.22 });
    for (const dz of [-wS / 2, wS / 2]) {
      // draadmand-flens: buitenring + 4 spaken, zodat de draad zichtbaar is
      const rim = new THREE.Mesh(new THREE.TorusGeometry(rF - 0.006, 0.006, 6, 40), flangeMat);
      rim.position.z = dz; holder.add(rim);
      for (let k = 0; k < 4; k++) {
        const sp = new THREE.Mesh(new THREE.BoxGeometry(rF * 2 - 0.02, 0.012, 0.006), flangeMat);
        sp.rotation.z = k * Math.PI / 4; sp.position.z = dz; if (k % 2) continue; holder.add(sp);
      }
      const hubD = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.008, 20), flangeMat);
      hubD.rotation.x = Math.PI / 2; hubD.position.z = dz; holder.add(hubD);
    }
    // gewikkelde draad: cilinder + groeven
    const coil = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, wS - 0.006, 40, 1, false), wireMat);
    coil.rotation.x = Math.PI / 2; holder.add(coil);
    for (let k = 0; k < 9; k++) {
      const gr = new THREE.Mesh(new THREE.TorusGeometry(0.1155, 0.0016, 4, 40), M.rvsDark);
      gr.position.z = -wS / 2 + 0.008 + k * (wS - 0.016) / 8; holder.add(gr);
    }
    const ax = cyl(0.022, wS + 0.08, M.accent, 16); ax.rotation.x = Math.PI / 2; holder.add(ax);
    // beugel
    for (const dz of [-(wS / 2 + 0.035), wS / 2 + 0.035]) {
      g.add(box(0.035, 0.2, 0.012, M.rvs, cx, y0 + W.h + 0.1, zc + dz));
    }
    g.add(box(0.26, 0.015, wS + 0.1, M.rvs, cx, y0 + W.h + 0.008, zc));
    // draad loopt van de spoel naar de aanvoerrol
    const feed = box(0.07, 0.05, 0.05, M.robotDark, 0.17, y0 + W.h + 0.03, zc); g.add(feed);
    const wire = new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(
      new THREE.Vector3(cx + 0.06, cy - 0.1, zc), new THREE.Vector3(0.14, y0 + W.h + 0.05, zc)), 4, 0.003, 5, false), wireMat);
    g.add(wire);
    g.userData.spool = holder;
  }
  // aansluiting slangpakket (euro-connector) naar de kabelrups
  const euro = cyl(0.03, 0.06, M.rvs, 14); euro.rotation.x = Math.PI / 2; euro.position.set(0.36, R.girderY1 + 0.06, W.z0 - 0.02); g.add(euro);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

/** Korte kabelrups langs de voorzijde van de liggers: van de stroombron naar de dwarswagen. */
function buildGirderChain(M) {
  const R = RIG, pitch = 0.04, r = 0.05, x = 0.37, yl = R.girderY1 - 0.02, zf = WELDER.z0 - 0.03;
  const runLen = 1.5, n = Math.floor((runLen + Math.PI * r) / pitch);
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.05, 0.035, 0.036), M.cable, n);
  mesh.castShadow = true;
  const tray = box(0.07, 0.01, runLen + 0.05, M.rvs, x, yl - 0.025, zf - runLen / 2); // goot
  const g = new THREE.Group(); g.add(mesh); g.add(tray);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3(), e = new THREE.Euler();
  return {
    mesh: g,
    update(cz) {
      const sm = Math.max(0, zf - (cz + 0.32)); // meenemer aan de dwarswagen
      const sb = (runLen + sm) / 2;
      for (let i = 0; i < n; i++) {
        const sArc = i * pitch;
        let ang = 0;
        if (sArc < sb) p.set(x, yl, zf - sArc);
        else if (sArc < sb + Math.PI * r) { const a = (sArc - sb) / r; p.set(x, yl + r - Math.cos(a) * r, zf - sb - Math.sin(a) * r); ang = a; }
        else { const u = sArc - sb - Math.PI * r; p.set(x, yl + 2 * r, Math.min(zf - sm, zf - sb + u)); ang = Math.PI; }
        e.set(-ang, 0, 0); q.setFromEuler(e); m.compose(p, q, sc); mesh.setMatrixAt(i, m);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

function buildChain(M) {
  const pitch = 0.05, r = 0.07, yl = 2.12, z = -(RIG.beamZ + 0.125), xf = RIG.beamX0 + 0.05;
  const runLen = 7.4;
  const n = Math.floor((runLen + Math.PI * r) / pitch);
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.045, 0.04, 0.05), M.cable, n);
  mesh.castShadow = true;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
  const e = new THREE.Euler();
  return {
    mesh,
    update(gx) {
      const xm = gx - 0.25;
      // bocht-positie: vaste kop achteraan, beweegbare kop aan het portaal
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
  // gebouwd op de basismaat en daarna als geheel geschaald (RIG.K)
  const R = { h1: 0.30, a1: 0.15, L2: 0.95, L3: 0.95, Lt: 0.40 };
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

  base.scale.setScalar(RIG.K);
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
export function solveIKContinuous(baseW, tipW, dir, prev, elbow = 'low') {
  const { cands, reach } = ikCandidates(baseW, tipW, dir);
  // voorwaartse configuratie; 'low' = elleboog in het ruim (q3 >= 0), 'high' = elleboog boven het dek
  const front = cands.filter((c) => !c.back);
  const pool = front.filter((c) => (elbow === 'high' ? c.q[2] <= 1e-9 : c.q[2] >= -1e-9));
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

/** Na begrenzen van as 4: as 5 opnieuw bepalen zodat de toorts zo goed mogelijk de gewenste richting houdt. */
export function refitWrist(q, dir) {
  const Rf = new THREE.Matrix4().makeRotationY(q[0]).multiply(new THREE.Matrix4().makeRotationZ(q[1] + q[2]));
  const d = dir.clone().applyMatrix4(Rf.transpose());
  const yy = d.y * Math.cos(q[3]) + d.z * Math.sin(q[3]);
  q[4] = Math.atan2(yy, d.x);
  q[5] = -q[3] * 0.6;
  return q;
}
