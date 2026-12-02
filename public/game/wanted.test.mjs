import test from "node:test";
import assert from "node:assert/strict";
import {
  newGame, step, movePlayer, T, W, H, BANK_HITS, VAULT, WANTED_TIME, COP_SLOTS, BAG_CASH, STASH_CASH, BAG_WARN, STARS, CALM_TICKS, COOL_EVERY,
  RESPAWN, RESP_SHIELD, COP_IDLE, COP_FAR, COP_SPEED, mostWanted, copsFor,
} from "./sim.js";
import { think } from "./ai.js";
import { packSnap, unpackSnap } from "./netcode.js";
import { modeText, hudEntries, teamsOf } from "./look.js";
import { cleanOpts } from "./replay.js";

const cx = (t) => t * T + T / 2;
const tileOf = (v) => Math.floor(v / T);
const place = (p, x, y) => { p.x = cx(x); p.y = cx(y); };
const run = (s, n, inputs = {}) => { for (let i = 0; i < n && !s.done; i++) step(s, inputs); };
const [VX, VY] = VAULT;
const cops = (s) => s.players.filter((p) => p.id >= s.cfg.humans && p.alive);
// Open arena with only the vault, no drops for a while; p0 at (3,5), p1 at (12,11).
function arena(n = 2, opts = {}) {
  const s = newGame(n, 1, { mode: "wanted", ...opts });
  s.grid = s.grid.map((g, i) => (i % W === 0 || i % W === W - 1 || i < W || i >= W * (H - 1) ? 1 : 0));
  s.grid[VY * W + VX] = 1;
  s.hidden.fill(-1);
  s.wanted.t = 1e6;
  place(s.players[0], 3, 5);
  place(s.players[1], 12, 11);
  return s;
}

test("wanted: only when asked; criminals, 8 dormant cop slots, no teams in the HUD, sudden death off", () => {
  assert.ok(!("wanted" in newGame(2, 1)));
  const s = newGame(3, 1, { mode: "wanted", teams: [0, 1, 0, 1], friendlyFire: true, suddenDeath: true });
  assert.equal(s.players.length, 3 + COP_SLOTS);
  assert.ok(s.players.slice(3).every((p) => p.dormant && !p.alive));
  assert.equal(s.cfg.humans, 3);
  assert.equal(s.cfg.friendlyFire, false);
  assert.equal(s.cfg.suddenDeath, false);
  assert.equal(teamsOf(s), null);
  assert.equal(s.grid[VY * W + VX], 1);
  assert.deepEqual(hudEntries({ s, scores: [1, 0, 0], names: ["a", "b", "c"] }).map((e) => e.i), [0, 1, 2]);
  assert.equal(cleanOpts({ mode: "wanted" }).mode, "wanted");
  assert.match(modeText(s), /150s/);
});

test("wanted: drops are telegraphed, picked up for cash and heat; stars follow the thresholds", () => {
  const s = arena();
  s.wanted.t = BAG_WARN + 1;
  run(s, 1);
  const [x, y] = s.wanted.next;
  assert.equal(s.wanted.bags.length, 0);
  run(s, BAG_WARN);
  assert.deepEqual(s.wanted.bags, [{ x, y, v: BAG_CASH }]);
  place(s.players[0], x, y);
  run(s, 1);
  assert.deepEqual([s.wanted.cash[0], s.wanted.heat[0], s.wanted.stars[0], s.wanted.bags.length], [BAG_CASH, 1, 1, 0]);
  const w = s.wanted;
  for (const [heat, stars] of [[0, 0], [2, 1], [3, 2], [5, 2], [6, 3], [10, 4], [15, 5], [20, 5]]) {
    w.heat[0] = heat - 1;
    w.bags.push({ x: 3, y: 5, v: 1 });
    place(s.players[0], 3, 5);
    run(s, 1);
    if (heat) assert.equal(w.stars[0], stars, `heat ${heat}`);
  }
  assert.deepEqual(STARS, [1, 3, 6, 10, 15]);
});

