// Rompvorm: aluminium planerende romp met harde knik (chine), 14,00 m.
// Coördinaten in het romp-assenstelsel (meters):
//   x = langs, 0 = spiegel (achter), 14 = voorsteven
//   y = omhoog, 0 = onderkant kiel achterschip
//   z = dwars, + = stuurboord
export const L = 14.0;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Halve breedte op de gangboordlijn (sheer). */
export function halfBeam(x) {
  if (x <= 7) return 2.1;
  const u = clamp((x - 7) / 7, 0, 1);
  return 2.1 * Math.pow(1 - Math.pow(u, 1.6), 0.85);
}
/** Halve breedte op de knik (chine). */
export function chineHalf(x) {
  if (x <= 7) return 1.92;
  const u = clamp((x - 7) / 6.5, 0, 1);
  return 1.92 * (1 - Math.pow(u, 1.8));
}
/** Hoogte onderkant kiel. */
export function keelY(x) {
  if (x <= 9.5) return 0;
  const u = clamp((x - 9.5) / 4.5, 0, 1);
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
export const BULKHEADS = [3.0, 7.2, 10.8];
export const isBulkhead = (x) => BULKHEADS.some((b) => Math.abs(b - x) < 1e-6);
export const PLATE_T = 0.008; // spantdikte (visueel)

/** Bovenkant wrang (floor) bij een spant. */
export function floorTop(x) {
  const { C, S } = section(x);
  return Math.min(C[1] + 0.1, S[1] - 0.35);
}
