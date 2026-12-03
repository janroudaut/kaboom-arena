import test from "node:test";
import assert from "node:assert/strict";
import { BAYER4, ditherAt, quantize5, lowRes, snapGrid, snapNdc, gradeChannel, hdPasses, yawOf, easeYaw, chasePose, markOccluders, CHASE, tipOf, TIPS, trophyText, splashState, SPLASH_MS } from "./retrofx.js";
import { FACES } from "./raycast.js";
import { createGovernor } from "./dlss6.js";

test("Bayer matrix holds 0..15 once and averages to zero offset", () => {
  assert.deepEqual([...BAYER4].sort((a, b) => a - b), [...Array(16).keys()]);
  let sum = 0;
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) sum += ditherAt(x, y);
  assert.ok(Math.abs(sum) < 1e-9);
  assert.equal(ditherAt(4, 4), ditherAt(0, 0));
});

test("15-bit quantize keeps 32 levels and dither moves at most one step", () => {
  const levels = new Set();
  for (let i = 0; i <= 1000; i++) levels.add(quantize5(i / 1000));
  assert.equal(levels.size, 32);
  assert.equal(quantize5(0, -0.5), 0);
  assert.equal(quantize5(1, 0.5), 1);
  assert.ok(Math.abs(quantize5(0.5, 0.46) - quantize5(0.5)) <= 1 / 31 + 1e-9);
});

test("low-res target is 240 lines tall with the viewport aspect, never upscaled", () => {
  assert.deepEqual(lowRes(1440, 900), { w: 384, h: 240, ratio: 240 / 900 });
  assert.equal(lowRes(390, 844).h, 240);
  assert.equal(lowRes(300, 200).ratio, 1);
});

test("vertex snap lands on the coarse grid and is idempotent", () => {
  const [hx, hy] = snapGrid(lowRes(1440, 900));
  assert.deepEqual([hx, hy], [96, 60]);
  for (const v of [-1, -0.33, 0, 0.0049, 0.5, 0.999]) {
    const s = snapNdc(v, hx);
    assert.ok(Math.abs(s - v) <= 0.5 / hx + 1e-12);
    assert.equal(snapNdc(s, hx), s);
    assert.ok(Number.isInteger(Math.round(s * hx * 1e9) / 1e9));
  }
});

test("grade curve is monotonic, stays in 0..1 and tints blue down", () => {
  for (let c = 0; c < 3; c++) {
    let prev = -1;
    for (let i = 0; i <= 100; i++) { const v = gradeChannel(i / 100, c); assert.ok(v >= prev && v >= 0 && v <= 1); prev = v; }
  }
  assert.ok(gradeChannel(1, 2) < gradeChannel(1, 1));
  assert.ok(gradeChannel(0, 1) > 0);
  assert.equal(gradeChannel(2, 0), gradeChannel(1, 0));
});

test("governor drops DOF, then the smear, then bloom", () => {
  assert.deepEqual(hdPasses(3), { dof: true, blur: true, bloom: true });
  assert.deepEqual(hdPasses(2), { dof: false, blur: true, bloom: true });
  assert.deepEqual(hdPasses(1), { dof: false, blur: false, bloom: true });
  assert.deepEqual(hdPasses(0), { dof: false, blur: false, bloom: false });
  const g = createGovernor();
  const seen = [];
  for (let i = 0; i < 4; i++) { g.update(20, 0.5); seen.push(hdPasses(g.level)); }
  assert.deepEqual(seen.map((p) => p.dof + p.blur + p.bloom), [2, 1, 0, 0]);
});

test("chase camera sits behind the facing and looks ahead of the player", () => {
  const o = {};
  for (let f = 0; f < 4; f++) {
    chasePose(o, 5, 5, yawOf(f));
    const [dx, dz] = FACES[f];
    assert.ok(Math.abs(o.x - (5 - dx * CHASE.dist)) < 1e-9 && Math.abs(o.z - (5 - dz * CHASE.dist)) < 1e-9, `face ${f}`);
    assert.ok(Math.abs(o.lx - (5 + dx * CHASE.ahead)) < 1e-9 && Math.abs(o.lz - (5 + dz * CHASE.ahead)) < 1e-9);
  }
});

test("yaw eases the short way round and snaps under reduce motion", () => {
  const a = easeYaw(yawOf(0), yawOf(3), 1 / 60, false);
  assert.ok(a < 0 && a > -Math.PI / 2);
  assert.equal(easeYaw(0, 1, 1 / 60, true), 1);
  let y = 0;
  for (let i = 0; i < 120; i++) y = easeYaw(y, yawOf(1), 1 / 60, false);
  assert.equal(y, yawOf(1));
});

test("occluders: walls between camera and player are marked, low walls under the line are not", () => {
  const W = 5, H = 5, grid = new Uint8Array(W * H);
  grid[2 * W + 2] = 1; grid[1 * W + 2] = 2; grid[4 * W + 4] = 1;
  const out = new Uint8Array(W * H);
  markOccluders(out, grid, W, H, 2.5, 1.5, 0.5, 2.5, 0.5, 4.5);
  assert.equal(out[2 * W + 2], 1);
  assert.equal(out[1 * W + 2], 0, "line still above the wall top there");
  assert.equal(out[4 * W + 4], 0);
  out.fill(0);
  out[2 * W + 2] = 2;
  markOccluders(out, grid, W, H, 2.5, 1.5, 0.5, 2.5, 0.5, 4.5);
  assert.equal(out[2 * W + 2], 2, "hidden cells stay hidden");
});

test("gag texts and splashes", () => {
  assert.equal(tipOf(-1), TIPS.at(-1));
  assert.match(trophyText("die"), /^Trophy unlocked: Died \(Bronze\)$/);
  assert.equal(trophyText("nope"), "");
  assert.match(splashState("ps3", 0).line, /^Installing update 1 of 47/);
  assert.match(splashState("ps3", 1999).line, /of 47/);
  assert.match(splashState("ps3", 2000).line, /complete/);
  assert.ok(splashState("ps2", SPLASH_MS).done && !splashState("ps2", 100).done);
  for (const k of ["ps2", "ps3"]) for (let t = 0; t < 3000; t += 100) assert.ok(!/PlayStation|Sony/.test(splashState(k, t).line));
});
