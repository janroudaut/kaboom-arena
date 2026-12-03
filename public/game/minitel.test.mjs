import test from "node:test";
import assert from "node:assert/strict";
import { vtxIndex, vtxHex, clash, mosaic, fr, costOf, mmss, meterText, billOf, rowsShown, ROWS, STEPS, SOUNDS, stepAt, DIAL, SX, SY, COLS } from "./minitel.js";
import { SFX_INFO } from "./sound.js";
import { RECIPES } from "./audio.js";

test("colours: 3 bits in Videotex order (R | G << 1 | B << 2)", () => {
  assert.equal(vtxIndex(0, 0, 0), 0);
  assert.equal(vtxIndex(255, 0, 0), 1);
  assert.equal(vtxIndex(0, 255, 0), 2);
  assert.equal(vtxIndex(0, 0, 255), 4);
  assert.equal(vtxIndex(255, 255, 255), 7);
  assert.equal(vtxHex("#e8453c"), 1);
  assert.equal(vtxHex("#3c7be8"), 4);
  assert.equal(vtxHex("#82829a"), 4, "mid grey wall -> blue");
  assert.equal(vtxHex("#454556"), 0, "dark suit -> black");
  assert.equal(vtxHex("#f2f2f2"), 7);
});

test("clash: a cell keeps at most two colours, the odd one snaps to the closer", () => {
  assert.equal(clash([3, 3, 3, 3, 3, 3]), 3);
  const v = clash([0, 0, 0, 1, 1, 3]);
  const paper = v & 7, ink = (v >> 3) & 7, mask = v >> 6;
  assert.equal(paper, 0);
  assert.equal(ink, 1);
  // yellow (011) is one bit from red (001), two from black: it joins the ink.
  assert.equal(mask, 0b111000);
  const [a, b] = [clash([7, 4, 7, 4, 7, 4]) & 7, (clash([7, 4, 7, 4, 7, 4]) >> 3) & 7];
  assert.deepEqual([a, b].sort(), [4, 7]);
});

test("mosaic: text rows black, arena resampled, never more than two colours per cell", () => {
  const W = 240, H = 224, src = new Uint8ClampedArray(W * H * 4), dst = new Uint8ClampedArray(SX * SY * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 4;
    src.set(x < 120 ? [0, 200, 0, 255] : (x + y) % 3 === 0 ? [255, 0, 0, 255] : (x + y) % 3 === 1 ? [255, 255, 255, 255] : [0, 0, 255, 255], o);
  }
  mosaic(src, dst);
  const px = (x, y) => Array.from(dst.subarray((y * SX + x) * 4, (y * SX + x) * 4 + 3)).join();
  for (let y = 0; y < 6; y++) assert.equal(px(10, y), "0,0,0");
  assert.equal(px(0, 6), "0,255,0");
  assert.equal(px(39, SY - 1), "0,255,0");
  for (let r = 2; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const set = new Set();
    for (let k = 0; k < 6; k++) set.add(px(c * 2 + (k & 1), r * 3 + (k >> 1)));
    assert.ok(set.size <= 2, `cell ${c},${r} has ${set.size} colours`);
  }
});

test("meter and bill: per-minute maths, French formatting, blue box total", () => {
  assert.equal(fr(2.23), "2,23 F");
  assert.equal(fr(-3), "0,00 F");
  assert.equal(costOf(60000), 2.23);
  assert.equal(costOf(90000), 3.34);
  assert.equal(costOf(0), 0);
  assert.equal(mmss(125000), "02:05");
  const m = meterText(60000);
  assert.ok(m.startsWith("Connexion facturée 2,23 F/min"));
  assert.ok(m.endsWith("2,23 F"));
  assert.ok(m.length < COLS);
  const b = Object.fromEntries(billOf(150000));
  assert.equal(b.Montant, "5,57 F");
  assert.equal(b["Remise boîte bleue"], "-5,57 F");
  assert.equal(b["TOTAL À PAYER"], "0,00 F");
});

test("page draw: about a second at 1200 'bauds', instant with reduce motion", () => {
  assert.equal(rowsShown(0, false), 0);
  assert.equal(rowsShown(500, false), 12);
  assert.equal(rowsShown(1000, false), ROWS);
  assert.equal(rowsShown(5000, false), ROWS);
  assert.equal(rowsShown(0, true), ROWS);
});

test("splash: box, dial, connect, page in order; typing then full code; each sound short enough", () => {
  assert.deepEqual(STEPS.map((s) => s[0]), ["box", "dial", "connect", "page"]);
  assert.equal(stepAt(0).name, "box");
  assert.equal(stepAt(STEPS[1][1]).typed, 0);
  assert.equal(stepAt(STEPS[1][1] + 450).typed, 5);
  assert.equal(stepAt(STEPS[2][1] - 1).typed, DIAL.length);
  assert.equal(stepAt(STEPS[2][1]).name, "connect");
  assert.equal(stepAt(1e6).name, "page");
  for (const [name, at] of SOUNDS) {
    assert.ok(SFX_INFO[name] && RECIPES[name], name);
    // ui() lets the context sleep 1.5 s after the last call in the menu: every part must end before that.
    const end = Math.max(...RECIPES[name].map((p) => (p[5] ?? 0) + p[3]));
    assert.ok(end <= 1.4, `${name} lasts ${end}`);
    assert.ok(at < STEPS[3][1]);
  }
});
