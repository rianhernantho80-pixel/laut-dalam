// "Apa yang tersembunyi di dasar lautan terdalam?" — timed to voice.mp3 (64.37 s, 30 fps, 1931 frames).
// Sentence starts (s): 0 | 4.77 | 6.37 | 10.44 "seribu meter" | 12.30 | 15.07 "gelap gulita" | 17.33 "kehidupan" | 20.54 "ikan aneh" | 24.25 "transparan" |
// 26.09 "planet lain" | 31.18 "Palung Mariana" | 33.75 | 36.59 "11 km" | 39.31 "Everest" | 42.24 "tenggelam" | ~43.9 "tekanan" | 47.45 "Anehnya" |
// 52.78 | 54.43 "belum dijelajahi" | 59.74 "Artinya" | 60.73 "rahasia" ... 64.14
import { camFromKeys, M, ramp, clamp, lerp } from './motion.js';
export const FPS = 30, TOTAL = 1931, DECK = 0;
export const SHOTS = [
  { id: 'hook', a: 0, b: 142, dof: 0, ext: 20 },
  { id: 'descend', a: 143, b: 451, dof: 0, ext: 20 },
  { id: 'dark', a: 452, b: 518, dof: 6, ext: 20 },
  { id: 'plank', a: 519, b: 615, dof: 6, ext: 20 },
  { id: 'angler', a: 616, b: 726, dof: 9, ext: 20 },
  { id: 'jelly', a: 727, b: 781, dof: 9, ext: 20 },
  { id: 'dumbo', a: 782, b: 934, dof: 9, ext: 20 },
  { id: 'mar1', a: 935, b: 1011, dof: 0, ext: 150, region: 'B' },
  { id: 'mar2', a: 1012, b: 1096, dof: 0, ext: 150, region: 'B' },
  { id: 'depth', a: 1097, b: 1178, dof: 0, ext: 150, region: 'B' },
  { id: 'drop', a: 1179, b: 1266, dof: 0, ext: 150, region: 'B' },
  { id: 'summit', a: 1267, b: 1318, dof: 0, ext: 150, region: 'B' },
  { id: 'pressure', a: 1319, b: 1422, dof: 10, ext: 20 },
  { id: 'floor', a: 1423, b: 1582, dof: 8, ext: 20 },
  { id: 'pull', a: 1583, b: 1791, dof: 0, ext: 20 },
  { id: 'wait', a: 1792, b: 1821, dof: 4, ext: 20 },
  { id: 'eyes', a: 1822, b: 1930, dof: 4, ext: 20 },
];
export const shotAt = (f) => SHOTS.find((s) => f >= s.a && f <= s.b) || SHOTS[SHOTS.length - 1];
export const smooth = M.smooth;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const FLOOR = -10935, BX = 20000;

