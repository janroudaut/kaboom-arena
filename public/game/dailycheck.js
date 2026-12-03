import { newGame, step } from "./sim.js";
import { botInput } from "./ai.js";
import { unpack, cleanOpts, uncode, award, stateHash, MAX_TK } from "./replay.js";
import { specOf, seedOf, botRandOf, score, resultLine } from "./daily.js";
import { createTracker } from "./director.js";

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Re-plays a Daily from the human's recorded inputs only: rules, seeds and bots come from `key`, never from the replay.
// Never throws. { score, line, result } | { error }.
export async function verify(key, text, { maxTicks = Infinity } = {}) {
  try {
    const spec = specOf(key), r = await unpack(text);
    if (!r.match) return { error: r.error };
    const m = r.match;
    if (m.k !== "daily" || m.dl !== key || m.n !== spec.n || m.w !== spec.win || m.fg !== spec.fighter.id || m.hm !== 1) return { error: "rules" };
    const o = cleanOpts(spec.opts);
    if (m.r.reduce((a, x) => a + x.tk, 0) > maxTicks) return { error: "long" };
    const tr = createTracker(), mem = {}, scores = new Array(spec.n).fill(0), noop = () => {};
    let s = null, over = false;
    for (let i = 0; i < m.r.length; i++) {
      const x = m.r[i];
      if (over || x.sd !== seedOf(key, i) || x.th !== spec.theme || x.kl || !same(x.o, o)) return { error: "rules" };
      s = newGame(spec.n, x.sd, spec.opts);
      s.cfg.theme = spec.theme;
      const rand = botRandOf(key, i), runs = x.runs[0];
      let k = 0, end = runs.length ? Math.floor(runs[0] / 36) + 1 : Infinity;
      tr.update(s, noop);
      while (!s.done && s.tick < x.tk) {
        while (s.tick >= end) { k++; end += Math.floor(runs[k] / 36) + 1; }
        const c = runs.length ? runs[k] % 36 : 0, inputs = c ? { 0: uncode(c) } : {};
        for (let id = 1; id < s.players.length; id++) inputs[id] = botInput(s, id, mem, rand, spec.level);
        step(s, inputs);
        tr.update(s, noop);
      }
      if (!s.done || s.tick !== x.tk || (x.h && stateHash(s) !== x.h)) return { error: "mismatch" };
      if (s.survival) over = true;
      else { award(scores, s); over = scores.some((v) => v >= spec.win); }
    }
    if (!over || s.tick >= MAX_TK) return { error: "mismatch" };
    const result = { won: !s.survival && scores[0] >= spec.win, ticks: m.r.reduce((a, x) => a + x.tk, 0), kills: tr.total().kills[0] | 0, waves: s.survival?.wave | 0, points: s.hill?.score[0] | 0 };
    return { score: score(spec.rule, result), line: resultLine(spec.rule, result), result };
  } catch {
    return { error: "corrupt" };
  }
}
