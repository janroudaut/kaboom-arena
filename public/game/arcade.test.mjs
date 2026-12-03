import test from "node:test";
import assert from "node:assert/strict";
import { createArcade, coin, creditText, attractText, skip, overlay, hiText, hiOf, blinkOn, bulbOff, READY_TICKS, CONT_STEP } from "./arcade.js";

const game = (tick, alive = true, extra = {}) => ({ me: 0, s: { tick, done: false, players: [{ alive }, { alive: true }] }, ...extra });

test("hi score: six digits, max of the daily bests, garbage-proof", () => {
  assert.equal(hiText(12340), "HI 012340");
  assert.equal(hiText(-5), "HI 000000");
  assert.equal(hiText(1e9), "HI 999999");
  assert.equal(hiText("x"), "HI 000000");
  assert.deepEqual(hiOf({ days: { a: { best: 120 }, b: { best: 990 }, c: { best: -1 } } }), { v: 990, who: "" });
  assert.deepEqual(hiOf(null), { v: 0, who: "" });
  assert.deepEqual(hiOf({ days: { a: { best: 990 } } }, { t: { daily: [{ i: "JAN", v: 990 }] } }), { v: 990, who: "JAN" });
  assert.deepEqual(hiOf({ days: { a: { best: 991 } } }, { t: { daily: [{ i: "JAN", v: 990 }] } }), { v: 991, who: "" });
});

test("coins: first press gives CREDIT 1, capped at 9", () => {
  const a = createArcade();
  assert.equal(creditText(a), "");
  assert.equal(coin(a), true);
  assert.equal(creditText(a), "CREDIT 1");
  for (let i = 0; i < 20; i++) coin(a);
  assert.equal(a.credits, 9);
  assert.equal(coin(a), false);
});

test("ready shows at round start only", () => {
  const a = createArcade();
  assert.equal(overlay(a, game(0), 0, true).ready, "PLAYER 1 READY");
  assert.equal(overlay(a, game(READY_TICKS), 0, true).ready, undefined);
  assert.equal(overlay(a, game(0, true, { me: -1 }), 0, false).ready, "PLAYERS READY");
});

test("continue counts 9 to 0 on the clock, then resolves; skip and new round reset", () => {
  const a = createArcade();
  assert.equal(overlay(a, game(200, false), 1000, true).cont, 9);
  assert.equal(overlay(a, game(210, false), 1000 + CONT_STEP, true).cont, 8);
  assert.equal(overlay(a, game(220, false), 1000 + 9 * CONT_STEP, true).cont, 0);
  assert.equal(overlay(a, game(230, false), 1000 + 10 * CONT_STEP, true).cont, undefined);
  assert.equal(overlay(a, game(240, false), 1e6, true).cont, undefined);
  overlay(a, game(5), 2e6, true);
  assert.equal(overlay(a, game(300, false), 3e6, true).cont, 9);
  assert.equal(skip(a), true);
  assert.equal(overlay(a, game(310, false), 3e6, true).cont, undefined);
});

test("continue never runs outside solo, in survival, wanted, or once the round is done", () => {
  for (const [g, solo] of [[game(200, false), false], [game(200, false, { s: { tick: 200, survival: {}, players: [{ alive: false }] } }), true], [game(200, false, { s: { tick: 200, wanted: {}, players: [{ alive: false }] } }), true], [game(200, false, { s: { tick: 200, done: true, players: [{ alive: false }] } }), true]]) {
    assert.equal(overlay(createArcade(), g, 0, solo).cont, undefined);
  }
});

test("game over card while the last round settles, then the rematch overlay takes over", () => {
  assert.deepEqual(overlay(createArcade(), game(10, true, { over: true }), 0, true), { over: true });
  assert.deepEqual(overlay(createArcade(), game(10, true, { over: true, rematch: true }), 0, false), {});
  assert.deepEqual(overlay(createArcade(), game(10, true, { over: true, story: {} }), 0, false), {});
});

test("blink and bulb are static under reduce motion", () => {
  assert.equal(blinkOn(0, false), true);
  assert.equal(blinkOn(600, false), false);
  assert.equal(blinkOn(600, true), true);
  const a = createArcade(() => 0);
  assert.equal(bulbOff(a, 1e6, true), false);
  let off = 0;
  for (let t = 0; t < 60000; t += 16) off += bulbOff(a, t, false);
  assert.ok(off > 0 && off < 1000);
});

test("attract line: INSERT COIN blinks on the bot match's ticks until a coin is in", () => {
  assert.equal(attractText(0, 0, false), "INSERT COIN");
  assert.equal(attractText(0, 40, false), "");
  assert.equal(attractText(0, 40, true), "INSERT COIN");
  assert.equal(attractText(2, 40, false), "CREDIT 2");
});
