import test from "node:test";
import assert from "node:assert/strict";
import { newGame } from "./sim.js";
import { botInput } from "./ai.js";
import { createRecorder, pack, award } from "./replay.js";
import { specOf, botRandOf, score, RULES, ruleOf } from "./daily.js";
import { createTracker } from "./director.js";
import { verify } from "./dailycheck.js";

// Plays a Daily the way main.js does (human = scripted wanderer, bots seeded per round) and records it.
function play(key, human = (s) => ({ dx: [0, 1, 0, -1][(s.tick >> 5) & 3], dy: [1, 0, -1, 0][(s.tick >> 6) & 3], bomb: s.tick % 97 === 0 })) {
  const spec = specOf(key), rec = createRecorder({ k: "daily", n: spec.n, hm: 1, w: spec.win, lv: spec.level, st: null, dl: key, fg: spec.fighter.id, ts: 1 });
  const mem = {}, scores = new Array(spec.n).fill(0), tr = createTracker();
  let s, i = 0, over = false;
  while (!over) {
    s = newGame(spec.n, spec.seed(i), spec.opts);
    s.cfg.theme = spec.theme;
    rec.begin(s, spec.seed(i), spec.opts, spec.theme, []);
    const rand = botRandOf(key, i);
    tr.update(s, () => {});
    while (!s.done) {
      const inputs = { 0: human(s) };
      for (let id = 1; id < s.players.length; id++) inputs[id] = botInput(s, id, mem, rand, spec.level);
      rec.step(s, inputs);
      tr.update(s, () => {});
    }
    rec.end(s);
    if (s.survival) over = true;
    else { award(scores, s); over = scores.some((v) => v >= spec.win); }
    i++;
  }
  const result = { won: !s.survival && scores[0] >= spec.win, ticks: rec.rounds.reduce((a, x) => a + x.tk, 0), kills: tr.total().kills[0] | 0, waves: s.survival?.wave | 0, points: s.hill?.score[0] | 0 };
  return { match: rec.finish({ nm: ["ME"], rs: "" }), value: score(spec.rule, result) };
}

const keyOf = (id) => { for (let d = 0; d < 30; d++) { const k = new Date(Date.UTC(2026, 11, 1 + d)).toISOString().slice(0, 10); if (ruleOf(k).id === id) return k; } };

test("the verifier recomputes the same score for every Daily rule", async () => {
  for (const r of RULES) {
    const key = keyOf(r.id), { match, value } = play(key);
    const out = await verify(key, await pack(match));
    assert.equal(out.error, undefined, `${r.id}: ${out.error}`);
    assert.equal(out.score, value, r.id);
  }
});

test("forged bots are ignored; another day, other rules, edited inputs and garbage are refused", async () => {
  const key = keyOf("sprint"), { match, value } = play(key);
  assert.equal((await verify("2026-12-25", await pack(match))).error, "rules");
  const lazy = structuredClone(match);
  lazy.r[0].runs[1] = [(lazy.r[0].tk - 1) * 36];
  assert.equal((await verify(key, await pack(lazy))).score, value);
  const idle = structuredClone(match);
  idle.r[0].runs[0] = [(idle.r[0].tk - 1) * 36];
  assert.equal((await verify(key, await pack(idle))).error, "mismatch");
  const easier = structuredClone(match);
  easier.r[0].o.powerups = true;
  assert.equal((await verify(key, await pack(easier))).error, "rules");
  const reseed = structuredClone(match);
  reseed.r[0].sd++;
  assert.equal((await verify(key, await pack(reseed))).error, "rules");
  assert.equal((await verify(key, "0AAAA")).error, "corrupt");
  assert.equal((await verify(key, null)).error, "corrupt");
  assert.equal((await verify(key, await pack(match), { maxTicks: 10 })).error, "long");
});
