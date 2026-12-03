// Retro filters (palette post pass, sprite flicker): pure, Node-tested. No sim state is ever written.
import { BAYER4 } from "./retrofx.js";
import { T } from "./sim.js";

const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255);
export const CGA = ["#000000", "#55ffff", "#ff55ff", "#ffffff"].map(hex);
export const EGA = ["#000000", "#0000aa", "#00aa00", "#00aaaa", "#aa0000", "#aa00aa", "#aa5500", "#aaaaaa",
  "#555555", "#5555ff", "#55ff55", "#55ffff", "#ff5555", "#ff55ff", "#ffff55", "#ffffff"].map(hex);
export const VGA_LEVELS = [7, 7, 3];
export const PAL_NAMES = { cga: "CGA", ega: "EGA", vga: "VGA" };
// gain lifts dark game colours before CGA's 4-colour mapping; spread is the dither amplitude per channel.
export const PALS = {
  cga: { mode: 1, colors: CGA, gain: 1.35, spread: [0.55, 0.55, 0.55] },
  ega: { mode: 1, colors: EGA, gain: 1.1, spread: [0.3, 0.3, 0.3] },
  vga: { mode: 2, colors: [], gain: 1, spread: VGA_LEVELS.map((l) => 1 / l) },
};
export const LINES = 240;
const WT = [0.3, 0.59, 0.11];

// Mirror of the GLSL palMap below: (x, y) are dither-cell coordinates.
export function mapColor(k, r, g, b, x, y, out = [0, 0, 0]) {
  const p = PALS[k], d = (BAYER4[(y & 3) * 4 + (x & 3)] + 0.5) / 16 - 0.5;
  const c = [r, g, b].map((v, i) => Math.min(1, Math.max(0, v * p.gain + d * p.spread[i])));
  if (p.mode === 2) {
    for (let i = 0; i < 3; i++) out[i] = Math.floor(c[i] * VGA_LEVELS[i] + 0.5) / VGA_LEVELS[i];
    return out;
  }
  let best = 0, bd = Infinity;
  p.colors.forEach((e, j) => {
    const dd = WT[0] * (c[0] - e[0]) ** 2 + WT[1] * (c[1] - e[1]) ** 2 + WT[2] * (c[2] - e[2]) ** 2;
    if (dd < bd) { bd = dd; best = j; }
  });
  for (let i = 0; i < 3; i++) out[i] = p.colors[best][i];
  return out;
}

export function palUniforms(k) {
  const p = PALS[k], cols = new Float32Array(48);
  p.colors.forEach((c, i) => cols.set(c, i * 3));
  return { cols, n: p.colors.length, mode: p.mode, gain: p.gain, spread: p.spread, bayer: Float32Array.from(BAYER4) };
}

// GLSL ES 1.00 and 3.00 compatible (constant loop bound); `cell` is the dither-cell coordinate.
export const PAL_GLSL = `
uniform vec3 palC[16]; uniform float palN, palMode, palGain; uniform vec3 palSpread; uniform float palBayer[16];
vec3 palMap(vec3 c, vec2 cell) {
  vec2 q = mod(floor(cell), 4.0);
  float d = 0.0;
  for (int i = 0; i < 16; i++) if (float(i) == q.y * 4.0 + q.x) d = palBayer[i];
  c = clamp(c * palGain + ((d + 0.5) / 16.0 - 0.5) * palSpread, 0.0, 1.0);
  if (palMode > 1.5) return floor(c * vec3(7.0, 7.0, 3.0) + 0.5) / vec3(7.0, 7.0, 3.0);
  vec3 best = palC[0]; float bd = 1e9;
  for (int i = 0; i < 16; i++) {
    if (float(i) >= palN) break;
    vec3 e = c - palC[i]; float dd = dot(e * e, vec3(0.3, 0.59, 0.11));
    if (dd < bd) { bd = dd; best = palC[i]; }
  }
  return best;
}`;

export const FLICKER_N = 4, FLICKER_SAFE = 30;
const MAXS = 256;

// One per renderer: each counts only the frames it really draws, so a throttled renderer cannot lock onto one parity.
export function createFlicker() {
  const p = new Uint8Array(32), b = new Uint8Array(MAXS), i = new Uint8Array(MAXS);
  const kind = new Uint8Array(MAXS), idx = new Uint16Array(MAXS), row = new Int8Array(MAXS), safe = new Uint8Array(MAXS), cnt = new Uint8Array(32);
  const mask = { p, b, i };
  let frame = 0;
  // Returns the mask (1 = skip this frame) or null when nothing is hidden.
  function step(g, on) {
    const s = g?.s;
    if (!on || !s?.players) return null;
    frame++;
    p.fill(0); b.fill(0); i.fill(0);
    if (frame & 1) return mask;
    const hum = s.cfg?.humans ?? s.players.length;
    let n = 0;
    const add = (k, j, y, sf) => { if (n < MAXS && y >= 0 && y < 32) { kind[n] = k; idx[n] = j; row[n] = y; safe[n] = sf ? 1 : 0; n++; } };
    s.players.forEach((q, j) => { if (q.alive && !q.dormant) add(0, j, Math.floor(q.y / T), g.me >= 0 ? j === g.me : j < hum); });
    s.bombs.forEach((q, j) => add(1, j, q.y, q.t <= FLICKER_SAFE));
    s.items.forEach((q, j) => add(2, j, q.y, false));
    cnt.fill(0);
    for (let k = 0; k < n; k++) cnt[row[k]]++;
    const rot = frame >> 1;
    for (let y = 0; y < 32; y++) {
      if (cnt[y] <= FLICKER_N) continue;
      let u = 0;
      for (let k = 0; k < n; k++) if (row[k] === y && !safe[k]) u++;
      const hide = Math.min(u, cnt[y] - FLICKER_N);
      if (!hide) continue;
      const from = rot % u;
      let at = 0;
      for (let k = 0; k < n; k++) {
        if (row[k] !== y || safe[k]) continue;
        if ((at - from + u) % u < hide) (kind[k] === 0 ? p : kind[k] === 1 ? b : i)[idx[k]] = 1;
        at++;
      }
    }
    return mask;
  }
  return { step, get frame() { return frame; } };
}