test("wanted: lying low drops one star after 10 s, then one every 8 s", () => {
  const s = arena();
  s.players[0].shield = 1e6;
  const w = s.wanted;
  w.heat[0] = 6; w.stars[0] = 3;
  run(s, CALM_TICKS - 1);
  assert.equal(w.stars[0], 3);
  run(s, 1);
  assert.deepEqual([w.stars[0], w.heat[0]], [2, 3]);
  run(s, COOL_EVERY);
  assert.deepEqual([w.stars[0], w.heat[0]], [1, 1]);
  run(s, COOL_EVERY);
  assert.deepEqual([w.stars[0], w.heat[0]], [0, 0]);
});

test("wanted: cops scale with the top star count, hunt the most wanted, spawn far and shielded, go dormant 3 s after the heat is gone", () => {
  assert.deepEqual([1, 2, 3, 4, 5].map(copsFor), [2, 3, 5, 6, 8]);
  const s = arena(3);
  place(s.players[2], 12, 1);
  const w = s.wanted;
  w.heat = [3, 6, 0]; w.stars = [2, 3, 0]; w.cash = [900, 0, 0];
  w.calm = [-1e6, -1e6, 0];
  assert.equal(mostWanted(s), 1);
  w.heat[0] = 6; w.stars[0] = 3;
  assert.equal(mostWanted(s), 0, "tie on stars: most cash");
  run(s, 1);
  assert.equal(w.target, 0);
  assert.equal(cops(s).length, 1);
  const c = cops(s)[0];
  assert.ok(Math.abs(tileOf(c.x) - 3) + Math.abs(tileOf(c.y) - 5) >= COP_FAR);
  assert.ok(c.shield > 0 && c.speed === COP_SPEED[3]);
  for (const p of s.players.slice(0, 3)) p.shield = 1e6;
  run(s, 400);
  assert.equal(cops(s).length, copsFor(3));
  w.heat = [0, 0, 0]; w.stars = [0, 0, 0];
  for (const q of cops(s)) q.shield = 1e6;
  run(s, COP_IDLE - 1);
  assert.equal(cops(s).length, copsFor(3));
  run(s, 1);
  assert.equal(cops(s).length, 0);
  assert.ok(s.players.slice(3).every((p) => p.dormant));
});

test("wanted: busted drops half the cash where the player fell, resets heat, respawns shielded after 3 s", () => {
  const s = arena();
  const w = s.wanted;
  w.cash[0] = 300; w.heat[0] = 7; w.stars[0] = 3; w.calm[0] = -1e6;
  s.players[1].shield = 1e6;
  place(s.players[0], 5, 5);
  s.bombs.push({ x: 5, y: 7, owner: 3, t: 1, range: 2, pass: [] });
  s.players[3].alive = true; s.players[3].dormant = false;
  place(s.players[3], 12, 2);
  s.players[3].shield = 1e6;
  run(s, 1);
  assert.equal(s.players[0].alive, false);
  assert.deepEqual([w.cash[0], w.heat[0], w.stars[0], w.why[0], w.resp[0]], [150, 0, 0, 1, RESPAWN]);
  assert.deepEqual(w.bags, [{ x: 5, y: 5, v: 150 }]);
  assert.equal(s.done, false, "no last-standing win");
  run(s, RESPAWN - 1);
  assert.equal(s.players[0].alive, false);
  run(s, 1);
  assert.equal(s.players[0].alive, true);
  assert.deepEqual([tileOf(s.players[0].x), tileOf(s.players[0].y)], [1, 1]);
  assert.equal(s.players[0].shield, RESP_SHIELD - 1);
  assert.equal(s.players[0].bombs, 1);
});

test("wanted: killing a rival is +2 heat, a cop +1, an own bomb is BLOWN UP with no credit", () => {
  const s = arena();
  const w = s.wanted;
  s.bombs.push({ x: 12, y: 9, owner: 0, t: 1, range: 2, pass: [] });
  run(s, 1);
  assert.deepEqual([s.players[1].alive, w.heat[0], w.why[1]], [false, 2, 2]);
  const c = s.players[2];
  Object.assign(c, { alive: true, dormant: false, shield: 0 });
  place(c, 8, 3);
  s.bombs.push({ x: 8, y: 1, owner: 0, t: 1, range: 2, pass: [] });
  run(s, 1);
  assert.equal(c.alive, false);
  assert.equal(w.heat[0], 3);
  place(s.players[0], 3, 5);
  s.bombs.push({ x: 3, y: 5, owner: 0, t: 1, range: 1, pass: [] });
  run(s, 1);
  assert.deepEqual([s.players[0].alive, w.heat[0], w.why[0]], [false, 0, 2]);
});

