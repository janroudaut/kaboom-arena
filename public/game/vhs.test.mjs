import test from "node:test";
import assert from "node:assert/strict";
import { createVhs, stamp, GAG, SEEK_MS } from "./vhs.js";

const PLAY = { paused: false, speed: 1, still: false };

test("stamp formats a recorded date in camcorder style and falls back to the gag", () => {
  assert.equal(stamp(new Date(2026, 11, 3, 16, 5).getTime()), "DEC 03 2026 4:05 PM");
  assert.equal(stamp(new Date(2001, 0, 9, 0, 7).getTime()), "JAN 09 2001 12:07 AM");
  for (const bad of [undefined, null, 0, -1, NaN, "x"]) assert.equal(stamp(bad), GAG);
});

test("label follows play, fast-forward, slow and pause", () => {
  const h = createVhs();
  assert.equal(h.step(16, PLAY).label, "PLAY ▶");
  assert.equal(h.step(16, { ...PLAY, speed: 4 }).label, "▶▶");
  assert.equal(h.step(16, { ...PLAY, speed: 0.5 }).label, "SLOW ▶");
  assert.equal(h.step(16, { ...PLAY, paused: true }).label, "PAUSE ||");
});

test("seeking shows fast-forward with a wide band for SEEK_MS, even when paused", () => {
  const h = createVhs();
  h.step(16, PLAY);
  const calm = h.v.bandH;
  h.seek();
  const v = h.step(16, { ...PLAY, paused: true });
  assert.equal(v.label, "▶▶");
  assert.ok(v.bandH > calm);
  h.step(SEEK_MS, { ...PLAY, paused: true });
  assert.equal(h.v.label, "PAUSE ||");
});

test("pause and seek jitter horizontally, play does not; bounded", () => {
  const h = createVhs();
  let max = 0, play = 0;
  for (let i = 0; i < 200; i++) play = Math.max(play, Math.abs(h.step(50, PLAY).jx));
  assert.equal(play, 0);
  for (let i = 0; i < 200; i++) max = Math.max(max, Math.abs(h.step(50, { ...PLAY, paused: true }).jx));
  assert.ok(max > 0 && max <= 2);
  h.seek();
  for (let i = 0; i < 10; i++) max = Math.max(max, Math.abs(h.step(10, PLAY).jx));
  assert.ok(max <= 6);
});

test("reduced motion: no jitter, no drift, no noise, steady cursor", () => {
  const h = createVhs(), still = { paused: true, speed: 1, still: true };
  h.seek();
  const first = { ...h.step(16, still) };
  for (let i = 0; i < 100; i++) h.step(137, still);
  assert.equal(h.v.jx, 0);
  assert.equal(h.v.band, first.band);
  assert.equal(h.v.noise, 0);
  assert.equal(h.v.cursor, true);
});

test("cursor blinks on game time and the band drifts", () => {
  const h = createVhs();
  assert.equal(h.step(0, PLAY).cursor, true);
  assert.equal(h.step(500, PLAY).cursor, false);
  const b = h.v.band;
  h.step(1000, PLAY);
  assert.ok(h.v.band !== b);
});
