// Pure helpers for the "Bomberstein 3D" first-person look: smooth 90-degree turns, the status-bar face and the round tally.
import { angDiff } from "./raycast.js";

export const TURN_MS = 100;
const RATE = Math.PI / 2 / (TURN_MS / 1000);

// Constant-rate yaw toward target (radians), no overshoot; snaps under reduce motion or when the way round is ambiguous.
export function turnYaw(yaw, target, dt, still = false) {
  const d = angDiff(yaw, target), step = dt * RATE;
  if (still || Math.abs(d) <= step || Math.abs(d) > Math.PI - 1e-3) return target;
  return yaw + (d > 0 ? step : -step);
}

export const GRIN_MS = 900, GRIM_MS = 600, GLANCE_MS = 4800;
export const newFace = () => ({ items: -1, near: 0, grin: -1e9, grim: -1e9 });

// One call per drawn frame. items: own pickups this round, near: flame tiles around the player.
// Returns "idle" | "left" | "right" | "grin" | "grimace" | "dead".
export function faceStep(m, alive, items, near, now, still = false) {
  if (m.items >= 0 && items > m.items) m.grin = now;
  if (near > m.near) m.grim = now;
  m.items = items;
  m.near = near;
  if (!alive) return "dead";
  if (now - m.grim < GRIM_MS) return "grimace";
  if (now - m.grin < GRIN_MS) return "grin";
  if (still) return "idle";
  const t = ((now % GLANCE_MS) + GLANCE_MS) % GLANCE_MS;
  return t < 2400 ? "idle" : t < 3000 ? "left" : t < 4200 ? "idle" : "right";
}

const pct = (a, b) => (b > 0 ? Math.min(100, Math.round((100 * a) / b)) : 0);

// Round tally from director stats (round()): kills over foes, own bricks over all bricks (left + blasted), own items over
// all items (taken + still on the floor).
export function tallyOf(st, me, foes, bricksLeft, itemsLeft) {
  let walls = 0, items = 0;
  for (let i = 0; i < st.walls.length; i++) { walls += st.walls[i]; items += st.items[i]; }
  return [pct(st.kills[me], foes), pct(st.walls[me], walls + bricksLeft), pct(st.items[me], items + itemsLeft)];
}

export const TALLY_SPEED = 0.2, TALLY_GAP = 350;

// Count-up at ms since the card opened: the lines run one after the other. out[0..2] shown values, out[3] beep counter
// (one per 10% step and one per finished line), out[4] 1 when everything is shown.
export function tallyAt(vals, ms, out, still = false) {
  let t = still ? 1e9 : ms, beeps = 0, done = 1;
  for (let i = 0; i < 3; i++) {
    const v = vals[i], dur = v / TALLY_SPEED, n = t <= 0 ? 0 : t >= dur ? v : Math.floor(t * TALLY_SPEED);
    out[i] = n;
    beeps += Math.floor(n / 10) + (t >= dur ? 1 : 0);
    if (t < dur) done = 0;
    t -= dur + TALLY_GAP;
  }
  out[3] = beeps;
  out[4] = done;
  return out;
}