test("wanted: cop bombs never hurt cops; criminals hurt each other", () => {
  const s = arena();
  for (const id of [2, 3]) Object.assign(s.players[id], { alive: true, dormant: false, shield: 0 });
  place(s.players[2], 8, 9); place(s.players[3], 8, 3); place(s.players[0], 6, 2);
  s.bombs.push({ x: 8, y: 2, owner: 2, t: 1, range: 2, pass: [] });
  run(s, 1);
  assert.ok(s.players[2].alive && s.players[3].alive);
  assert.equal(s.players[0].alive, false);
  assert.equal(s.wanted.why[0], 1);
});

test("wanted: the vault stash takes 3 hits, pays 500 and 3 heat, then restocks", () => {
  const s = arena();
  const w = s.wanted;
  for (let k = 0; k < BANK_HITS; k++) { s.bombs.push({ x: VX, y: VY + 2, owner: 1, t: 1, range: 2, pass: [] }); run(s, 1); }
  run(s, 31);
  assert.equal(w.bags.length, 1);
  assert.equal(w.bags[0].v, STASH_CASH);
  assert.ok(w.vault.t > 0 && w.vault.hp === BANK_HITS);
  s.bombs.push({ x: VX, y: VY + 2, owner: 1, t: 1, range: 2, pass: [] });
  run(s, 1);
  assert.equal(w.vault.hp, BANK_HITS, "closed while restocking");
  place(s.players[0], w.bags[0].x, w.bags[0].y);
  run(s, 1);
  assert.deepEqual([w.cash[0], w.heat[0], w.stars[0]], [STASH_CASH, 3, 2]);
});

test("wanted: most cash wins at the timer, a tie is a draw", () => {
  const s = arena();
  for (const p of s.players) p.shield = 1e6;
  s.tick = WANTED_TIME - 2;
  s.wanted.cash = [200, 100];
  run(s, 1);
  assert.equal(s.end, -1);
  run(s, 1);
  assert.equal(s.winner, 0);
  const d = arena();
  for (const p of d.players) p.shield = 1e6;
  d.tick = WANTED_TIME - 1;
  d.wanted.cash = [200, 200];
  run(d, 1);
  assert.ok(d.end >= 0);
  assert.equal(d.winner, -1);
});

test("wanted: bricks hide bags only in this mode", () => {
  const s = newGame(4, 7, { mode: "wanted" });
  const hid = s.hidden.filter((h) => h === -2).length;
  assert.ok(hid > 0);
  assert.ok(!newGame(4, 7).hidden.includes(-2));
  const i = s.hidden.indexOf(-2), x = i % W, y = Math.floor(i / W);
  s.bombs.push({ x, y: y - 1, owner: 0, t: 1, range: 1, pass: [] });
  if (s.grid[(y - 1) * W + x] === 1) s.bombs[0] = { x: x - 1, y, owner: 0, t: 1, range: 1, pass: [] };
  s.wanted.t = 1e6;
  step(s, {});
  assert.ok(s.wanted.bags.some((b) => b.x === x && b.y === y && b.v === BAG_CASH));
});

test("wanted: guest prediction of a respawned player matches the host", () => {
  const s = arena();
  s.players[1].shield = 1e6;
  s.bombs.push({ x: 3, y: 5, owner: 0, t: 1, range: 1, pass: [] });
  run(s, RESPAWN + 1);
  assert.ok(s.players[0].alive);
  const guest = unpackSnap(JSON.parse(JSON.stringify(packSnap(s, true))));
  assert.deepEqual(guest.wanted, s.wanted);
  for (let i = 0; i < 40; i++) {
    const inp = { dx: i < 20 ? 1 : 0, dy: i < 20 ? 0 : 1 };
    step(s, { 0: { ...inp } });
    movePlayer(guest, guest.players[0], inp.dx, inp.dy);
  }
  assert.deepEqual([guest.players[0].x, guest.players[0].y], [s.players[0].x, s.players[0].y]);
});

