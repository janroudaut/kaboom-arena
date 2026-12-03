import test from "node:test";
import assert from "node:assert/strict";
import { newGame, W, T, BOMB_UP, FLAME } from "./sim.js";
import { view } from "./look.js";
import { ansiOf, ANSI, letterOf, drawMap, createLog, createFeed, compose, statusLines, sideLines, COLS, ROWS, MAP_ROW, HOLD, SHOW, PICK_TEXT, ITEM_GLYPH, HANDSHAKE, STEPS, stepAt, DIAL_TEXT, GREETZ, SIGNOFF, SYSOP, MENU, BANNER, BANNER_COLS } from "./ascii.js";
import { SFX_INFO } from "./sound.js";
import { RECIPES } from "./audio.js";

const N = COLS * ROWS;
const screen = () => ({ ch: new Uint16Array(N), co: new Uint8Array(N) });
const at = (ch, x, y, k = 0) => String.fromCharCode(ch[(MAP_ROW + y) * COLS + x * 2 + k]);
const game = (s, me = 0) => ({ s, me, names: ["Ann", "Bot 1", "Bot 2", "Bot 3"], scores: [0, 0, 0, 0], round: 2, banner: "" });

test("ansi: nearest of the 16, never black or dark blue for a suit", () => {
  assert.equal(ansiOf("#ffffff"), 15);
  assert.equal(ansiOf("#e8453c"), 9);
  assert.equal(ansiOf("#3c7be8"), 12);
  assert.equal(ansiOf("#454556"), 7, "black suit stays readable");
  assert.equal(ansiOf("#0000aa"), 12);
  assert.equal(ANSI.length, 16);
});

test("letters: you are @, colour letters for bots, initials for people, digits in colour-blind mode", () => {
  assert.equal(letterOf("Bot 2", 2, false), "r");
  assert.equal(letterOf("Black", 1, false), "K");
  assert.equal(letterOf("zed", 3, false), "Z");
  assert.equal(letterOf("42", 0, false), "W");
  assert.equal(letterOf("Bot 1", 1, true), "2");
});

test("glyphs: walls, bricks, floor, players, bombs, flames and items", () => {
  const s = newGame(4, 7), { ch, co } = screen();
  s.items.push({ x: 3, y: 1, type: BOMB_UP });
  s.bombs.push({ x: 1, y: 3, owner: 0, t: 100, range: 2, pass: [] });
  for (const [x, y] of [[5, 5], [4, 5], [6, 5], [5, 4], [5, 6], [9, 9]]) s.flames.push({ x, y, t: FLAME });
  s.grid[5 * W + 5] = 0; s.grid[5 * W + 4] = 0; s.grid[5 * W + 6] = 0; s.grid[4 * W + 5] = 0; s.grid[6 * W + 5] = 0; s.grid[9 * W + 9] = 0;
  drawMap(game(s), ch, co);
  assert.equal(at(ch, 0, 0) + at(ch, 0, 0, 1), "##");
  assert.equal(at(ch, 1, 1), "@");
  assert.equal(at(ch, 13, 1), "r");
  assert.equal(at(ch, 13, 11), "k");
  assert.equal(at(ch, 3, 1), "!");
  assert.equal(at(ch, 1, 3), "0");
  assert.equal(at(ch, 5, 5), "*");
  assert.equal(at(ch, 4, 5) + at(ch, 4, 5, 1), "--");
  assert.equal(at(ch, 5, 4), "|");
  assert.equal(at(ch, 9, 9), "+");
  assert.equal(ITEM_GLYPH.length, 13);
  assert.ok([...ch].some((c) => c === 37), "bricks are %");
  // Shared screen (me = -1): nobody is @.
  const b = screen();
  drawMap(game(s, -1), b.ch, b.co);
  assert.equal(at(b.ch, 1, 1), "A");
});

test("glyphs: modes (vault, cops, cash) and dormant slots stay hidden", () => {
  const s = newGame(2, 3, { mode: "wanted" }), { ch, co } = screen();
  s.wanted.bags.push({ x: 7, y: 4 });
  s.players[2].alive = true; s.players[2].dormant = false; s.players[2].x = 7 * T + 8; s.players[2].y = 8 * T + 8;
  drawMap(game(s), ch, co);
  assert.equal(at(ch, 7, 6) + at(ch, 7, 6, 1), "[]");
  assert.equal(at(ch, 7, 4), "$");
  assert.equal(at(ch, 7, 8), "c");
  assert.equal([...ch].filter((c) => c === 99).length, 1, "only the active cop is drawn");
  const h = newGame(4, 3, { mode: "hill" }), b = screen();
  drawMap(game(h), b.ch, b.co);
  assert.ok(b.co.some((c) => c === 11), "hill zone in yellow");
});

