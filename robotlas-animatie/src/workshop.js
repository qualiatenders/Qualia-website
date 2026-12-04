// Opbouw (stuurhuis met hardtop) op bokken naast de boot, gelast door twee lassers.
import * as THREE from 'three';

const Y = new THREE.Vector3(0, 1, 0);
const clamp01 = (u) => Math.max(0, Math.min(1, u));
const ease = (u) => u * u * (3 - 2 * u);

// ---------- vorm opbouw (lokaal: x = achter -> voor, y = omhoog vanaf de voet, z = dwars) ----------
const X0 = 0.4, X1 = 5.0, HB = 1.65, TUMBLE = 0.3, RH = 1.3;
const XW0 = 2.55, XW1 = 4.05; // voorruit
/** Hoogte van de bovenkant (dak, voorruit, neus) op x. */
function topY(x) {
  const yR = RH - 0.06 * clamp01((x - X0) / (XW0 - X0)), yW = 0.5;
  if (x <= XW1) {
    const w = RH - 0.06 - ((RH - 0.06 - yW) * (x - XW0)) / (XW1 - XW0); // voorruitlijn
    const K = 18; return -Math.log(Math.exp(-K * yR) + Math.exp(-K * w)) / K; // zachte overgang dak -> ruit
  }
  const u = clamp01((x - XW1) / (X1 - XW1));
  return yW * Math.pow(Math.max(0, 1 - u * u), 0.6); // lange, lage neus
}
/** Halve breedte aan de voet. */
function hbAt(x) {
  if (x <= 2.6) return HB;
  const u = clamp01((x - 2.6) / (X1 - 2.6));
  return 0.9 + (HB - 0.9) * Math.sqrt(Math.max(0, 1 - u * u));
}
/** Halve breedte op hoogte y (tumblehome: wanden hellen naar binnen). */
const hwAt = (x, y) => hbAt(x) - TUMBLE * (y / RH);

function loft(xs, secFn, mat) {
  const pos = [], idx = [];
  const n = secFn(xs[0]).length;
  xs.forEach((x) => secFn(x).forEach(([z, y]) => pos.push(x, y, z)));
  for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < n - 1; j++) {
    const a = i * n + j, b = a + 1, c = a + n, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true;
  return m;
}

