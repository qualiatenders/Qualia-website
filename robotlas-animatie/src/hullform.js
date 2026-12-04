// Rompvorm: aluminium planerende romp met harde knik (chine), 14,00 m.
// Coördinaten in het romp-assenstelsel (meters):
//   x = langs, 0 = spiegel (achter), 14 = voorsteven
//   y = omhoog, 0 = onderkant kiel achterschip
//   z = dwars, + = stuurboord
export const L = 14.0;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Halve breedte op de gangboordlijn (sheer). */
export function halfBeam(x) {
  if (x <= 8.5) return 2.52;
  const u = clamp((x - 8.5) / 5.5, 0, 1);
  return 2.52 * Math.pow(1 - Math.pow(u, 2.4), 0.55); // volle, ronde boeg
}
/** Halve breedte op de knik (chine). */
export function chineHalf(x) {
  if (x <= 8.5) return 2.3;
  const u = clamp((x - 8.5) / 5.0, 0, 1);
  return 2.3 * Math.pow(1 - Math.pow(u, 2.4), 0.6);
}
/** Hoogte onderkant kiel. */
export function keelY(x) {
  if (x <= 10.5) return 0;
  const u = clamp((x - 10.5) / 3.5, 0, 1);
  return 1.9 * u * u;
}
/** Hoogte gangboord. */
export function sheerY(x) {
  return 1.95 + 0.35 * Math.pow(clamp(x / L, 0, 1), 2.5);
}
/** Kimhoek (deadrise) in radialen: 14° achter, oplopend naar 34° voor. */
export function deadrise(x) {
  const u = clamp((x - 5) / 8.5, 0, 1);
  return ((14 + 20 * u * u) * Math.PI) / 180;
}
export function chineY(x) {
  return keelY(x) + chineHalf(x) * Math.tan(deadrise(x));
}
/** Doorsnede (stuurboordzijde): kiel, knik, gangboord als [z, y]. */
export function section(x) {
  return {
    K: [0, keelY(x)],
    C: [chineHalf(x), chineY(x)],
    S: [halfBeam(x), sheerY(x)],
  };
}
/** Punt op de huid. part: 'bottom' (s: 0 = kiel, 1 = knik) of 'side' (0 = knik, 1 = gangboord). */
export function hullPoint(x, part, s, side = 1) {
  const { K, C, S } = section(x);
  const a = part === 'bottom' ? K : C;
  const b = part === 'bottom' ? C : S;
  return [x, a[1] + (b[1] - a[1]) * s, side * (a[0] + (b[0] - a[0]) * s)];
}
/** Binnenwaartse normaal van een huiddeel in het dwarsvlak [nz, ny] voor stuurboord. */
export function inwardNormal(x, part) {
  const { K, C, S } = section(x);
  const a = part === 'bottom' ? K : C;
  const b = part === 'bottom' ? C : S;
  const sz = b[0] - a[0], sy = b[1] - a[1];
  const l = Math.hypot(sz, sy) || 1;
  return [-sy / l, sz / l];
}

// Constructie-indeling
export const FRAME_SPACING = 0.6;
export const STATIONS = [];
for (let i = 1; i <= 22; i++) STATIONS.push(+(i * FRAME_SPACING).toFixed(2));
export const BULKHEADS = [1.2, 12.0];

// Open romp: alleen een smal gangboord (0,9 m) en een klein voordek in de punt
export const OPENING = { xa: 1.2, xf: 12.0, side: 0.9, r: 0.3 };
/** Halve breedte van de dekopening op langspositie x (0 buiten de opening). */
export function openingHalf(x) {
  const { xa, xf, side } = OPENING;
  if (x < xa || x > xf) return 0;
  return halfBeam(x) - side;
}
// Voorbank dwarsscheeps in de punt, tegen het voorschot (achterkant voordek)
export const BENCH = { x0: 11.43, x1: 11.99, top: 1.62 };
/** Omtrek van de dekopening als polygoon [x, z] (tegen de klok in, van bovenaf gezien). */
export function openingOutline(n = 40) {
  const { xa, xf, r } = OPENING;
  const pts = [];
  const arc = (cx, cz, a0, a1) => { for (let i = 0; i <= 8; i++) { const a = a0 + (a1 - a0) * (i / 8); pts.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]); } };
  // stuurboordzijde van achter naar voor
  arc(xa + r, openingHalf(xa + r) - r, Math.PI, Math.PI / 2);
  for (let i = 1; i < n; i++) { const x = xa + r + (xf - xa - 2 * r) * (i / n); pts.push([x, openingHalf(x)]); }
  arc(xf - r, openingHalf(xf - r) - r, Math.PI / 2, 0);
  arc(xf - r, -openingHalf(xf - r) + r, 0, -Math.PI / 2);
  for (let i = n - 1; i > 0; i--) { const x = xa + r + (xf - xa - 2 * r) * (i / n); pts.push([x, -openingHalf(x)]); }
  arc(xa + r, -openingHalf(xa + r) + r, -Math.PI / 2, -Math.PI);
  return pts;
}
export const isBulkhead = (x) => BULKHEADS.some((b) => Math.abs(b - x) < 1e-6);
export const PLATE_T = 0.008; // spantdikte (visueel)

/** Bovenkant wrang (floor) bij een spant. */
export function floorTop(x) {
  const { C, S } = section(x);
  return Math.min(C[1] + 0.1, S[1] - 0.35);
}
