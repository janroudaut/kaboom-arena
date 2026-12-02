import test from "node:test";
import assert from "node:assert/strict";
import { newGame, step, movePlayer, T, W, H, FUSE, FLAME, BANK_HITS, BANK_GOAL, BANK_TIME, BANK_RESTOCK, BANK_SLOW, VAULT } from "./sim.js";
import { think } from "./ai.js";
import { packSnap, unpackSnap } from "./netcode.js";
import { modeText, hudEntries } from "./look.js";
import { cleanOpts } from "./replay.js";

const cx = (t) => t * T + T / 2;
const tileOf = (v) => Math.floor(v / T);
const place = (p, x, y) => { p.x = cx(x); p.y = cx(y); };
const run = (s, n, inputs = {}) => { for (let i = 0; i < n && !s.done; i++) step(s, inputs); };
const [VX, VY] = VAULT;
// Open arena with only the vault; p0 at (3,5), p1 at (12,11).
function arena(n = 2, opts = {}) {
  const s = newGame(n, 1, { mode: "bank", ...opts });
  s.grid = s.grid.map((g, i) => (i % W === 0 || i % W === W - 1 || i < W || i >= W * (H - 1) ? 1 : 0));
  s.grid[VY * W + VX] = 1;
  place(s.players[0], 3, 5);
  place(s.players[1], 12, 11);
  return s;
}
const bomb = (s, x, y, range = 2) => s.bombs.push({ x, y, owner: 1, t: 1, range, pass: [] });

test("bank: only exists when asked, vault is a hard tile with a clear plaza on every layout", () => {
  assert.ok(!("bank" in newGame(2, 1)));
  for (const layout of ["classic", "open", "pillars", "cross", "maze"]) {
    for (let seed = 1; seed <= 20; seed++) {
      const s = newGame(4, seed, { mode: "bank", layout, tiles: seed % 2 ? "many" : undefined });
      assert.equal(s.grid[VY * W + VX], 1);
      assert.deepEqual(s.bank.home, [[1, 1], [W - 2, H - 2], [W - 2, 1], [1, H - 2]]);
      for (const [dx, dy] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) assert.equal(s.grid[(VY + dy) * W + VX + dx], 0, `${layout} ${seed}`);
      // Every plaza tile reaches every spawn through non-hard tiles (bricks can be blasted).
      const seen = new Set([(VY + 1) * W + VX]), q = [[VX, VY + 1]];
      while (q.length) {
        const [x, y] = q.pop();
        for (const [dx, dy] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
          const i = (y + dy) * W + x + dx;
          if (s.grid[i] !== 1 && !seen.has(i)) { seen.add(i); q.push([x + dx, y + dy]); }
        }
      }
      for (const p of s.players) assert.ok(seen.has(tileOf(p.y) * W + tileOf(p.x)), `${layout} ${seed}`);
      if (s.floor) assert.ok([[0, 1], [1, 0], [0, -1], [-1, 0]].every(([dx, dy]) => !s.floor[(VY + dy) * W + VX + dx]));
    }
  }
  assert.equal(cleanOpts({ mode: "bank" }).mode, "bank");
});

test("bank: blasts that reach the vault crack it, the third drops the loot next to it; blocked blasts do nothing", () => {
  const s = arena();
  bomb(s, VX, VY + 3, 2);
  run(s, 1);
  assert.equal(s.bank.hp, BANK_HITS, "out of range");
  bomb(s, VX, VY + 2, 2);
  run(s, 1);
  assert.equal(s.bank.hp, BANK_HITS - 1);
  s.grid[VY * W + VX - 1] = 2;
  bomb(s, VX - 2, VY, 3);
  run(s, 1);
  assert.equal(s.bank.hp, BANK_HITS - 1, "brick in the way");
  s.bombs.push({ x: VX + 1, y: VY, owner: 1, t: 1, range: 1, pass: [] }, { x: VX, y: VY - 1, owner: 1, t: 1, range: 1, pass: [] });
  run(s, 2);
  assert.ok(s.bank.bag, "loot dropped");
  assert.equal(Math.abs(s.bank.bag.x - VX) + Math.abs(s.bank.bag.y - VY), 1);
  assert.equal(s.bank.hp, BANK_HITS);
  bomb(s, VX + 1, VY, 1);
  run(s, 1);
  assert.equal(s.bank.hp, BANK_HITS, "closed while the loot is out");
});

