import * as THREE from 'three';
import {
  L, section, hullPoint, inwardNormal, halfBeam, sheerY, keelY, chineHalf,
  STATIONS, BULKHEADS, isBulkhead, PLATE_T, floorTop,
} from './hullform.js';

/** Huidvlak (bodem of zijde, één boordzijde) als raster. */
function shellSurface(part, side, nx = 160, ns = 10) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= nx; i++) {
    const x = (i / nx) * L;
    for (let j = 0; j <= ns; j++) {
      const p = hullPoint(x, part, j / ns, side);
      pos.push(...p);
      uv.push(x / 2.5, (part === 'side' ? 1 : 0) + j / ns);
    }
  }
  for (let i = 0; i < nx; i++) for (let j = 0; j < ns; j++) {
    const a = i * (ns + 1) + j, b = a + ns + 1;
    if (side > 0) idx.push(a, b, a + 1, b, b + 1, a + 1);
    else idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Strip uit een reeks basispunten + offsetvectoren. */
export function ribbon(points, offsets) {
  const pos = [], idx = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i], o = offsets[i];
    pos.push(p[0], p[1], p[2], p[0] + o[0], p[1] + o[1], p[2] + o[2]);
  }
  for (let i = 0; i < points.length - 1; i++) {
    const a = i * 2;
    idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Shape in het dwarsvlak (z, y) -> mesh dat op langspositie x0 staat, dikte t. */
function sectionMesh(shape, x0, t, mat) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false, curveSegments: 18 });
  const m = new THREE.Mesh(g, mat);
  m.rotation.y = -Math.PI / 2; // shape-x -> wereld z, extrusie -> wereld -x
  m.position.x = x0 + t / 2;
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function lineAt(a, b, y) {
  const t = (y - a[1]) / (b[1] - a[1]);
  return [a[0] + (b[0] - a[0]) * t, y];
}

/** Spant met wrang: buitencontour = huid, binnen: webhoogte op zij, vlakke wrangbovenkant. */
function frameShape(x) {
  const { K, C, S } = section(x);
  const d = 0.11;
  const n = inwardNormal(x, 'side');
  const Ci = [C[0] + n[0] * d, C[1] + n[1] * d];
  const Si = [S[0] + n[0] * d, S[1] + n[1] * d];
  const top = lineAt(Ci, Si, S[1]);
  const yf = floorTop(x);
  const fl = lineAt(Ci, Si, yf);
  const sh = new THREE.Shape();
  sh.moveTo(-S[0], S[1]);
  sh.lineTo(-C[0], C[1]);
  sh.lineTo(K[0], K[1]);
  sh.lineTo(C[0], C[1]);
  sh.lineTo(S[0], S[1]);
  sh.lineTo(top[0], S[1]);
  sh.lineTo(fl[0], yf);
  sh.lineTo(-fl[0], yf);
  sh.lineTo(-top[0], S[1]);
  sh.closePath();
  // lichtgaten in de wrang
  for (const sgn of [-1, 1]) {
    const zc = sgn * C[0] * 0.55;
    const yb = K[1] + (C[1] - K[1]) * (Math.abs(zc) / C[0]);
    const r = Math.min(0.11, (yf - yb) * 0.32);
    if (r > 0.04) {
      const h = new THREE.Path();
      h.absarc(zc, yb + (yf - yb) * 0.5, r, 0, Math.PI * 2, true);
      sh.holes.push(h);
    }
  }
  // doorvoer kielbalk / bilge
  const hc = new THREE.Path();
  hc.absarc(0, K[1] + 0.05, 0.035, 0, Math.PI, false);
  hc.closePath();
  return sh;
}

function bulkheadShape(x) {
  const { K, C, S } = section(x);
  const sh = new THREE.Shape();
  sh.moveTo(-S[0], S[1]);
  sh.lineTo(-C[0], C[1]);
  sh.lineTo(K[0], K[1]);
  sh.lineTo(C[0], C[1]);
  sh.lineTo(S[0], S[1]);
  sh.closePath();
  return sh;
}