function buildOpbouw(M) {
  const g = new THREE.Group();
  const xs = [];
  for (let i = 0; i <= 90; i++) xs.push(X0 + (X1 - 0.002 - X0) * (1 - Math.pow(1 - i / 90, 1.6)));
  const aluMat = M.alu.clone(); aluMat.side = THREE.DoubleSide;
  // romp van het stuurhuis: wand - dak - wand
  const sec = (x) => {
    const t = topY(x), pts = [];
    for (let k = 0; k <= 6; k++) { const y = (t - 0.06) * (k / 6); pts.push([-hwAt(x, y), y]); }
    for (let k = 0; k <= 10; k++) { const z = -hwAt(x, t) + 0.06 + (2 * hwAt(x, t) - 0.12) * (k / 10); pts.push([z, t + 0.025 * (1 - Math.pow(z / hwAt(x, t), 2))]); }
    for (let k = 6; k >= 0; k--) { const y = (t - 0.06) * (k / 6); pts.push([hwAt(x, y), y]); }
    return pts;
  };
  g.add(loft(xs, sec, aluMat));
  // achterwand met grote glazen deur
  {
    const t = topY(X0), sh = new THREE.Shape();
    sh.moveTo(-hwAt(X0, 0), 0); sh.lineTo(hwAt(X0, 0), 0); sh.lineTo(hwAt(X0, t - 0.06), t - 0.06); sh.lineTo(0, t + 0.025); sh.lineTo(-hwAt(X0, t - 0.06), t - 0.06); sh.closePath();
    const m = new THREE.Mesh(new THREE.ShapeGeometry(sh), aluMat); m.rotation.y = -Math.PI / 2; m.position.x = X0; g.add(m);
  }
  const glass = new THREE.MeshStandardMaterial({ color: 0x0b0f14, metalness: 0.7, roughness: 0.08, envMapIntensity: 1.4, side: THREE.DoubleSide });
  // voorruit met smalle randen
  const ws = [];
  for (let i = 0; i <= 30; i++) ws.push(XW0 + 0.02 + (XW1 + 0.02 - XW0) * (i / 30));
  g.add(loft(ws, (x) => {
    const t = topY(x), pts = [], hw = hwAt(x, t) - 0.12;
    for (let k = 0; k <= 10; k++) { const z = -hw + 2 * hw * (k / 10); pts.push([z, t + 0.025 * (1 - Math.pow(z / hwAt(x, t), 2)) + 0.006]); }
    return pts;
  }, glass));
  // lange zijruiten: volgen de daklijn en de hellende voorruit, onderrand loopt op naar achteren
  const win = [[3.55, 0.6]];
  for (let i = 0; i <= 16; i++) { const x = 3.45 - (3.45 - 0.95) * (i / 16); win.push([x, topY(x) - 0.11]); }
  win.push([0.66, 1.0], [0.98, 0.86]);
  const gill = [[0.52, 0.42], [0.62, 0.78], [0.67, 0.78], [0.57, 0.42]];
  for (const side of [1, -1]) {
    for (const [poly, mat] of [[win, glass], [gill, glass]]) {
      const sh = new THREE.Shape(poly.map(([x, y]) => new THREE.Vector2(x, y)));
      const geo = new THREE.ShapeGeometry(sh);
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) p.setZ(i, side * (hwAt(p.getX(i), p.getY(i)) + 0.006));
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, mat.clone()); m.material.side = THREE.DoubleSide; g.add(m);
    }
    // extra kieuwen achter de zijruit
    for (let k = 1; k < 3; k++) {
      const sh = new THREE.Shape(gill.map(([x, y]) => new THREE.Vector2(x - 0.13 * k, y - 0.03 * k)));
      const geo = new THREE.ShapeGeometry(sh); const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) p.setZ(i, side * (hwAt(Math.max(X0, p.getX(i)), p.getY(i)) + 0.006));
      if (sh.getPoints().every((v) => v.x > X0 + 0.02)) { const m = new THREE.Mesh(geo, glass.clone()); m.material.side = THREE.DoubleSide; g.add(m); }
    }
  }
  // achterdeur
  {
    const d = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.12), glass); d.rotation.y = -Math.PI / 2; d.position.set(X0 - 0.006, 0.6, 0.25); g.add(d);
  }
  // hardtop: slank dak met wenkbrauw over de voorruit, loopt door naar achteren op naar voren hellende stijlen
  {
    const xf = XW0 + 0.08, xa = -0.45, wf = hwAt(XW0, RH) - 0.04, wa = hwAt(X0, RH) - 0.12;
    const sh = new THREE.Shape();
    sh.moveTo(xf, -wf);
    sh.quadraticCurveTo(xf + 0.12, 0, xf, wf);
    sh.lineTo(xa + 0.3, wa);
    sh.quadraticCurveTo(xa, wa * 0.6, xa, 0);
    sh.quadraticCurveTo(xa, -wa * 0.6, xa + 0.3, -wa);
    sh.closePath();
    const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.02, bevelSegments: 3, curveSegments: 24 });
    geo.rotateX(Math.PI / 2);
    const top = new THREE.Mesh(geo, aluMat); top.position.y = RH + 0.07; top.castShadow = true; g.add(top);
    for (const side of [1, -1]) {
      const a = new THREE.Vector3(-0.42, 0, side * (wa - 0.08)), b = new THREE.Vector3(-0.12, RH + 0.04, side * (wa - 0.06));
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1, 0.05), M.robotDark); orientBetween(st, a, b); st.castShadow = true; g.add(st);
    }
    // donkere sierlijst onder de ramen over de volle lengte
    for (const side of [1, -1]) {
      const pts = [];
      for (let i = 0; i <= 30; i++) { const x = X0 + 0.02 + (3.8 - X0) * (i / 30); const y = 0.55 + 0.25 * Math.max(0, 1 - (x - X0) / (3.8 - X0)) ** 1.5; pts.push(new THREE.Vector3(x, y, side * (hwAt(x, y) + 0.008))); }
      g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.012, 6, false), M.robotDark));
    }
  }
  // voetflens rondom
  {
    const pts = [];
    for (let i = 0; i <= 40; i++) { const x = X0 + (X1 - X0) * (i / 40); pts.push([x, -hbAt(x) - 0.04]); }
    for (let i = 40; i >= 0; i--) { const x = X0 + (X1 - X0) * (i / 40); pts.push([x, hbAt(x) + 0.04]); }
    const sh = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, z)));
    sh.holes.push(new THREE.Path(pts.map(([x, z]) => new THREE.Vector2(x, z * 0.93)).reverse()));
    const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.012, bevelEnabled: false }); geo.rotateX(Math.PI / 2);
    const f = new THREE.Mesh(geo, M.aluFrame); f.position.y = 0.012; g.add(f);
  }
  // reeds gelaste naden
  const bead = (a, b) => { const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(a, b), 8, 0.007, 5, false), M.weldDone); g.add(m); };
  for (const side of [1, -1]) {
    bead(new THREE.Vector3(X0 + 0.01, 0.02, side * (hwAt(X0, 0.02) + 0.004)), new THREE.Vector3(X1 - 0.4, 0.02, side * (hbAt(X1 - 0.4) + 0.004)));
    bead(new THREE.Vector3(X0 + 0.004, RH - 0.06, side * hwAt(X0, RH - 0.06)), new THREE.Vector3(XW0 - 0.3, RH - 0.12, side * hwAt(XW0 - 0.3, RH - 0.12)));
  }
  return g;
}

