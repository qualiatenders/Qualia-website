import * as THREE from 'three';

/** Moderne productiehal (wereldcoördinaten, vloer y = 0). */
export function buildHall(M) {
  const g = new THREE.Group();
  const W = 48, D = 36, H = 12;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), M.concrete);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  g.add(floor);
  // gele looproute-markering
  const lineMat = new THREE.MeshStandardMaterial({ color: 0xd8a800, roughness: 0.7 });
  for (const z of [-8.2, 8.2]) {
    const l = new THREE.Mesh(new THREE.PlaneGeometry(W - 6, 0.1), lineMat);
    l.rotation.x = -Math.PI / 2; l.position.set(0, 0.002, z);
    g.add(l);
  }
  // wanden
  const wallGeo = new THREE.PlaneGeometry(W, H);
  const back = new THREE.Mesh(wallGeo, M.wall); back.position.set(0, H / 2, -D / 2); g.add(back);
  const front = new THREE.Mesh(wallGeo, M.wall); front.position.set(0, H / 2, D / 2); front.rotation.y = Math.PI; g.add(front);
  const sideGeo = new THREE.PlaneGeometry(D, H);
  const l = new THREE.Mesh(sideGeo, M.wall); l.position.set(-W / 2, H / 2, 0); l.rotation.y = Math.PI / 2; g.add(l);
  const r = new THREE.Mesh(sideGeo, M.wall); r.position.set(W / 2, H / 2, 0); r.rotation.y = -Math.PI / 2; g.add(r);
  // plint (donker)
  for (const [x, z, ry, w] of [[0, -D / 2 + 0.01, 0, W], [0, D / 2 - 0.01, Math.PI, W], [-W / 2 + 0.01, 0, Math.PI / 2, D], [W / 2 - 0.01, 0, -Math.PI / 2, D]]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, 1.2), M.wallDark);
    p.position.set(x, 0.6, z); p.rotation.y = ry; g.add(p);
  }
  // lichtstraat in de wanden (ramen)
  const glass = new THREE.MeshStandardMaterial({ color: 0x8fa6bf, emissive: 0x9fb4cc, emissiveIntensity: 0.22, roughness: 0.2, metalness: 0.2 });
  for (let x = -19; x <= 19; x += 6.4) {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 1.4), glass);
    w.position.set(x, 8.6, -D / 2 + 0.02); g.add(w);
  }
  // kolommen + spanten
  for (let x = -21; x <= 21; x += 6) {
    for (const z of [-D / 2 + 0.3, D / 2 - 0.3]) {
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.4, H, 0.4), M.column);
      c.position.set(x, H / 2, z); c.castShadow = true; g.add(c);
      const cons = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.5, 0.8), M.column);
      cons.position.set(x, 8.75, z - Math.sign(z) * 0.5); g.add(cons);
    }
    const truss = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.7, D), M.column);
    truss.position.set(x, H - 0.4, 0); g.add(truss);
  }
  // kraanbaan (gebouwgebonden, onder het dak)
  for (const z of [-D / 2 + 1.0, D / 2 - 1.0]) {
    const rb = new THREE.Mesh(new THREE.BoxGeometry(W, 0.6, 0.35), M.column);
    rb.position.set(0, 9.3, z); g.add(rb);
  }
  // dak
  const roof = new THREE.Mesh(new THREE.PlaneGeometry(W, D), M.wall);
  roof.rotation.x = Math.PI / 2; roof.position.y = H; g.add(roof);
  // hallampen (LED high-bay)
  const lampGeo = new THREE.CylinderGeometry(0.32, 0.38, 0.12, 24);
  for (let x = -18; x <= 18; x += 6) for (const z of [-9, 0, 9]) {
    const lamp = new THREE.Mesh(lampGeo, M.lamp);
    lamp.position.set(x, H - 1.2, z); g.add(lamp);
    const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.14, 24), M.column);
    housing.position.set(x, H - 1.1, z); g.add(housing);
  }
  // inrichting: kasten, stellingen, lasrookafzuiging, rek met profielen
  const cab = (x, z, w, h, d, mat) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, h / 2, z); m.castShadow = m.receiveShadow = true; g.add(m); return m; };
  cab(-13, -16.8, 1.2, 2.0, 0.6, M.wallDark);
  cab(-11.6, -16.8, 1.2, 2.0, 0.6, M.wallDark);
  cab(-10.2, -16.8, 0.8, 1.8, 0.6, M.accent);
  cab(12.5, -16.6, 2.4, 1.0, 1.0, M.steel); // lasstroombron/werkbank
  cab(15.5, -16.6, 1.0, 1.9, 0.9, M.robotDark); // besturingskast robot
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.3), new THREE.MeshBasicMaterial({ color: 0x3b8fd8 }));
  screen.position.set(15.5, 1.55, -16.14); g.add(screen);
  // profielenrek
  for (let i = 0; i < 4; i++) {
    const up = cab(-17 + i * 2.2, 15.8, 0.12, 3.0, 0.12, M.accent);
  }
  for (let k = 0; k < 4; k++) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.08, 0.9), M.accent);
    arm.position.set(-13.7, 0.6 + k * 0.7, 15.4); g.add(arm);
    for (let j = 0; j < 6; j++) {
      const prof = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.06, 0.08), M.alu);
      prof.position.set(-13.7, 0.68 + k * 0.7, 15.05 + j * 0.13); g.add(prof);
    }
  }
  // platenstapel aluminium
  for (let k = 0; k < 8; k++) {
    const pl = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.012, 1.5), M.alu);
    pl.position.set(14.5, 0.15 + k * 0.014, 13.5); g.add(pl);
  }
  cab(14.5, 13.5, 3.1, 0.14, 1.6, M.wallDark);
  // hekwerk (veiligheidszone) laag
  const rail = new THREE.MeshStandardMaterial({ color: 0xd8a800, roughness: 0.5 });
  for (let x = -10; x <= 10; x += 2.5) {
    for (const z of [-7.2]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.0, 0.05), rail);
      post.position.set(x, 0.5, z); g.add(post);
    }
  }
  for (const z of [-7.2]) for (const y of [0.5, 1.0]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(20, 0.04, 0.04), rail);
    bar.position.set(0, y, z); g.add(bar);
  }
  return g;
}