export function buildHull(M) {
  const g = new THREE.Group();
  g.name = 'casco';

  // Huid
  for (const side of [1, -1]) {
    for (const part of ['bottom', 'side']) {
      const mesh = new THREE.Mesh(shellSurface(part, side), M.alu);
      mesh.castShadow = mesh.receiveShadow = true;
      g.add(mesh);
    }
  }
  // Spiegel
  {
    const sh = bulkheadShape(0);
    const m = sectionMesh(sh, -0.005, 0.01, M.alu);
    g.add(m);
  }
  // Gangboordrand: horizontale strip + verdikking
  for (const side of [1, -1]) {
    const pts = [], off = [];
    for (let i = 0; i <= 140; i++) {
      const x = (i / 140) * (L - 0.05);
      pts.push([x, sheerY(x), side * halfBeam(x)]);
      off.push([0, 0, -side * Math.min(0.07, halfBeam(x))]);
    }
    const m = new THREE.Mesh(ribbon(pts, off), M.aluFrame);
    m.castShadow = true;
    g.add(m);
  }

  // Spanten en schotten
  const framesGroup = new THREE.Group();
  for (const x of STATIONS) {
    if (x > 13.25) continue;
    if (isBulkhead(x)) {
      const m = sectionMesh(bulkheadShape(x), x, PLATE_T, M.aluInner);
      framesGroup.add(m);
      // verstijvers op het schot (achterzijde)
      const { K, S } = section(x);
      for (const z of [-1.2, -0.6, 0.6, 1.2]) {
        if (Math.abs(z) > S[0] - 0.4) continue;
        const yb = K[1] + Math.abs(z) * Math.tan(0.3) + 0.15;
        const h = S[1] - yb - 0.05;
        const st = new THREE.Mesh(new THREE.BoxGeometry(0.07, h, 0.008), M.aluFrame);
        st.position.set(x - 0.04, yb + h / 2, z);
        st.rotation.y = Math.PI / 2;
        st.castShadow = true;
        framesGroup.add(st);
      }
    } else {
      framesGroup.add(sectionMesh(frameShape(x), x, PLATE_T, M.aluFrame));
    }
  }
  g.add(framesGroup);

  // Langsverbanden: bodemlangsspanten en zijstringer
  const stringerDefs = [
    { part: 'bottom', s: 0.36, h: 0.09 },
    { part: 'bottom', s: 0.72, h: 0.09 },
    { part: 'side', s: 0.48, h: 0.075 },
  ];
  for (const side of [1, -1]) {
    for (const d of stringerDefs) {
      const pts = [], off = [];
      for (let i = 0; i <= 120; i++) {
        const x = 0.02 + (i / 120) * 12.4;
        if (chineHalf(x) < 0.45) break;
        const p = hullPoint(x, d.part, d.s, side);
        const n = inwardNormal(x, d.part);
        pts.push(p);
        off.push([0, n[1] * d.h, side * n[0] * d.h]);
      }
      const m = new THREE.Mesh(ribbon(pts, off), M.aluFrame);
      m.castShadow = true;
      g.add(m);
    }
  }
  // Kielbalk (middenlangsdrager)
  {
    const pts = [], off = [];
    for (let i = 0; i <= 120; i++) {
      const x = 0.02 + (i / 120) * 13.3;
      pts.push([x, keelY(x), 0]);
      off.push([0, 0.32, 0]);
    }
    const m = new THREE.Mesh(ribbon(pts, off), M.aluFrame);
    m.castShadow = true;
    g.add(m);
  }

  // Zichtbare naadlassen op de huid (plaatnaden): binnen- en buitenkant
  const seamGroup = new THREE.Group();
  const seamMat = M.weldDone;
  const addSeamLine = (pts) => {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    const geo = new THREE.TubeGeometry(curve, Math.max(8, pts.length * 2), 0.006, 5, false);
    seamGroup.add(new THREE.Mesh(geo, seamMat));
  };
  for (const side of [1, -1]) {
    // knik-naad (langs)
    for (const off of [-0.006, 0.006]) {
      const pts = [];
      for (let i = 0; i <= 60; i++) {
        const x = (i / 60) * 13.4;
        const p = hullPoint(x, 'side', 0, side);
        pts.push([p[0], p[1] + off, p[2] + side * off * 0.6]);
      }
      addSeamLine(pts);
    }
    // stuiknaden (dwars) op bodem en zij, verspringend
    for (const [x, part] of [[3.9, 'bottom'], [8.1, 'bottom'], [5.1, 'side'], [9.9, 'side'], [12.3, 'side']]) {
      for (const k of [1.004, 0.996]) {
        const pts = [];
        for (let j = 0; j <= 8; j++) {
          const p = hullPoint(x, part, j / 8, side);
          pts.push([p[0], p[1] * k + (k > 1 ? 0.004 : -0.004), p[2] * k]);
        }
        addSeamLine(pts);
      }
    }
  }
  // middennaad kiel
  {
    const pts = [];
    for (let i = 0; i <= 60; i++) { const x = (i / 60) * 13.9; pts.push([x, keelY(x) - 0.004, 0]); }
    addSeamLine(pts);
  }
  g.add(seamGroup);

  // Tijdelijke aluminium bevestigingslippen op het gangboord (per spantpositie)
  const lugs = [];
  const lugGeo = new THREE.BoxGeometry(0.16, 0.16, 0.012);
  for (const x of STATIONS) {
    if (x > 12.7) continue;
    for (const side of [1, -1]) {
      const lug = new THREE.Mesh(lugGeo, M.aluFrame);
      const z = side * (halfBeam(x) - 0.03);
      lug.position.set(x, sheerY(x) + 0.075, z);
      lug.castShadow = true;
      g.add(lug);
      lugs.push({ x, side, z, y: sheerY(x) + 0.075, mesh: lug });
    }
  }
  // Hijsogen voor plaatsing (4x)
  const liftPts = [], eyes = [];
  for (const x of [1.8, 10.2]) for (const side of [1, -1]) {
    const eye = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.015, 8, 16), M.aluFrame);
    eye.position.set(x + 0.3, sheerY(x) + 0.07, side * (halfBeam(x) - 0.12));
    g.add(eye); eyes.push(eye);
    liftPts.push(eye.position.clone());
  }

  return { group: g, lugs, liftPts, eyes };
}