function orientBetween(mesh, a, b) {
  const d = b.clone().sub(a), L = d.length();
  mesh.position.copy(a).addScaledVector(d, 0.5);
  mesh.quaternion.setFromUnitVectors(Y, d.normalize());
  mesh.scale.y = L;
}

// ---------- lasser (eenvoudige figuur met IK-armen) ----------
function buildPerson(M, overall) {
  const g = new THREE.Group();
  const suit = new THREE.MeshStandardMaterial({ color: overall, roughness: 0.92 });
  const glove = new THREE.MeshStandardMaterial({ color: 0x8a5a33, roughness: 0.85 });
  const boot = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.7 });
  const helm = new THREE.MeshStandardMaterial({ color: 0x25282c, roughness: 0.45, metalness: 0.2 });
  const visor = new THREE.MeshStandardMaterial({ color: 0x0b1a10, roughness: 0.1, metalness: 0.6, emissive: 0x0c3a1a, emissiveIntensity: 0 });
  const C = (r, mat) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.92, 1, 12), mat); m.castShadow = true; g.add(m); return m; };
  const S = (r, mat) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), mat); m.castShadow = true; g.add(m); return m; };
  const J = { knee: [S(0.072, suit), S(0.072, suit)], elbow: [S(0.052, suit), S(0.052, suit)], sh: [S(0.07, suit), S(0.07, suit)] };
  const B = (w, h, d, mat) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.castShadow = true; g.add(m); return m; };
  const P = {
    thigh: [C(0.075, suit), C(0.075, suit)], shin: [C(0.062, suit), C(0.062, suit)], boot: [B(0.12, 0.1, 0.29, boot), B(0.12, 0.1, 0.29, boot)],
    hips: B(0.34, 0.2, 0.24, suit), torso: new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.3, 6, 14), suit), neck: C(0.05, suit),
    up: [C(0.055, suit), C(0.055, suit)], lo: [C(0.048, suit), C(0.048, suit)], hand: [B(0.08, 0.11, 0.1, glove), B(0.08, 0.11, 0.1, glove)],
    helmet: S(0.135, helm), visor: B(0.02, 0.085, 0.16, visor),
    torch: C(0.017, M.robotDark), nozzle: C(0.02, M.copper),
  };
  P.torso.castShadow = true; g.add(P.torso); P.torso.scale.set(1.25, 1, 0.75); P.helmet.scale.set(1, 1.12, 1.08);
  const hose = new THREE.Mesh(new THREE.BufferGeometry(), M.cable); hose.castShadow = true; hose.frustumCulled = false; g.add(hose);
  const basis = (m, f, s, u) => { m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(f, u, s)); };
  const arm = (S, T, pole, a = 0.31, b = 0.3) => {
    const d = Math.min(a + b - 0.002, S.distanceTo(T)), dir = T.clone().sub(S).normalize();
    const along = (a * a - b * b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a * a - along * along));
    const pp = pole.clone().sub(S); pp.addScaledVector(dir, -pp.dot(dir)).normalize();
    const E = S.clone().addScaledVector(dir, along).addScaledVector(pp, h);
    return [E, S.clone().addScaledVector(dir, d)];
  };
  return {
    group: g, visor,
    /** feet: standplaats, f: kijkrichting, tip: toortspunt, td: toortsrichting, machine: aansluiting slangpakket */
    pose(feet, f, tip, td, machine, crouch = 0) {
      f = f.clone().setY(0).normalize();
      const s = new THREE.Vector3().crossVectors(f, Y).normalize();
      const hipY = 0.93 - crouch;
      const hip = feet.clone().setY(hipY).addScaledVector(f, -0.04);
      for (const k of [0, 1]) {
        const sd = k ? 1 : -1;
        const H = hip.clone().addScaledVector(s, sd * 0.1);
        const A = feet.clone().addScaledVector(s, sd * 0.12).addScaledVector(f, k ? 0.06 : -0.08).setY(0.1);
        const [Kn] = arm(H, A, H.clone().addScaledVector(f, 1).add(new THREE.Vector3(0, -0.2, 0)), 0.44, 0.44);
        orientBetween(P.thigh[k], H, Kn); orientBetween(P.shin[k], Kn, A); J.knee[k].position.copy(Kn);
        P.boot[k].position.copy(A).addScaledVector(f, 0.06).setY(0.05); basis(P.boot[k], s, f, Y);
      }
      const lean = 0.18 + 0.4 * crouch;
      const up = Y.clone().multiplyScalar(Math.cos(lean)).addScaledVector(f, Math.sin(lean)).normalize();
      P.hips.position.copy(hip); basis(P.hips, s, f, Y);
      const chest = hip.clone().addScaledVector(up, 0.38);
      P.torso.position.copy(chest); basis(P.torso, s, f.clone().addScaledVector(Y, -Math.sin(lean)).normalize(), up);
      const neck = hip.clone().addScaledVector(up, 0.66);
      orientBetween(P.neck, neck, neck.clone().addScaledVector(up, 0.08));
      // helm kijkt naar de las
      const head = neck.clone().addScaledVector(up, 0.2);
      const look = tip.clone().sub(head).normalize();
      const ls = new THREE.Vector3().crossVectors(look, Y).normalize(), lu = new THREE.Vector3().crossVectors(ls, look).normalize();
      P.helmet.position.copy(head); basis(P.helmet, ls, look, lu);
      P.visor.position.copy(head).addScaledVector(look, 0.142).addScaledVector(lu, 0.02); basis(P.visor, ls, look, lu);
      P.visor.rotation.y += 0; // vlak naar voren
      P.visor.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(Y, Math.PI / 2));
      // toorts in de rechterhand, linkerhand ondersteunt de zwanenhals
      const grip = tip.clone().addScaledVector(td, -0.3);
      const neckT = tip.clone().addScaledVector(td, -0.17);
      orientBetween(P.torch, grip, tip.clone().addScaledVector(td, -0.04));
      orientBetween(P.nozzle, tip.clone().addScaledVector(td, -0.05), tip.clone().addScaledVector(td, -0.004));
      const shR = neck.clone().addScaledVector(s, 0.22).addScaledVector(up, -0.06);
      const shL = neck.clone().addScaledVector(s, -0.22).addScaledVector(up, -0.06);
      const handL = neckT.clone().addScaledVector(s, -0.02).add(new THREE.Vector3(0, 0.02, 0));
      for (const [k, S, T, sd] of [[0, shR, grip, 1], [1, shL, handL, -1]]) {
        const pole = S.clone().addScaledVector(s, sd * 0.4).add(new THREE.Vector3(0, -0.6, 0)).addScaledVector(f, -0.2);
        const [E, Hd] = arm(S, T, pole);
        orientBetween(P.up[k], S, E); orientBetween(P.lo[k], E, Hd); J.elbow[k].position.copy(E); J.sh[k].position.copy(S);
        P.hand[k].position.copy(Hd); basis(P.hand[k], s, td, Y);
      }
      // slangpakket: van de toorts over de schouder naar de lasmachine
      hose.geometry.dispose();
      hose.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
        grip, grip.clone().addScaledVector(td, -0.15).add(new THREE.Vector3(0, -0.05, 0)),
        shR.clone().addScaledVector(f, -0.05).add(new THREE.Vector3(0, -0.45, 0)),
        hip.clone().addScaledVector(f, -0.35).addScaledVector(s, 0.3).setY(0.04),
        machine.clone().setY(0.03), machine,
      ]), 50, 0.014, 6, false);
    },
  };
}

