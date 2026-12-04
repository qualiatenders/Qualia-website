import * as THREE from 'three';
import {
  L, section, hullPoint, inwardNormal, halfBeam, sheerY, keelY, chineHalf,
  STATIONS, BULKHEADS, isBulkhead, PLATE_T, floorTop, OPENING, openingHalf, openingOutline, BENCH,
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
  const d = 0.16;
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
  // Spanten en schotten
  const framesGroup = new THREE.Group();
  for (const x of STATIONS) {
    if (x > 13.25) continue;
    if (isBulkhead(x)) {
      const m = sectionMesh(bulkheadShape(x), x, PLATE_T, M.aluInner);
      framesGroup.add(m);
      // verstijvers op het schot (achterzijde)
      const { K, S } = section(x);
      for (const z of [-1.8, -1.2, -0.6, 0.6, 1.2, 1.8]) {
        if (Math.abs(z) > S[0] - 0.4) continue;
        const yb = K[1] + Math.abs(z) * Math.tan(0.3) + 0.15;
        const h = S[1] - yb - 0.05;
        const st = new THREE.Mesh(new THREE.BoxGeometry(0.07, h, 0.008), M.aluFrame);
        st.position.set(x - 0.04, yb + h / 2, z);
        st.rotation.y = Math.PI / 2;
        st.castShadow = true;
        framesGroup.add(st);
      }
      for (const yy of [0.75, 1.3]) {
        const { C: Cc, S: Ss } = section(x);
        const hw = Cc[0] + (Ss[0] - Cc[0]) * Math.max(0, (yy - Cc[1]) / (Ss[1] - Cc[1])) - 0.02;
        if (yy < Cc[1] + 0.05) continue;
        const hs = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.07, hw * 2), M.aluFrame);
        hs.position.set(x - 0.04, yy, 0); hs.castShadow = true;
        framesGroup.add(hs);
      }
    } else {
      framesGroup.add(sectionMesh(frameShape(x), x, PLATE_T, M.aluFrame));
    }
  }
  g.add(framesGroup);

  // Langsverbanden: bodemlangsspanten en zijstringer
  const stringerDefs = [
    { part: 'bottom', s: 0.16, h: 0.12 },
    { part: 'bottom', s: 0.33, h: 0.12 },
    { part: 'bottom', s: 0.5, h: 0.12 },
    { part: 'bottom', s: 0.67, h: 0.12 },
    { part: 'bottom', s: 0.84, h: 0.12 },
    { part: 'side', s: 0.2, h: 0.1 },
    { part: 'side', s: 0.42, h: 0.1 },
    { part: 'side', s: 0.64, h: 0.1 },
    { part: 'side', s: 0.85, h: 0.1 },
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

  // ---------- Dek met ruimopening ----------
  const deck = buildDeck(M);
  g.add(deck);

  // Dekspanten (staande spanten op het dek, langs beide boorden)
  const dfGroup = new THREE.Group();
  for (const x of STATIONS) {
    const zo = halfBeam(x) - 0.008; // tegen de doorgetrokken huidplaat
    if (zo < 0.75) continue;
    const zi = zo - 0.4;
    const h = 0.85;
    const sh = new THREE.Shape();
    sh.moveTo(zi + 0.06, 0); sh.lineTo(zo, 0); sh.lineTo(zo, h); sh.lineTo(zi + 0.1, h);
    sh.lineTo(zi, h - 0.1); sh.lineTo(zi, 0.08); sh.quadraticCurveTo(zi, 0, zi + 0.06, 0); sh.closePath();
    // uitsparing onder voor de lasnaad + lichtgaten
    for (const [hz, hy, hr] of [[zo - 0.2, 0.28, 0.085], [zo - 0.2, 0.6, 0.07]]) {
      const hp = new THREE.Path(); hp.absarc(hz, hy, hr, 0, Math.PI * 2, true); sh.holes.push(hp);
    }
    const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.008, bevelEnabled: false, curveSegments: 14 });
    for (const side of [1, -1]) {
      const m = new THREE.Mesh(geo, M.aluFrame);
      m.rotation.y = -Math.PI / 2;
      if (side < 0) { m.scale.x = -1; }
      m.position.set(x + 0.004, sheerY(x) + 0.006, 0);
      m.castShadow = m.receiveShadow = true;
      dfGroup.add(m);
    }
  }
  g.add(dfGroup);

  // Huidplaten doorgetrokken tot de bovenkant van de dekspanten (verschansing)
  g.add(buildBulwark(M));

  return { group: g };
}

