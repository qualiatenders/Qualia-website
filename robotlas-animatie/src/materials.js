import * as THREE from 'three';

function noiseCanvas(size, base, amp, streak = 0, seed = 1) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const rows = new Float32Array(size);
  for (let y = 0; y < size; y++) rows[y] = rnd();
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let v = base + (rnd() - 0.5) * amp + (rows[y] - 0.5) * streak;
      v = Math.max(0, Math.min(255, v));
      const i = (y * size + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

function concreteCanvas() {
  const size = 1024;
  const c = noiseCanvas(size, 118, 22, 0, 7);
  const g = c.getContext('2d');
  // vlekken
  let s = 3;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 260; i++) {
    { const v = rnd() > 0.5 ? 80 : 175; g.fillStyle = `rgba(${v},${v - 2},${v - 5},${0.03 + rnd() * 0.05})`; }
    g.beginPath();
    g.arc(rnd() * size, rnd() * size, 10 + rnd() * 90, 0, Math.PI * 2);
    g.fill();
  }
  // zaagsneden (dilatatievoegen)
  g.strokeStyle = 'rgba(40,40,40,0.55)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(0, 1); g.lineTo(size, 1);
  g.moveTo(1, 0); g.lineTo(1, size);
  g.stroke();
  return c;
}

export function makeMaterials(renderer) {
  const aniso = renderer.capabilities.getMaxAnisotropy();

  const brushed = new THREE.CanvasTexture(noiseCanvas(512, 140, 16, 34, 11));
  brushed.wrapS = brushed.wrapT = THREE.RepeatWrapping;
  brushed.repeat.set(3, 0.5);
  brushed.anisotropy = aniso;

  const rvsBrushed = new THREE.CanvasTexture(noiseCanvas(512, 120, 10, 40, 23));
  rvsBrushed.wrapS = rvsBrushed.wrapT = THREE.RepeatWrapping;
  rvsBrushed.repeat.set(2, 0.4);
  rvsBrushed.anisotropy = aniso;

  const concrete = new THREE.CanvasTexture(concreteCanvas());
  concrete.wrapS = concrete.wrapT = THREE.RepeatWrapping;
  concrete.repeat.set(10, 10);
  concrete.colorSpace = THREE.SRGBColorSpace;
  concrete.anisotropy = aniso;

  const m = {
    alu: new THREE.MeshStandardMaterial({
      color: 0xc6cacf, metalness: 1.0, roughness: 0.72, roughnessMap: brushed,
      side: THREE.DoubleSide, envMapIntensity: 1.0,
    }),
    aluInner: new THREE.MeshStandardMaterial({
      color: 0xb9bdc2, metalness: 1.0, roughness: 0.8, roughnessMap: brushed,
      side: THREE.DoubleSide,
    }),
    aluFrame: new THREE.MeshStandardMaterial({
      color: 0xd0d3d7, metalness: 1.0, roughness: 0.66, roughnessMap: brushed,
      side: THREE.DoubleSide,
    }),
    weldDone: new THREE.MeshStandardMaterial({ color: 0xe9eaec, metalness: 0.6, roughness: 0.55 }),
    weldSoot: new THREE.MeshStandardMaterial({ color: 0x5c5f63, metalness: 0.3, roughness: 0.9, transparent: true, opacity: 0.35, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x2b2f34, metalness: 0.45, roughness: 0.52 }),
    // RVS (geborsteld roestvast staal) voor het robotframe en portaal
    rvs: new THREE.MeshStandardMaterial({ color: 0x9da2a7, metalness: 1.0, roughness: 0.5, roughnessMap: rvsBrushed, envMapIntensity: 0.85 }),
    rvsDark: new THREE.MeshStandardMaterial({ color: 0x7c8187, metalness: 1.0, roughness: 0.55, roughnessMap: rvsBrushed, envMapIntensity: 0.85 }),
    steelDark: new THREE.MeshStandardMaterial({ color: 0x1b1d20, metalness: 0.5, roughness: 0.5 }),
    rail: new THREE.MeshStandardMaterial({ color: 0xaeb2b8, metalness: 1.0, roughness: 0.42 }),
    zinc: new THREE.MeshStandardMaterial({ color: 0x9da2a8, metalness: 1.0, roughness: 0.32 }),
    insul: new THREE.MeshStandardMaterial({ color: 0xd9a400, metalness: 0.0, roughness: 0.6 }),
    robot: new THREE.MeshStandardMaterial({ color: 0xe6e7e8, metalness: 0.1, roughness: 0.38 }),
    robotDark: new THREE.MeshStandardMaterial({ color: 0x2a2c30, metalness: 0.3, roughness: 0.45 }),
    cable: new THREE.MeshStandardMaterial({ color: 0x151618, metalness: 0.0, roughness: 0.7 }),
    accent: new THREE.MeshStandardMaterial({ color: 0x1f6fb2, metalness: 0.2, roughness: 0.45 }),
    copper: new THREE.MeshStandardMaterial({ color: 0xb87333, metalness: 1.0, roughness: 0.3 }),
    concrete: new THREE.MeshStandardMaterial({ map: concrete, color: 0xb9b6b0, metalness: 0.0, roughness: 0.82 }),
    wall: new THREE.MeshStandardMaterial({ color: 0x7d848c, metalness: 0.1, roughness: 0.85 }),
    wallDark: new THREE.MeshStandardMaterial({ color: 0x3c4148, metalness: 0.2, roughness: 0.7 }),
    column: new THREE.MeshStandardMaterial({ color: 0x47505a, metalness: 0.4, roughness: 0.55 }),
    yellow: new THREE.MeshStandardMaterial({ color: 0xe3b11a, metalness: 0.2, roughness: 0.5 }),
    lamp: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff6e8).multiplyScalar(3) }),
    sling: new THREE.MeshStandardMaterial({ color: 0x3a6bd1, roughness: 0.8 }),
    rope: new THREE.MeshStandardMaterial({ color: 0x6b6f74, metalness: 0.8, roughness: 0.4 }),
    dim: new THREE.LineBasicMaterial({ color: 0xffffff }),
  };
  return m;
}
