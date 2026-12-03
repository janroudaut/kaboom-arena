import test from "node:test";
import assert from "node:assert/strict";
import { turnYaw, faceStep, newFace, GRIN_MS, GRIM_MS, tallyOf, tallyAt, TALLY_SPEED, TALLY_GAP } from "./fpshud.js";

const Q = Math.PI / 2, FRAME = 1 / 60;
const close = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) < 1e-9;

test("a 90 degree turn takes about 6 frames and lands exactly", () => {
  let yaw = 0, n = 0;
  while (yaw !== Q && n < 20) { yaw = turnYaw(yaw, Q, FRAME); n++; }
  assert.equal(yaw, Q);
  assert.ok(n >= 5 && n <= 7);
});

test("turn wraps from west to north the short way", () => {
  let yaw = 3 * Q;
  yaw = turnYaw(yaw, 0, FRAME);
  assert.ok(yaw > 3 * Q, "turns right through 2pi, not back through pi");
  for (let i = 0; i < 10; i++) yaw = turnYaw(yaw, 0, FRAME);
  assert.equal(yaw, 0);
});

test("a second turn mid-turn keeps going, a reversal is smooth, reduce motion snaps", () => {
  let yaw = turnYaw(turnYaw(0, Q, FRAME), Q, FRAME);
  yaw = turnYaw(yaw, Math.PI, FRAME);
  assert.ok(yaw > 0 && yaw < Q);
  for (let i = 0; i < 20; i++) yaw = turnYaw(yaw, Math.PI, FRAME);
  assert.ok(close(yaw, Math.PI));
  assert.equal(turnYaw(0, Q, FRAME, true), Q);
  assert.equal(turnYaw(0, Math.PI, FRAME), Math.PI);
});

test("face: glances while idle, grins on pickup, grimaces on nearby blasts, dead wins", () => {
  const m = newFace();
  assert.equal(faceStep(m, true, 0, 0, 0), "idle");
  assert.equal(faceStep(m, true, 0, 0, 2500), "left");
  assert.equal(faceStep(m, true, 0, 0, 4500), "right");
  assert.equal(faceStep(m, true, 0, 0, 4500, true), "idle");
  assert.equal(faceStep(m, true, 1, 0, 5000), "grin");
  assert.equal(faceStep(m, true, 1, 0, 5000 + GRIN_MS + 1), "idle");
  assert.equal(faceStep(m, true, 1, 3, 5500), "grimace");
  assert.equal(faceStep(m, true, 1, 3, 5500 + GRIM_MS - 1), "grimace", "still burning does not re-trigger, it just holds");
  assert.equal(faceStep(m, true, 1, 3, 5500 + GRIM_MS + 1), "idle");
  assert.equal(faceStep(m, true, 2, 4, 9000), "grimace", "grimace beats grin");
  assert.equal(faceStep(m, false, 2, 4, 9001), "dead");
});

test("face: a new round (fewer items) does not grin, the first frame neither", () => {
  const m = newFace();
  assert.equal(faceStep(m, true, 3, 0, 0), "idle");
  assert.equal(faceStep(m, true, 0, 0, 100), "idle");
});

const st = (o) => ({ kills: [0, 0, 0, 0], walls: [0, 0, 0, 0], items: [0, 0, 0, 0], bombs: [0, 0, 0, 0], own: [0, 0, 0, 0], ...o });

test("tally percentages", () => {
  assert.deepEqual(tallyOf(st({ kills: [2, 1, 0, 0], walls: [10, 5, 5, 0], items: [3, 1, 0, 0] }), 0, 3, 20, 2), [67, 25, 50]);
  assert.deepEqual(tallyOf(st({}), 0, 0, 0, 0), [0, 0, 0]);
  assert.deepEqual(tallyOf(st({ kills: [9, 0, 0, 0] }), 0, 3, 0, 0), [100, 0, 0], "clamped");
});

test("tally count-up runs line by line, beeps per 10% and per line, static under reduce motion", () => {
  const out = new Array(5), v = [50, 20, 0];
  assert.deepEqual(tallyAt(v, 0, out), [0, 0, 0, 0, 0]);
  tallyAt(v, 100, out);
  assert.deepEqual(out.slice(0, 3), [20, 0, 0]);
  assert.equal(out[3], 2);
  const end0 = 50 / TALLY_SPEED;
  tallyAt(v, end0, out);
  assert.deepEqual(out, [50, 0, 0, 6, 0]);
  tallyAt(v, end0 + TALLY_GAP + 50, out);
  assert.equal(out[1], 10);
  tallyAt(v, 1e6, out);
  assert.deepEqual(out, [50, 20, 0, 5 + 1 + 2 + 1 + 0 + 1, 1]);
  assert.deepEqual(tallyAt(v, 0, new Array(5), true), [50, 20, 0, 10, 1]);
  let prev = -1;
  for (let t = 0; t < 4000; t += 16) { tallyAt([100, 100, 100], t, out); assert.ok(out[3] >= prev); prev = out[3]; }
});