test("log: rate limit, priority, --More-- pins your death", () => {
  const l = createLog();
  assert.ok(l.push("a", 1, 0));
  assert.ok(!l.push("b", 1, 10), "same priority waits HOLD ticks");
  assert.ok(l.push("c", 5, 20), "more important wins at once");
  assert.ok(l.push("d", 0, 20 + HOLD));
  assert.equal(l.view(20 + HOLD + SHOW + 1), "", "clears after SHOW");
  assert.ok(l.push("You die...", 9, 500, true));
  assert.ok(!l.push("x", 9, 5000), "pinned");
  assert.equal(l.view(99999), "You die...");
  l.unpin();
  assert.ok(l.push("back", 4, 5001));
});

test("feed: fuse, explosion, deaths with --More--, peanut butter only for you", () => {
  view.still = true;
  const s = newGame(4, 11), g = game(s), f = createFeed();
  f.feed(g);
  s.tick = 1;
  s.bombs.push({ x: 1, y: 3, owner: 0, t: 100, range: 2, pass: [] });
  assert.equal(f.feed(g), "You light a fuse.");
  s.tick = 200;
  s.bombs.length = 0;
  s.flames.push({ x: 1, y: 3, t: FLAME });
  assert.equal(f.feed(g), "Your bomb explodes!");
  s.tick = 400;
  s.players[1].alive = false;
  assert.equal(f.feed(g), "Bot 1 is caught in the blast. Bot 1 dies.");
  s.tick = 600;
  s.items.push({ x: 1, y: 1, type: BOMB_UP });
  f.feed(g);
  s.tick = 601;
  s.items.length = 0;
  assert.equal(f.feed(g), PICK_TEXT[BOMB_UP]);
  assert.match(PICK_TEXT[BOMB_UP], /peanut butter/);
  assert.equal(PICK_TEXT.filter((t) => /peanut/.test(t)).length, 1);
  s.tick = 700;
  s.players[0].alive = false;
  assert.equal(f.feed(g), "You die...");
  assert.ok(f.log.more);
  s.tick = 800;
  s.players[2].alive = false;
  assert.equal(f.feed(g), "You die...", "--More-- holds the line");
  const { ch, co } = screen();
  compose(g, ch, co, "You die...", [], ["", ""], true);
  assert.match(String.fromCharCode(...ch.slice(0, COLS)), /You die\.\.\. --More--/);
  s.tick = 0;
  assert.equal(f.feed({ ...g, banner: "ROUND 3" }), "ROUND 3", "a new round clears it");
  view.still = false;
});

test("status and sidebar fit in 40 and 9 columns", () => {
  const s = newGame(4, 5, { mode: "wanted" }), g = game(s);
  const [a, b] = statusLines(g);
  assert.ok(a.length <= COLS && b.length <= COLS);
  assert.match(a, /^Ann +Bmb:1 Rng:2 Spd:1/);
  assert.match(b, /^Round 2 +T:0/);
  for (const [t] of sideLines(g)) assert.ok(t.length <= 9, t);
});

test("handshake: about 4 s, every part short enough for snd.ui, no gap that lets the context sleep", () => {
  let end = 0;
  for (let i = 0; i < HANDSHAKE.length; i++) {
    const [name, at] = HANDSHAKE[i];
    assert.ok(SFX_INFO[name] && RECIPES[name], name);
    const len = Math.max(...RECIPES[name].map((p) => (p[5] ?? 0) + p[3]));
    assert.ok(len <= 1.4, `${name} lasts ${len}`);
    if (i) assert.ok(at - HANDSHAKE[i - 1][1] < 1500);
    end = Math.max(end, at + len * 1000);
  }
  assert.ok(end > 3500 && end < 5000, `ends at ${end}`);
  assert.ok(end <= STEPS.find((s) => s[0] === "connect")[1] + 200, "CONNECT shows once the line is quiet");
});

test("splash: typing, then CONNECT, banner and menu; exact sysop tag and greetings", () => {
  assert.deepEqual(STEPS.map((s) => s[0]), ["dial", "wait", "connect", "banner", "menu"]);
  assert.equal(stepAt(0).typed, 0);
  assert.equal(stepAt(STEPS[1][1] - 1).typed, DIAL_TEXT.length);
  assert.match(DIAL_TEXT, /^ATDT /);
  assert.equal(stepAt(1e6).name, "menu");
  assert.equal(GREETZ, "greetz: hotcode, neuralien, s0RC3Ry, Wolverine, Larsen, Mikasoft, MosFet, Happy, DheA (wink wink), xs4all.nl, phrack, PhE!");
  assert.equal(SIGNOFF, "hack the planet ftw");
  assert.equal(SYSOP, "PhE!");
  assert.equal(MENU, "[K]aboom Arena  [H]all of fame (soon)  [G]oodbye");
  assert.ok(BANNER.every((r) => r.length === BANNER[0].length));
  assert.equal(BANNER_COLS.length, BANNER.length);
});