/** Bouwbed (lage bok-constructie onder het casco). */
export function buildCradle(M, hullY) {
  const g = new THREE.Group();
  for (const x of [1.4, 4.4, 7.4, 10.2]) {
    const { K, C } = section(x);
    const sh = new THREE.Shape();
    const zc = C[0] * 0.85;
    const yc = K[1] + (C[1] - K[1]) * 0.85;
    sh.moveTo(-zc - 0.1, -hullY);
    sh.lineTo(zc + 0.1, -hullY);
    sh.lineTo(zc + 0.1, yc - 0.06);
    sh.lineTo(zc, yc - 0.01);
    sh.lineTo(0, K[1] - 0.01);
    sh.lineTo(-zc, yc - 0.01);
    sh.lineTo(-zc - 0.1, yc - 0.06);
    sh.closePath();
    const h = new THREE.Path();
    h.moveTo(-zc + 0.25, -hullY + 0.12);
    h.lineTo(zc - 0.25, -hullY + 0.12);
    h.lineTo(zc - 0.25, yc - 0.25);
    h.lineTo(0, K[1] - 0.14);
    h.lineTo(-zc + 0.25, yc - 0.25);
    h.closePath();
    if (yc - 0.25 > -hullY + 0.2) sh.holes.push(h);
    const m = sectionMesh(sh, x, 0.2, M.steel);
    g.add(m);
    // rubber opleg
    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.02, zc * 2), M.cable);
    pad.position.set(x, (K[1] + yc) / 2 - 0.02, 0);
    pad.rotation.x = 0;
    pad.visible = false;
    g.add(pad);
  }
  // langsliggers bouwbed
  for (const z of [-0.9, 0.9]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(10.4, 0.2, 0.2), M.steel);
    b.position.set(5.8, -hullY + 0.1, z);
    b.castShadow = b.receiveShadow = true;
    g.add(b);
  }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}
