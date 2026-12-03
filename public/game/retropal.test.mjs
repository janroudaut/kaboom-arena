import test from "node:test";
import assert from "node:assert/strict";
import { CGA, EGA, PALS, mapColor, palUniforms, createFlicker, FLICKER_N } from "./retropal.js";
import { T } from "./sim.js";

const key = (c) => c.map((v) => Math.round(v * 255)).join(",");

test("palettes: CGA 4, EGA 16 distinct colours, VGA at most 256 outputs", () => {
  assert.equal(new Set(CGA.map(key)).size, 4);
  assert.equal(new Set(EGA.map(key)).size, 16);
  const vga = new Set();
  for (let r = 0; r <= 8; r++) for (let g = 0; g <= 8; g++) for (let b = 0; b <= 8; b++) for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) vga.add(key(mapColor("vga", r / 8, g / 8, b / 8, x, y)));
  assert.ok(vga.size <= 256 && vga.size > 100, String(vga.size));
});

test("CGA and EGA always land on a palette entry; pure colours map to themselves", () => {
  for (const k of ["cga", "ega"]) {
    const keys = new Set(PALS[k].colors.map(key));
    for (let i = 0; i < 500; i++) assert.ok(keys.has(key(mapColor(k, Math.random(), Math.random(), Math.random(), i, i >> 2))));
  }
  for (const c of EGA) assert.equal(key(mapColor("ega", c[0] / 1.1, c[1] / 1.1, c[2] / 1.1, 1, 2)), key(c));
  assert.equal(key(mapColor("cga", 0, 0, 0, 0, 0)), "0,0,0");
  assert.equal(key(mapColor("cga", 1, 1, 1, 3, 3)), "255,255,255");
});

test("VGA ordered dither averages a flat colour within half a step over a 4x4 cell", () => {
  for (const v of [0.1, 0.37, 0.5, 0.81]) {
    let sum = [0, 0, 0];
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) mapColor("vga", v, v, v, x, y).forEach((c, i) => (sum[i] += c / 16));
    assert.ok(Math.abs(sum[0] - v) < 0.5 / 7 && Math.abs(sum[2] - v) < 0.5 / 3, `${v} ${sum}`);
  }
});

test("shader uniforms pack the palette", () => {
  const u = palUniforms("ega");
  assert.equal(u.n, 16);
  assert.deepEqual([...u.cols.slice(3, 6)].map((v) => Math.round(v * 255)), [0, 0, 170]);
  assert.equal(palUniforms("vga").mode, 2);
});

const crowd = (me = 0) => ({
  me,
  s: {
    cfg: { humans: 2 },
    players: [0, 1, 2, 3].map((j) => ({ id: j, alive: true, x: (1 + j * 2) * T + 8, y: 1 * T + 8 })),
    bombs: [{ x: 2, y: 1, t: 10 }, { x: 4, y: 1, t: 100 }, { x: 6, y: 1, t: 120 }],
    items: [{ x: 8, y: 1, type: 1 }, { x: 3, y: 5, type: 2 }],
  },
});

test("flicker: off or uncrowded hides nothing; odd frames show everything", () => {
  const f = createFlicker();
  assert.equal(f.step(crowd(), false), null);
  const g = crowd();
  g.s.items.length = 0; g.s.bombs.length = 0;
  for (let k = 0; k < 6; k++) { const m = f.step(g, true); assert.ok(!m.p.some(Boolean) && !m.b.some(Boolean) && !m.i.some(Boolean)); }
  const h = createFlicker(), a = h.step(crowd(), true);
  assert.ok(!a.p.some(Boolean) && !a.b.some(Boolean));
});

test("flicker: at most N per row, never the local player or a bomb about to explode, rotation covers everyone", () => {
  const f = createFlicker(), seen = new Set();
  for (let k = 0; k < 40; k++) {
    const g = crowd(0), m = f.step(g, true);
    const shown = 8 - [...m.p, ...m.b, ...m.i].filter(Boolean).length;
    assert.equal(m.p[0], 0);
    assert.equal(m.b[0], 0);
    if (f.frame % 2 === 0) assert.ok(shown <= FLICKER_N, String(shown));
    m.p.forEach((v, j) => v && seen.add(`p${j}`));
    m.b.forEach((v, j) => v && seen.add(`b${j}`));
    m.i.forEach((v, j) => v && seen.add(`i${j}`));
  }
  assert.deepEqual([...seen].sort(), ["b1", "b2", "i0", "p1", "p2", "p3"]);
});

test("flicker: local co-op (me = -1) protects every human, dead and dormant players are not counted", () => {
  const f = createFlicker();
  for (let k = 0; k < 20; k++) {
    const g = crowd(-1);
    g.s.players.push({ id: 4, alive: false, x: 9 * T, y: T + 8 }, { id: 5, alive: true, dormant: true, x: 9 * T, y: T + 8 });
    const m = f.step(g, true);
    assert.equal(m.p[0] + m.p[1] + m.p[4] + m.p[5], 0);
  }
});
