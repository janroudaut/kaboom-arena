// No three.js import: Node tests this file.

export const DISCLAIMER = "Parody. Not affiliated with Sony.";
export const LOOK_NAMES = { ps2: "Fony PS2", ps3: "PS3 (Pain Station)" };

export const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export const ditherAt = (x, y) => (BAYER4[(y & 3) * 4 + (x & 3)] + 0.5) / 16 - 0.5;

export const quantize5 = (v, d = 0) => Math.min(31, Math.max(0, Math.floor(v * 31 + 0.5 + d))) / 31;

export const PS2_H = 240;
export function lowRes(w, h) {
  const hh = Math.min(PS2_H, Math.max(1, h));
  return { w: Math.max(1, Math.round((hh * w) / Math.max(1, h))), h: hh, ratio: hh / Math.max(1, h) };
}

export const snapGrid = (res) => [res.w / 4, res.h / 4];
export const snapNdc = (v, half) => Math.floor(v * half + 0.5) / half;

// Mirrored in renderretro.js LOOK_SHADER: keep both in sync.
export const GRADE_GAIN = [1.02, 1.0, 0.72], GRADE_LIFT = [0.03, 0.04, 0.0];
export function gradeChannel(x, c) {
  const v = Math.min(1, Math.max(0, x));
  const s = v * v * (3 - 2 * v);
  return Math.min(1, GRADE_LIFT[c] + s * GRADE_GAIN[c] * (1 - GRADE_LIFT[c]));
}

export const hdPasses = (level) => ({ dof: level >= 3, blur: level >= 2, bloom: level >= 1 });

// dir = (sin yaw, -cos yaw) on (x, z), matching raycast.js FACES.
export const CHASE = { dist: 3.3, height: 3.9, ahead: 1.6, fov: 58, far: 13 };
export const CHASE_TALL = { dist: 4.3, height: 5.4, ahead: 2, fov: 58, far: 14 };
export const yawOf = (face) => (face & 3) * (Math.PI / 2);
export const angDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
export function easeYaw(cur, target, dt, still, rate = 7) {
  const d = angDiff(cur, target);
  return still || Math.abs(d) < 0.002 ? target : cur + d * (1 - Math.exp(-dt * rate));
}
export function chasePose(out, px, pz, yaw, c = CHASE) {
  const dx = Math.sin(yaw), dz = -Math.cos(yaw);
  out.x = px - dx * c.dist; out.y = c.height; out.z = pz - dz * c.dist;
  out.lx = px + dx * c.ahead; out.ly = 0.2; out.lz = pz + dz * c.ahead;
  return out;
}

// Cells already at 2 (hidden) stay 2.
export function markOccluders(out, grid, W, H, cx, cy, cz, tx, ty, tz, top = 1.12) {
  const n = Math.ceil(Math.hypot(tx - cx, tz - cz) * 4);
  for (let k = 1; k < n; k++) {
    const f = k / n, y = cy + (ty - cy) * f;
    if (y > top) continue;
    const x = Math.floor(cx + (tx - cx) * f), z = Math.floor(cz + (tz - cz) * f);
    if (x < 0 || z < 0 || x >= W || z >= H) continue;
    const i = z * W + x;
    if (grid[i] && out[i] !== 2) out[i] = 1;
  }
  return out;
}

export const TIPS = [
  "Bombs explode. This has been true since launch.", "You can't be hit by a blast you are not standing in.",
  "Bricks are softer than they look. Walls are harder.", "Press Bomb to place a bomb. Press it again for another.",
  "Running into a flame is not a strategy.", "Save often. We do it for you after every win.",
  "The fog is there for atmosphere, not because of the hardware.", "Kicking a bomb at a friend is still friendly fire.",
];
export const tipOf = (n) => TIPS[((n % TIPS.length) + TIPS.length) % TIPS.length];
export const MEMCARD = "Memory card (8MB) in slot 1: Kaboom saved.";
export const QTE = "Press [Bomb] to pay respects";
export const TROPHIES = {
  win: ["Round Winner", "Bronze"], die: ["Died", "Bronze"], wall: ["Interior Decorator", "Bronze"], chain: ["Chain Reaction", "Silver"],
  pick: ["Item Hoarder", "Bronze"], match: ["Platinum Bomber", "Platinum"],
};
export const trophyText = (k) => (TROPHIES[k] ? `Trophy unlocked: ${TROPHIES[k][0]} (${TROPHIES[k][1]})` : "");

export const SPLASH_MS = 2600, UPDATE_MS = 2000, UPDATE_N = 47;
export function splashState(kind, ms) {
  const t = Math.max(0, ms);
  if (kind === "ps3") {
    const k = Math.min(1, t / UPDATE_MS);
    return { done: t >= SPLASH_MS, title: t > 300, line: k < 1 ? `Installing update ${1 + Math.floor(k * (UPDATE_N - 1))} of ${UPDATE_N}…` : "Update complete. Please restart nothing.", pct: k };
  }
  return { done: t >= SPLASH_MS, title: t > 900, line: t > 1500 ? "Fony PS2" : "", pct: Math.min(1, t / SPLASH_MS) };
}