function buildMachine(M) {
  const g = new THREE.Group();
  const b = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.42, 0.3), M.robotDark); b.position.y = 0.33; b.castShadow = true; g.add(b);
  const band = new THREE.Mesh(new THREE.BoxGeometry(0.63, 0.03, 0.31), M.accent); band.position.y = 0.48; g.add(band);
  const cart = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.03, 0.4), M.steel); cart.position.y = 0.11; g.add(cart);
  for (const [x, z] of [[-0.28, -0.15], [-0.28, 0.15], [0.28, -0.15], [0.28, 0.15]]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 12), M.cable); w.rotation.x = Math.PI / 2; w.position.set(x, 0.05, z); g.add(w);
  }
  const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 1.25, 16), M.steel); bottle.position.set(-0.45, 0.63, 0); bottle.castShadow = true; g.add(bottle);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), M.accent); cap.position.set(-0.45, 1.255, 0); g.add(cap);
  const valve = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.1, 8), M.copper); valve.position.set(-0.45, 1.37, 0); g.add(valve);
  return g;
}

export function buildWorkshop(M) {
  const g = new THREE.Group(); g.name = 'opbouw';
  const BASE = 0.5;
  const op = buildOpbouw(M); op.position.set(-2.1, BASE, 0); g.add(op);
  // bokken
  for (const x of [-1.3, 0.2, 1.7]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 3.9), M.steel); beam.position.set(x, BASE - 0.06, 0); beam.castShadow = true; g.add(beam);
    for (const z of [-1.7, 1.7]) for (const dx of [-0.18, 0.18]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1, 0.06), M.steel);
      orientBetween(leg, new THREE.Vector3(x + dx * 1.6, 0, z), new THREE.Vector3(x, BASE - 0.12, z)); leg.castShadow = true; g.add(leg);
    }
  }
  const L = (x, y, z) => op.position.clone().add(new THREE.Vector3(x, y, z));
  // lasser A: verticale hoeknaad achterwand / zijwand (kant van de boot)
  const pA = buildPerson(M, 0x2b3a4e), pB = buildPerson(M, 0x3b3f45);
  g.add(pA.group, pB.group);
  const mA = buildMachine(M), mB = buildMachine(M);
  mA.position.set(-3.2, 0, -2.6); mA.rotation.y = 0.4; g.add(mA);
  mB.position.set(-0.4, 0, 2.75); mB.rotation.y = 0.2; g.add(mB);
  const conB = new THREE.Vector3();
  const cycle = (t, P, off) => { // 0..1 lassen, dan terug
    const u = ((t + off) % P) / P;
    return u < 0.78 ? { s: u / 0.78, on: true } : { s: 1 - ease((u - 0.78) / 0.22), on: false };
  };
  const tipA = new THREE.Vector3(), tipB = new THREE.Vector3();
  return {
    group: g,
    update(t) {
      g.updateMatrixWorld(true);
      // A
      const a = cycle(t, 30, 0);
      const ya = 0.45 + 0.55 * a.s;
      tipA.copy(L(X0 + 0.004, ya, -hwAt(X0, ya) - 0.004));
      const tdA = new THREE.Vector3(0.62, -0.35, 0.7).normalize();
      const fA = new THREE.Vector3(0.65, 0, 0.75);
      const feetA = tipA.clone().addScaledVector(fA.clone().normalize(), -0.72).setY(0);
      pA.pose(feetA, fA, tipA, tdA, mA.localToWorld(new THREE.Vector3(0.31, 0.3, 0)).sub(g.position), clamp01((0.75 - ya) * 1.6));
      // B: langsnaad in de zijwand (andere kant), loopt mee naar voren
      const b = cycle(t, 34, 13);
      const xb = 1.45 + 1.25 * b.s, yb = 0.56;
      tipB.copy(L(xb, yb, hwAt(xb, yb) + 0.004));
      const tdB = new THREE.Vector3(0.3, -0.45, -0.84).normalize();
      const fB = new THREE.Vector3(0.12, 0, -1);
      const feetB = tipB.clone().addScaledVector(fB.clone().normalize(), -0.66).setY(0);
      conB.copy(mB.localToWorld(new THREE.Vector3(0.31, 0.3, 0)).sub(g.position));
      pB.pose(feetB, fB, tipB, tdB, conB, 0.12);
      pA.visor.emissiveIntensity = a.on ? 0.8 : 0; pB.visor.emissiveIntensity = b.on ? 0.8 : 0;
      return [{ tip: g.localToWorld(tipA.clone()), on: a.on }, { tip: g.localToWorld(tipB.clone()), on: b.on }];
    },
  };
}