test("bank: pickup waits for the flames, carrier is slowed, delivery scores and restocks", () => {
  const s = arena();
  s.bank.hp = 0;
  run(s, 1);
  const { x, y } = s.bank.bag;
  s.flames.push({ x, y, t: 5 });
  s.players[0].shield = 999;
  place(s.players[0], x, y);
  run(s, 1);
  assert.equal(s.bank.carrier, -1, "still landing");
  run(s, 6);
  assert.equal(s.bank.carrier, 0);
  assert.equal(s.bank.bag, null);
  const a = s.players[0], b = s.players[1];
  place(a, 3, 5); place(b, 3, 9);
  run(s, 10, { 0: { dx: 1 }, 1: { dx: 1 } });
  assert.ok(Math.abs(a.x - cx(3) - (b.x - cx(3)) * BANK_SLOW) < 1e-9);
  place(s.players[1], 12, 1);
  place(a, 1, 1);
  run(s, 1);
  assert.deepEqual([s.bank.score[0], s.bank.carrier, s.bank.t], [1, -1, BANK_RESTOCK - 1]);
  assert.match(modeText(s), /^VAULT RESTOCKS 3s · \d+s$/);
  assert.deepEqual(hudEntries({ s, scores: [0, 0] }).map((e) => e.pts), [1, 0]);
  bomb(s, VX, VY + 1, 1);
  run(s, 1);
  assert.equal(s.bank.hp, BANK_HITS, "restocking vault ignores blasts");
  run(s, BANK_RESTOCK);
  bomb(s, VX, VY + 1, 1);
  run(s, 1);
  assert.equal(s.bank.hp, BANK_HITS - 1);
});

test("bank: a rival's hideout does not score; a dead carrier drops the loot where he fell", () => {
  const s = arena(3);
  place(s.players[2], 12, 1);
  s.bank.carrier = 0;
  place(s.players[0], W - 2, H - 2);
  run(s, 2);
  assert.deepEqual([s.bank.score[0], s.bank.carrier], [0, 0]);
  place(s.players[0], 6, 3);
  s.flames.push({ x: 6, y: 3, t: FLAME });
  run(s, 1);
  assert.equal(s.players[0].alive, false);
  run(s, 1);
  assert.deepEqual([s.bank.bag, s.bank.carrier], [{ x: 6, y: 3 }, -1]);
});

test("bank: first to the goal wins, the timer gives the most deliveries, teams add up, ties draw", () => {
  const s = arena();
  s.bank.score[1] = BANK_GOAL;
  run(s, 1);
  assert.equal(s.winner, 1);
  const t = arena();
  t.tick = BANK_TIME - 1;
  t.bank.score[0] = 1;
  run(t, 1);
  assert.equal(t.winner, 0);
  const d = arena();
  d.tick = BANK_TIME - 1;
  run(d, 1);
  assert.deepEqual([d.winner, d.end > 0], [-1, true]);
  const m = arena(4, { teams: [0, 1, 0, 1] });
  place(m.players[2], 5, 1); place(m.players[3], 9, 9);
  m.bank.score.splice(0, 4, 2, 2, 1, 0);
  run(m, 1);
  assert.deepEqual([m.winner, m.winnerTeam], [0, 0]);
  const tw = arena(4, { teams: [0, 1, 0, 1] });
  tw.bank.carrier = 2;
  place(tw.players[2], 1, 1);
  run(tw, 1);
  assert.equal(tw.bank.score[2], 1, "a teammate's hideout counts");
});

test("bank: guest prediction of the slowed carrier matches the host", () => {
  const s = arena();
  s.bank.carrier = 0;
  const guest = unpackSnap(JSON.parse(JSON.stringify(packSnap(s, true))));
  assert.deepEqual(guest.bank, s.bank);
  for (let i = 0; i < 40; i++) {
    const inp = { dx: i < 20 ? 1 : 0, dy: i < 20 ? 0 : 1 };
    step(s, { 0: { ...inp } });
    movePlayer(guest, guest.players[0], inp.dx, inp.dy);
  }
  assert.deepEqual([guest.players[0].x, guest.players[0].y], [s.players[0].x, s.players[0].y]);
  assert.ok(s.players[0].x < cx(3) + 20 * 1 - 1, "slowed");
});

test("bank AI: bots crack the vault and deliver in bot-only games", () => {
  let first = 0;
  for (const [layout, seed] of [["classic", 1], ["open", 4], ["pillars", 3], ["cross", 4], ["maze", 2]]) {
    const s = newGame(2, seed, { mode: "bank", layout });
    let t = 0;
    const mem = [], r = ((k) => () => ((k = (Math.imul(k, 1664525) + 1013904223) >>> 0) / 4294967296))(seed);
    for (; t < BANK_TIME && !s.done && !s.bank.score.some(Boolean); t++) {
      const inp = {};
      for (const p of s.players) { if ((t + p.id) % 6 === 0) mem[p.id] = think(s, p.id, r); inp[p.id] = { ...mem[p.id] }; if (mem[p.id]) mem[p.id].bomb = false; }
      step(s, inp);
    }
    assert.ok(s.bank.score.some(Boolean), `${layout}: no delivery in ${t} ticks`);
    first = Math.max(first, t);
  }
  console.log("slowest first delivery", first, "ticks");
});

test("bank AI: the carrier heads home, others go for the loot", () => {
  const s = arena();
  s.bank.carrier = 0;
  const o = think(s, 0, () => 0.5);
  assert.ok(o.dx === -1 || o.dy === -1);
  const g = arena();
  g.bank.bag = { x: 6, y: 5 };
  assert.deepEqual(think(g, 0, () => 0.5), { dx: 1, dy: 0 });
});
