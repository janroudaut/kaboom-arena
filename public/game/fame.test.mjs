import test from "node:test";
import assert from "node:assert/strict";
import { fresh, sanitize, load, save, rankOf, add, show, roundValue, streak, entry, initials, press, KEEP, CHARS } from "./fame.js";

const mem = () => { const m = {}; return { getItem: (k) => m[k] ?? null, setItem: (k, v) => (m[k] = v) }; };

test("tables keep the best KEEP, high or low, ties below older entries", () => {
  const st = fresh();
  for (let v = 1; v <= KEEP + 3; v++) add(st, "survival", { i: "AAA", v, d: "2026-12-03" });
  assert.equal(st.t.survival.length, KEEP);
  assert.equal(st.t.survival[0].v, KEEP + 3);
  assert.equal(rankOf(st, "survival", 3), -1);
  assert.equal(rankOf(st, "survival", KEEP + 3), 1);
  assert.equal(rankOf(st, "survival", 0), -1);
  add(st, "story", { i: "BBB", v: 9000, d: "2026-12-03" });
  assert.equal(add(st, "story", { i: "CCC", v: 6000, d: "2026-12-03" }), 0);
  assert.equal(st.t.story[1].i, "BBB");
  assert.equal(st.last, "CCC");
  assert.equal(rankOf(st, "nope", 5), -1);
});

test("storage round trip drops junk and resorts", () => {
  const s = mem();
  save(s, { last: "J.N", run: 4, t: { daily: [{ i: "AB", v: 5, d: "2026-12-03" }, { i: "ZZZ", v: 5, d: "x" }, { i: "LOW", v: 3, d: "2026-12-01" }, { i: "HI.", v: 9, d: "2026-12-01", x: "<b>" }], bogus: [1] } });
  const st = load(s);
  assert.deepEqual(st.t.daily.map((e) => e.i), ["HI.", "LOW"]);
  assert.equal(st.last, "J.N");
  assert.equal(st.run, 4);
  assert.deepEqual(load({ getItem: () => "{" }), fresh());
  assert.deepEqual(sanitize(null), fresh());
});

test("values, formats and streaks", () => {
  assert.equal(show("story", 60 * 75), "1:15");
  assert.equal(show("wanted", 1200), "$1200");
  assert.deepEqual(roundValue({ cfg: { mode: "survival" }, survival: { wave: 7 } }), { id: "survival", v: 7 });
  assert.deepEqual(roundValue({ cfg: { mode: "hill" }, hill: { score: [12, 3] } }), { id: "hill", v: 12 });
  assert.equal(roundValue({ cfg: {} }), null);
  const st = fresh();
  assert.equal(streak(st, true), 0);
  assert.equal(streak(st, true), 0);
  assert.equal(streak(st, false), 2);
  assert.equal(streak(st, false), 0);
});

test("initials entry the arcade way", () => {
  const e = entry("JAN");
  assert.equal(initials(e), "JAN");
  press(e, "down"); // J -> I
  press(e, "ok");
  press(e, "up"); press(e, "up"); // A -> C
  press(e, "left"); press(e, "right"); press(e, "right");
  press(e, "down"); // N -> M
  assert.equal(initials(e), "ICM");
  press(e, "ok");
  assert.equal(e.done, true);
  press(e, "up");
  assert.equal(initials(e), "ICM");
  const t = entry("bad!");
  press(t, "z"); press(t, "9"); press(t, "."); press(t, "!");
  assert.equal(initials(t), "Z9.");
  press(t, "down");
  assert.equal(initials(t), "Z99");
  const w = entry();
  press(w, "down");
  assert.equal(initials(w), `${CHARS.at(-1)}AA`);
});