// ---------- lights: depth-blended presets ----------
const mk = (o) => ({ az: 140, el: 80, sunDisc: '#000000', sunSize: 0, gain: '#ffffff', lift: '#000000', glint: '#effaff', waterDeep: '#2c6c8c', waterShal: '#5aaec4', vig: 0.26, shadowExt: 20, sat: 1.1, ...o });
const PRE = {
  surf: mk({ sky: '#7fd8e8', ground: '#1f6f88', hemi: 1.3, sun: '#fff4d8', sunI: 2.6, fog: '#35b3cc', fogNear: 6, fogFar: 170, skyTop: '#2a9fc4', skyHor: '#7fe0e8', sat: 1.15, gain: '#f2ffff', vig: 0.2 }),
  shallow: mk({ sky: '#2b88b0', ground: '#103a58', hemi: 1.0, sun: '#cfeaff', sunI: 1.5, fog: '#1a6f98', fogNear: 4, fogFar: 95, skyTop: '#145f8c', skyHor: '#2b88b0', sat: 1.1 }),
  mid: mk({ sky: '#13457a', ground: '#071c34', hemi: 0.6, sun: '#8fb8ff', sunI: 0.5, fog: '#0a355e', fogNear: 3, fogFar: 60, skyTop: '#07294d', skyHor: '#0b3a68', sat: 1.08 }),
  dusk: mk({ sky: '#0b2347', ground: '#040e1c', hemi: 0.34, sun: '#5f7fc0', sunI: 0.12, fog: '#04152c', fogNear: 2.5, fogFar: 42, skyTop: '#030f22', skyHor: '#05182f', sat: 1.05, vig: 0.32 }),
  dark: mk({ sky: '#0a1a38', ground: '#030812', hemi: 0.5, sun: '#000000', sunI: 0, fog: '#010510', fogNear: 2, fogFar: 32, skyTop: '#010610', skyHor: '#010612', sat: 1.05, gain: '#eaf2ff', vig: 0.4 }),
  abyss: mk({ sky: '#0a1630', ground: '#02060e', hemi: 0.42, sun: '#000000', sunI: 0, fog: '#000308', fogNear: 2, fogFar: 28, skyTop: '#000206', skyHor: '#000308', sat: 1.05, gain: '#e6eeff', vig: 0.45 }),
  trench: mk({ az: 90, el: 72, sky: '#3a86b8', ground: '#16304a', hemi: 1.15, sun: '#dff6ff', sunI: 1.5, fog: '#0b5a8c', fogNear: 120, fogFar: 1100, skyTop: '#0a4f80', skyHor: '#1b78a8', sat: 1.15, gain: '#eaf6ff', vig: 0.3, shadowExt: 150 }),
};
export const LIGHTS = PRE;
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mixC = (a, b, t) => { const A = hex(a), B = hex(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
const blend = (A, B, t) => { const o = {}; for (const k in A) o[k] = typeof A[k] === 'number' ? A[k] + (B[k] - A[k]) * t : (typeof A[k] === 'string' && A[k][0] === '#' ? mixC(A[k], B[k], t) : A[k]); return o; };
const STOPS = [[0, 'surf'], [120, 'shallow'], [450, 'mid'], [800, 'dusk'], [1000, 'dark']];
const lightAtDepth = (d) => { for (let i = 0; i < STOPS.length - 1; i++) { const [a, pa] = STOPS[i], [b, pb] = STOPS[i + 1]; if (d <= b) return blend(PRE[pa], PRE[pb], clamp((d - a) / (b - a))); } return PRE.dark; };
export const lightFor = (S, f) => {
  let L;
  if (S.region === 'B') L = PRE.trench;
  else if (f >= 1319) L = PRE.abyss;
  else L = lightAtDepth(depthAt(f));
  L = { ...L, shadowExt: S.ext };
  if (f > 1915) L.gain = mixC(L.gain, '#000000', clamp((f - 1915) / 14));
  return L;
};

// ---------- the submersible ----------
const keyed = (pts, f) => { for (let i = 0; i < pts.length - 1; i++) { const [a, va] = pts[i], [b, vb] = pts[i + 1]; if (f <= b) return lerp(va, vb, clamp((f - a) / (b - a))); } return pts[pts.length - 1][1]; };
const DEP = [[0, 7], [60, 30], [143, 150], [230, 520], [313, 900], [340, 1000], [420, 1090], [452, 1100]];
export const depthAt = (f) => (f <= 452 ? keyed(DEP, f) : 1100);
export const subAt = (f) => {
  if (f <= 452) return { x: 0, y: -depthAt(f), z: 0, pitch: -0.2 * (1 - smooth(ramp(f, 400, 452))), yaw: 0 };
  if (f < 1319) return { x: (f - 452) * 0.006, y: -1100 + Math.sin(f * 0.03) * 0.15, z: 0, pitch: 0.02 * Math.sin(f * 0.05), yaw: 0 };
  const x = f < 1423 ? 0 : f < 1583 ? (f - 1423) * 0.053 : 8.5 + (f - 1583) * 0.012;
  return { x, y: FLOOR + 4.0 + Math.sin(f * 0.03) * 0.12, z: 0, pitch: 0.012 * Math.sin(f * 0.04), yaw: 0 };
};
const sp = (f) => { const s = subAt(f); return [s.x, s.y, s.z]; };
const rel = (f, off, look, fov, extra = {}) => ({ f, pos: add3(sp(f), off), look: add3(sp(f), look), fov, ...extra });

// ---------- creatures ----------
const anglerAt = (f) => { const p = ramp(f, 616, 726), s = sp(f); return [s[0] + 15 - 12 * p, s[1] - 2.2 + Math.sin(f * 0.07) * 0.3, 5 - 6.5 * p]; };
const jellyAt = (f) => { const s = sp(f); return [s[0] + 7, s[1] - 2.2 + (f - 727) * 0.012, -2.2]; };
const dumboAt = (f) => { const p = ramp(f, 780, 930), s = sp(f); return [s[0] + 17 - 14 * p, s[1] - 0.2 + Math.sin(f * 0.05) * 0.4, -1.5 + 0.5 * p]; };
const crAt = (f) => {
  const o = {}, sx = subAt(f);
  if (f >= 612 && f <= 750) { const a = anglerAt(f); o.angler = { x: a[0], y: a[1], z: a[2], ry: Math.PI + 0.25, s: 1.1, glow: smooth(ramp(f, 622, 650)) }; }
  if (f >= 722 && f <= 800) { const j = jellyAt(f); o.jelly = { x: j[0], y: j[1], z: j[2], s: 1.8, glow: 1, ph: 0 }; }
  if (f >= 776 && f <= 934) { const d = dumboAt(f); o.dumbo = { x: d[0], y: d[1], z: d[2], ry: Math.PI, s: 1.7 }; }
  if (f >= 1423 && f <= 1791) {
    o.snail1 = { x: 15, y: FLOOR + 0.75, z: -1.4, ry: 0.35, s: 1.1 };
    o.snail2 = { x: 19.5, y: FLOOR + 0.9, z: 1.3, ry: Math.PI * 0.8, s: 1.2 };
    o.cuke = { x: 13, y: FLOOR + 0.45, z: 2.3, ry: -0.3, s: 1.0 };
  }
  if (f >= 1860) o.eyes = { x: sx.x + 78, y: FLOOR + 20, z: 5, ry: Math.PI, open: smooth(ramp(f, 1892, 1920)) };
  return o;
};

// ---------- world state ----------
const fmt = (n) => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
export const worldAt = (f) => {
  const S = shotAt(f), region = S.region || 'A', d = depthAt(f);
  const w = {
    region, sub: subAt(f), lamp: f < 395 ? 0 : smooth(ramp(f, 395, 420)),
    surf: region === 'A' && f < 452 && d < 700, rays: region === 'A' && f < 452 ? clamp(1 - d / 450) : 0,
    snow: region === 'A' ? lerp(0.3, 0.85, clamp(d / 300)) : 0,
    glow: { n: region === 'A' && f >= 519 && f < 1319 ? Math.min(420, ramp(f, 519, 600) * 420) : region === 'A' && f >= 1583 ? 140 : 0, a: 0.9 },
    floor: region === 'A' && f >= 1319, cr: region === 'A' ? crAt(f) : {}, cup: null, everestY: -110 + 130 * (1 - M.easeOut(ramp(f, 1186, 1256))), gap: f >= 1267 && f < 1319, helmet: null, hud: null,
  };
  if (f >= 1319 && f <= 1422) w.cup = { x: 4.8, y: FLOOR + 3.4, z: 0.3, k: 1 - 0.6 * smooth(ramp(f, 1340, 1395)) };
  // HUD
  const fade = (a) => clamp((f - a) / 10);
  if (f >= 150 && f < 520 && region === 'A') w.hud = { big: fmt(d) + ' m', small: 'Kedalaman', a: fade(150) };
  else if (S.id === 'depth') w.hud = { big: fmt(10935 * M.easeOut(ramp(f, 1104, 1168))) + ' m', small: 'Palung Mariana', a: fade(1100) };
  else if (S.id === 'drop') w.hud = { big: '8.849 m', small: 'Gunung Everest', a: fade(1179) };
  else if (S.id === 'summit') w.hud = { big: '≈ 2.100 m', small: 'di bawah permukaan laut', col: '#ffe36a', a: fade(1267) };
  else if (S.id === 'pressure') { const k = M.easeOut(ramp(f, 1328, 1400)); w.hud = { big: '×' + fmt(1 + 999 * k), small: 'tekanan di permukaan', col: k > 0.9 ? '#ff7a6a' : '#ffffff', a: fade(1319) }; }
  return w;
};

// ---------- cameras ----------
const CAMS = {
  hook: [rel(0, [0, -9, 9], [0, 12, 0], 52), rel(142, [5, 2, 10], [0, 0, 0], 42)],
  descend: [rel(143, [5, 2, 10], [0, 0, 0], 42), rel(300, [-2, 1.5, 8], [0.5, -0.3, 0], 38), rel(451, [-6, 1.2, 6.5], [1, -0.2, 0], 36)],
  dark: [rel(452, [-5.5, 1.4, 6], [3, -0.3, 0], 36), rel(518, [-3.8, 0.9, 4.6], [3.4, -0.5, 0], 32)],
  plank: [rel(519, [-3.2, 0.6, 4.4], [5, -0.4, 0], 34), rel(615, [0.5, 0.3, 3.5], [8, 0, -1], 34)],
  angler: [
    { f: 616, pos: add3(sp(616), [-1, 0.6, -6]), look: anglerAt(616), fov: 36 },
    { f: 670, pos: add3(sp(670), [2.5, 0.5, -6.5]), look: anglerAt(670), fov: 36 },
    { f: 726, pos: add3(sp(726), [5.5, 0.4, -5.4]), look: anglerAt(726), fov: 36 },
  ],
  jelly: [
    { f: 727, pos: add3(sp(727), [1.5, 0.3, -5.8]), look: jellyAt(727), fov: 36 },
    { f: 781, pos: add3(sp(781), [3.5, 0.8, -5.2]), look: add3(jellyAt(781), [0, 0.3, 0]), fov: 34 },
  ],
  dumbo: [
    { f: 782, pos: add3(sp(782), [8, 0.2, -5.5]), look: dumboAt(782), fov: 36 },
    { f: 860, pos: add3(sp(860), [7, 0, -5.2]), look: dumboAt(860), fov: 36 },
    { f: 934, pos: add3(sp(934), [2.5, -0.3, -4.8]), look: dumboAt(934), fov: 34 },
  ],
  mar1: [
    { f: 935, pos: [BX - 320, -26, 760], look: [BX - 60, -62, 260], fov: 46 },
    { f: 1011, pos: [BX - 190, -24, 520], look: [BX, -70, 180], fov: 46 },
  ],
  mar2: [
    { f: 1012, pos: [BX - 220, -38, 330], look: [BX, -85, 90], fov: 48 },
    { f: 1096, pos: [BX - 60, -96, 230], look: [BX, -105, -60], fov: 48 },
  ],
  depth: [
    { f: 1097, pos: [BX + 34, -103, 140], look: [BX - 4, -30, 30], fov: 54 },
    { f: 1178, pos: [BX + 28, -103, 120], look: [BX, -12, 10], fov: 54 },
  ],
  drop: [
    { f: 1179, pos: [BX + 14, -55, 200], look: [BX, -55, 0], fov: 52 },
    { f: 1266, pos: [BX + 10, -55, 188], look: [BX, -55, 0], fov: 52 },
  ],
  summit: [
    { f: 1267, pos: [BX + 8, -50, 170], look: [BX, -35, 0], fov: 46 },
    { f: 1318, pos: [BX + 4, -42, 140], look: [BX, -28, 0], fov: 42 },
  ],
  pressure: [
    { f: 1319, pos: [3.3, FLOOR + 3.9, 3.4], look: [4.8, FLOOR + 3.4, 0.3], fov: 34 },
    { f: 1422, pos: [3.0, FLOOR + 3.6, 2.6], look: [4.8, FLOOR + 3.4, 0.3], fov: 28 },
  ],
  floor: [rel(1423, [-2.8, 1.0, 4.6], [8, -1.6, -0.5], 40), rel(1582, [-1.5, 0.8, 3.8], [9, -1.7, 0], 36)],
  pull: [rel(1583, [-1.5, 0.8, 3.8], [9, -1.7, 0], 36), rel(1650, [-6, 2.5, 9], [2, -1, 0], 40), rel(1791, [-28, 26, 42], [3, -2, 0], 44)],
  wait: [rel(1792, [-28, 26, 42], [3, -2, 0], 44), rel(1821, [-24, 22, 36], [3, -2, 0], 42)],
  eyes: [rel(1822, [-14, 7, 12], [40, 10, 0], 40), rel(1930, [-6, 3, 6], [44, 14, 2], 30, { roll: 1.5 })],
};
const KICKS = [{ f: 1340, a: 0.03 }, { f: 1356, a: 0.04 }, { f: 1374, a: 0.05 }, { f: 1392, a: 0.08 }, { f: 1895, a: 0.05 }];
export const camAt = (f) => {
  const S = shotAt(f), c = camFromKeys(CAMS[S.id], f, { kicks: KICKS });
  const flash = (a, d, k) => (f >= a && f < a + d ? (1 - (f - a) / d) * k : 0);
  c.flash = Math.max(flash(935, 6, 0.5), flash(1319, 5, 0.35), flash(1423, 5, 0.3));
  c.shadowAt = S.region === 'B' ? [BX, -60, 0] : sp(f);
  return c;
};
export const dofAt = (f) => { const S = shotAt(f), C = camAt(f); return { focus: dist(C.pos, C.look), cinf: S.dof, near: 1 }; };
export const actorsAt = () => [];
export const fxAt = () => [];