test("wanted AI: a short bot-only round always picks up cash, cops get busy", () => {
  for (const [layout, seed] of [["classic", 1], ["open", 2]]) {
    const s = newGame(4, seed, { mode: "wanted", layout });
    const mem = [], r = ((k) => () => ((k = (Math.imul(k, 1664525) + 1013904223) >>> 0) / 4294967296))(seed);
    let copSeen = 0;
    for (let t = 0; t < 1800 && !s.done; t++) {
      const inp = {};
      for (const p of s.players) { if ((t + p.id) % 6 === 0) mem[p.id] = think(s, p.id, r); inp[p.id] = { ...mem[p.id] }; if (mem[p.id]) mem[p.id].bomb = false; }
      step(s, inp);
      copSeen = Math.max(copSeen, cops(s).length);
    }
    assert.ok(s.wanted.cash.some((c) => c > 0), `${layout}: no cash`);
    assert.ok(copSeen > 0, `${layout}: no cop`);
  }
});

test("wanted observers: a cop going dormant is no death, a respawn is no event, a busted human gets the banner and the stinger", async () => {
  const { createObserver } = await import("./fx.js");
  const { createDirector } = await import("./director.js");
  const { createSoundObserver, SFX_INFO } = await import("./sound.js");
  const { RECIPES } = await import("./audio.js");
  assert.ok(SFX_INFO.siren && SFX_INFO.busted && RECIPES.siren && RECIPES.busted);
  const s = arena(), fx = createObserver(), d = createDirector(), snd = createSoundObserver();
  const ctx = { human: (i) => i === 0, announce: true, timeFx: false, punch: false, chat: false, still: true, line: () => null, rand: () => 0 };
  const ev = [], heard = [], sctx = { me: 0, human: (i) => i === 0 };
  const look = (t) => { fx(s, (k, a) => ev.push(`${k}${a ?? ""}`)); snd.observe(s, (n) => heard.push(n), sctx); return d.update(s, t, ctx); };
  const c = s.players[2];
  Object.assign(c, { alive: true, dormant: false, shield: 1e6 });
  place(c, 10, 3);
  look(0);
  Object.assign(c, { alive: false, dormant: true });
  look(10);
  assert.deepEqual(ev, []);
  assert.equal(d.tracker.round().kills.reduce((a, b) => a + b), 0);
  Object.assign(c, { alive: true, dormant: false });
  s.players[1].shield = 1e6;
  place(s.players[0], 5, 5);
  s.bombs.push({ x: 5, y: 7, owner: 2, t: 1, range: 2, pass: [] });
  step(s, {});
  const call = look(20);
  assert.deepEqual(ev, ["die0"]);
  assert.equal(call.text, "BUSTED!");
  assert.ok(heard.includes("busted"));
  run(s, RESPAWN);
  ev.length = 0;
  look(30);
  assert.ok(s.players[0].alive);
  assert.deepEqual(ev, []);
});

test("wanted AI: a full bot-only round runs to the timer, someone banks cash, the richest wins", () => {
  const s = newGame(4, 9, { mode: "wanted" });
  const mem = [], r = ((k) => () => ((k = (Math.imul(k, 1664525) + 1013904223) >>> 0) / 4294967296))(9);
  while (!s.done) {
    const inp = {};
    for (const p of s.players) { if ((s.tick + p.id) % 6 === 0) mem[p.id] = think(s, p.id, r); inp[p.id] = { ...mem[p.id] }; if (mem[p.id]) mem[p.id].bomb = false; }
    step(s, inp);
  }
  const c = s.wanted.cash, top = Math.max(...c);
  assert.ok(s.tick >= WANTED_TIME);
  assert.ok(top > 0);
  assert.equal(s.winner, c.indexOf(top) === c.lastIndexOf(top) ? c.indexOf(top) : -1);
});