export const BULWARK_H = 0.85;
function buildBulwark(M) {
  const g = new THREE.Group();
  const N = 120, xEnd = L - 0.02;
  for (const side of [1, -1]) {
    const pos = [], idx = [];
    for (let i = 0; i <= N; i++) {
      const x = (i / N) * xEnd, z = side * halfBeam(x), y = sheerY(x);
      pos.push(x, y, z, x, y + BULWARK_H, z);
      if (i < N) { const a = 2 * i; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    // uv langs de lengte voor de geborstelde textuur
    const uv = []; for (let i = 0; i <= N; i++) uv.push(i / N * 6, 0, i / N * 6, 1);
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, M.alu); m.castShadow = m.receiveShadow = true; g.add(m);
    // bovenrand (afgeronde lijst)
    const pts = []; for (let i = 0; i <= N; i++) { const x = (i / N) * xEnd; pts.push(new THREE.Vector3(x, sheerY(x) + BULWARK_H, side * (halfBeam(x) - 0.004))); }
    const rail = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 160, 0.012, 8, false), M.aluFrame);
    rail.castShadow = true; g.add(rail);
  }
  // spiegel omhoog doorgezet
  const hb = halfBeam(0), y0 = sheerY(0);
  const tr = new THREE.Mesh(new THREE.PlaneGeometry(2 * hb, BULWARK_H), M.alu);
  tr.rotation.y = Math.PI / 2; tr.position.set(0, y0 + BULWARK_H / 2, 0); tr.castShadow = tr.receiveShadow = true; g.add(tr);
  return g;
}