/** Hallenkraan: brug + loopkat + hijsblok met juk. */
export function buildCrane(M) {
  const D = 36;
  const g = new THREE.Group();
  const bridge = new THREE.Group();
  for (const dx of [-0.45, 0.45]) {
    const gird = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.8, D - 1.6), M.yellow);
    gird.position.set(dx, 9.9, 0); gird.castShadow = true; bridge.add(gird);
  }
  for (const z of [-D / 2 + 1.0, D / 2 - 1.0]) {
    const end = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.5, 0.5), M.yellow);
    end.position.set(0, 9.85, z); bridge.add(end);
  }
  const trolley = new THREE.Group();
  const tb = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.6, 1.2), M.yellow); tb.position.y = 10.5; trolley.add(tb);
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.9, 20), M.column); drum.rotation.x = Math.PI / 2; drum.position.y = 10.3; trolley.add(drum);
  bridge.add(trolley);
  g.add(bridge);
  // takel
  const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1, 8), M.rope);
  g.add(rope);
  const block = new THREE.Group();
  const bk = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.45, 0.25), M.yellow); block.add(bk);
  const hook = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.03, 8, 16, Math.PI * 1.5), M.steelDark); hook.position.y = -0.35; block.add(hook);
  g.add(block);
  // hijsjuk
  const spreader = new THREE.Group();
  const sb = new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.25, 0.25), M.yellow); sb.castShadow = true; spreader.add(sb);
  for (const x of [-4.2, 4.2]) {
    const cb = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.2, 4.0), M.yellow); cb.position.x = x; spreader.add(cb);
  }
  g.add(spreader);
  const slings = [];
  for (let i = 0; i < 6; i++) {
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1, 6), M.sling);
    g.add(s); slings.push(s);
  }
  const up = new THREE.Vector3(0, 1, 0);
  function setSeg(mesh, a, b) {
    const d = b.clone().sub(a);
    mesh.position.copy(a).addScaledVector(d, 0.5);
    mesh.scale.set(1, Math.max(0.001, d.length()), 1);
    mesh.quaternion.setFromUnitVectors(up, d.normalize());
  }
  return {
    group: g,
    /** x/z van de kraan, hoogte juk, en ophangpunten (wereld). attach=null -> geen stroppen. */
    update(cx, cz, spreaderY, attach, slack = 0) {
      bridge.position.x = cx;
      trolley.position.z = cz;
      spreader.position.set(cx, spreaderY, cz);
      const top = new THREE.Vector3(cx, 10.1, cz);
      const bl = new THREE.Vector3(cx, spreaderY + 1.4, cz);
      block.position.copy(bl);
      setSeg(rope, top, bl.clone().add(new THREE.Vector3(0, 0.2, 0)));
      // twee stroppen juk -> haak
      setSeg(slings[4], new THREE.Vector3(cx - 4.2, spreaderY, cz), bl.clone().add(new THREE.Vector3(0, -0.4, 0)));
      setSeg(slings[5], new THREE.Vector3(cx + 4.2, spreaderY, cz), bl.clone().add(new THREE.Vector3(0, -0.4, 0)));
      for (let i = 0; i < 4; i++) {
        const s = slings[i];
        if (!attach) { s.visible = false; continue; }
        s.visible = true;
        const p = attach[i];
        const a = new THREE.Vector3(cx + (i < 2 ? -4.2 : 4.2), spreaderY, cz + (i % 2 ? -1.9 : 1.9));
        const b = p.clone();
        if (slack > 0) b.y += 0; // stroppen hangen door
        setSeg(s, a, b);
      }
    },
  };
}