function buildDeck(M) {
  const g = new THREE.Group();
  const shape = new THREE.Shape();
  const N = 70;
  const xEnd = L - 0.06;
  shape.moveTo(0, -halfBeam(0));
  for (let i = 0; i <= N; i++) { const x = (i / N) * xEnd; shape.lineTo(x, halfBeam(x)); }
  for (let i = N; i >= 0; i--) { const x = (i / N) * xEnd; shape.lineTo(x, -halfBeam(x)); }
  const hole = new THREE.Path(openingOutline().map(([x, z]) => new THREE.Vector2(x, z)));
  shape.holes.push(hole);
  const geo = new THREE.ShapeGeometry(shape, 24);
  // shape (x, y=z) -> deck (x, sheerY, z), extra hulpregels voor de zeeg
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getY(i);
    pos.setXYZ(i, x, sheerY(x) + 0.004, z);
  }
  geo.computeVertexNormals();
  const deck = new THREE.Mesh(geo, M.alu);
  deck.receiveShadow = deck.castShadow = true;
  g.add(deck);
  // dekrand rond de opening (randplaat naar beneden)
  const ol = openingOutline();
  const pts = [], off = [];
  for (const [x, z] of [...ol, ol[0]]) { pts.push([x, sheerY(x) + 0.004, z]); off.push([0, -0.16, 0]); }
  g.add(new THREE.Mesh(ribbon(pts, off), M.aluFrame));
  // naadlassen op het dek (plaatnaden)
  const weld = M.weldDone;
  const strip = (x0, x1, z) => {
    const ps = [];
    for (let i = 0; i <= 16; i++) {
      const x = x0 + (x1 - x0) * (i / 16);
      if (Math.abs(z) > halfBeam(x) - 0.02) continue;
      ps.push(new THREE.Vector3(x, sheerY(x) + 0.008, z));
    }
    if (ps.length > 2) g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ps), 32, 0.007, 4, false), weld));
  };
  const cross = (x) => {
    const hb = halfBeam(x) - 0.03, w = openingHalf(x);
    const segs = w > 0 ? [[-hb, -w - 0.02], [w + 0.02, hb]] : [[-hb, hb]];
    for (const [a, b] of segs) {
      const curve = new THREE.LineCurve3(new THREE.Vector3(x, sheerY(x) + 0.008, a), new THREE.Vector3(x, sheerY(x) + 0.008, b));
      g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 2, 0.007, 4, false), weld));
    }
  };
  for (const z of [-1.86, 1.86]) strip(0.05, 12.6, z);
  for (const z of [-0.66, 0.66]) { strip(0.05, OPENING.xa - 0.05, z); strip(OPENING.xf + 0.05, 13.2, z); }
  for (const x of [0.6, 12.55]) cross(x);
  // ankerluik in het voordek + scharnier en handgreep
  const hatchMat = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.9 });
  {
    const x = 13.0, w = 0.5, d = 0.42, y = sheerY(x);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(w, 0.012, d), M.aluFrame);
    lid.position.set(x, y + 0.02, 0); lid.castShadow = true; g.add(lid);
    const gap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, 0.01, d + 0.02), hatchMat);
    gap.position.set(x, y + 0.008, 0); g.add(gap);
    const rim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.012, d + 0.08), weld);
    rim.position.set(x, y + 0.007, 0); g.add(rim);
    const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, d * 0.8, 8), M.aluFrame);
    hinge.rotation.x = Math.PI / 2; hinge.position.set(x - w / 2 + 0.01, y + 0.03, 0); g.add(hinge);
    const grip = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.007, 6, 12, Math.PI), M.aluFrame);
    grip.rotation.y = Math.PI / 2; grip.position.set(x + w / 2 - 0.07, y + 0.026, 0); g.add(grip);
    // kikkers (bolders) op het voordek
    for (const z of [-0.55, 0.55]) {
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, 0.05), M.aluFrame);
      c.position.set(12.45, sheerY(12.45) + 0.07, z); g.add(c);
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.05), M.aluFrame);
      st.position.set(12.45, sheerY(12.45) + 0.03, z); g.add(st);
    }
  }
  // voorbank: dwarsscheeps in de punt, tegen het voorschot
  {
    const { x0, x1, top } = BENCH, t = 0.025;
    const hw = (x, y) => { const { C, S } = section(x); return C[0] + (S[0] - C[0]) * (y - C[1]) / (S[1] - C[1]) - 0.01; };
    const a = hw(x0, top), b = hw(x1, top);
    const sh = new THREE.Shape();
    sh.moveTo(x0, -a); sh.lineTo(x1, -b); sh.lineTo(x1, b); sh.lineTo(x0, a); sh.closePath();
    const sg = new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false });
    sg.rotateX(Math.PI / 2);
    const seat = new THREE.Mesh(sg, M.aluInner);
    seat.position.y = top; seat.castShadow = seat.receiveShadow = true; g.add(seat);
    // voorkant bank (front)
    const { K, C } = section(x0), yt = top - t, r = hw(x0, yt);
    const fr = new THREE.Shape();
    fr.moveTo(-r, yt); fr.lineTo(-C[0], C[1]); fr.lineTo(K[0], K[1]); fr.lineTo(C[0], C[1]); fr.lineTo(r, yt); fr.closePath();
    for (const z of [-0.9, 0, 0.9]) { const hp = new THREE.Path(); hp.absarc(z, yt - 0.3, 0.12, 0, Math.PI * 2, true); fr.holes.push(hp); }
    g.add(sectionMesh(fr, x0, PLATE_T, M.aluInner));
    // bankrand (afgeronde voorkant)
    const edge = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 2 * a, 10), M.aluFrame);
    edge.rotation.x = Math.PI / 2; edge.position.set(x0, top - 0.012, 0); g.add(edge);
  }
  return g;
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
  for (const z of [-1.1, 1.1]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(10.4, 0.2, 0.2), M.steel);
    b.position.set(5.8, -hullY + 0.1, z);
    b.castShadow = b.receiveShadow = true;
    g.add(b);
  }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}
