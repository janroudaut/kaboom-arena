// "Terminal" look: the match as a roguelike played over a terminal (40x16 character cells, 16 ANSI colours),
// opened by a BBS splash. Render-side only, never on the wire.
import { W, H, T, FLAME, SUDDEN, KICK_EVERY, BOMB_UP, ICE, CONV, SPIKE, TELE, B_CLUSTER, B_MINE, B_ICE, B_MINI } from "./sim.js";
import { palette, teamInfo, teamsOf, humansOf, foeLook, mineSeen, spikePhase, modeText, eventText, outText, hudEntries, heldBombs, view } from "./look.js";
import { createObserver } from "./fx.js";

export const DISCLAIMER = "Parody. Not affiliated with any roguelike or BBS.";
export const COLS = 40, ROWS = 16, AW = 320, AH = 224, MAP_ROW = 1, SIDE = 31;
const N = COLS * ROWS;

// CGA/VGA text-mode order: 0-7 normal, 8-15 bright. Terrain uses fixed indices; player colours snap to the nearest one.
export const ANSI = ["#000000", "#aa0000", "#00aa00", "#aa5500", "#0000aa", "#aa00aa", "#00aaaa", "#aaaaaa", "#555555", "#ff5555", "#55ff55", "#ffff55", "#5555ff", "#ff55ff", "#55ffff", "#ffffff"];
const RGB = ANSI.map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
const INV = 16;
const BLK = 0, RED = 1, GRN = 2, BRN = 3, MAG = 5, CYN = 6, GRY = 7, DRK = 8, LRED = 9, LGRN = 10, YEL = 11, LBLU = 12, LMAG = 13, LCYN = 14, WHT = 15;

const ansiCache = new Map();
// Dark blue and dark grey get lost on a black screen (dark grey also means "out"): they move up a shade.
export function ansiOf(hex) {
  let k = ansiCache.get(hex);
  if (k !== undefined) return k;
  const c = [1, 3, 5].map((i) => parseInt(String(hex).slice(i, i + 2), 16) || 0);
  let best = 7, bd = Infinity;
  for (let i = 1; i < 16; i++) {
    const d = (c[0] - RGB[i][0]) ** 2 + (c[1] - RGB[i][1]) ** 2 + (c[2] - RGB[i][2]) ** 2;
    if (d < bd) { bd = d; best = i; }
  }
  k = best === 4 ? LBLU : best === DRK ? GRY : best;
  ansiCache.set(hex, k);
  return k;
}

// Items 0..12 (BOMB_UP .. FROST). The bomb-up is a jar of peanut butter, hence the potion-ish "!".
export const ITEM_GLYPH = "!/[)?\"]&(={;}";
export const ITEM_COL = [YEL, LRED, LCYN, BRN, WHT, LMAG, LBLU, DRK, BRN, LRED, YEL, LGRN, LCYN];
export const CONV_GLYPH = "^>v<";
const COLOUR_LETTER = { White: "W", Black: "K", Red: "R", Blue: "B" };

// Map letter of another player: colour-blind mode uses 1-4; bots are lowercase colour letters, people the initial of their name.
export function letterOf(name, i, cb) {
  if (cb) return String((i % 9) + 1);
  const n = String(name ?? "");
  if (COLOUR_LETTER[n]) return COLOUR_LETTER[n];
  if (/^Bot\b/.test(n) || !n) return "wkrb"[i % 4];
  const c = n[0].toUpperCase();
  return /[A-Z]/.test(c) ? c : "WKRB"[i % 4];
}

// Per-slot memo so the map does not rebuild a one-letter string every frame.
const lName = [], lCb = [], lChar = [];
function letterAt(name, i, cb) {
  if (lName[i] !== name || lCb[i] !== cb || lChar[i] === undefined) { lName[i] = name; lCb[i] = cb; lChar[i] = letterOf(name, i, cb); }
  return lChar[i];
}

const cellCol = (s, id) => {
  const tm = teamsOf(s);
  return ansiOf(tm ? teamInfo(tm[id]).col : palette().suit[id]);
};

// Fills one map tile: glyph in the left column, the right one is a filler (walls, belts) or a marker (loot, potato).
function tile(ch, co, x, y, a, b, ca, cb = ca) {
  const i = (MAP_ROW + y) * COLS + x * 2;
  ch[i] = a.charCodeAt(0); co[i] = ca;
  ch[i + 1] = b.charCodeAt(0); co[i + 1] = cb;
}
function mark(ch, co, x, y, c, col) {
  const i = (MAP_ROW + y) * COLS + x * 2 + 1;
  ch[i] = c.charCodeAt(0); co[i] = col;
}

const fl = new Uint8Array(W * H);
const flAt = (x, y) => (x >= 0 && x < W && y >= 0 && y < H ? fl[y * W + x] : 0);
function zone(s, ch, co, cx, cy, col) {
  for (let y = cy - 1; y <= cy + 1; y++) for (let x = cx - 1; x <= cx + 1; x++) {
    const i = (MAP_ROW + y) * COLS + x * 2;
    if (x >= 0 && y >= 0 && x < W && y < H && s.grid[y * W + x] !== 1 && ch[i] === 46) co[i] = col;
  }
}
// The arena, 30 columns x 13 rows starting at row MAP_ROW. Pure: reads the state only (never s.hidden).
export function drawMap(g, ch, co) {
  const s = g.s, me = g.me, still = view.still, nh = humansOf(s), cop = s.cfg?.mode === "wanted";
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const t = s.grid[y * W + x];
    if (t === 1) tile(ch, co, x, y, "#", "#", GRY);
    else if (t === 2) tile(ch, co, x, y, "%", "%", BRN);
    else {
      const f = s.floor?.[y * W + x] | 0;
      if (f === ICE) tile(ch, co, x, y, "~", " ", LCYN);
      else if (f >= CONV && f < CONV + 4) { const c = CONV_GLYPH[f - CONV]; tile(ch, co, x, y, c, c, LBLU); }
      else if (f === SPIKE) { const ph = spikePhase(s, y * W + x); tile(ch, co, x, y, ":", ":", ph === 2 ? LRED : ph === 1 ? YEL : DRK); }
      else if (f >= TELE) tile(ch, co, x, y, "(", ")", (f - TELE) & 1 ? LGRN : LMAG);
      else tile(ch, co, x, y, ".", " ", DRK);
    }
  }
  const h = s.hill;
  if (h) {
    if (Array.isArray(h.next) && (still || s.tick % 20 < 14)) zone(s, ch, co, h.next[0], h.next[1], BRN);
    zone(s, ch, co, h.x, h.y, YEL);
  }
  const bk = s.bank;
  if (bk) {
    for (let id = 0; id < bk.home.length; id++) tile(ch, co, bk.home[id][0], bk.home[id][1], "_", " ", cellCol(s, id));
    tile(ch, co, bk.x, bk.y, "[", "]", bk.t === 0 && !bk.bag && bk.carrier < 0 ? YEL : DRK);
    if (bk.bag) tile(ch, co, bk.bag.x, bk.bag.y, "$", " ", YEL);
  }
  const wd = s.wanted;
  if (wd) {
    tile(ch, co, wd.vault.x, wd.vault.y, "[", "]", wd.vault.t === 0 ? YEL : DRK);
    if (Array.isArray(wd.next) && (still || s.tick % 20 < 14)) tile(ch, co, wd.next[0], wd.next[1], "$", " ", DRK);
    for (const b of wd.bags) tile(ch, co, b.x, b.y, "$", b.st ? "$" : " ", YEL);
  }
  const e = s.event;
  if (e && Array.isArray(e.tiles) && (still || e.t % 16 < 11)) for (const t of e.tiles) if (Array.isArray(t)) mark(ch, co, t[0], t[1], "!", LMAG);
  for (const it of s.items) if (it.type >= 0 && it.type < ITEM_GLYPH.length) tile(ch, co, it.x, it.y, ITEM_GLYPH[it.type], " ", ITEM_COL[it.type]);
  for (const b of s.bombs) {
    if (b.ty === B_MINE) { if (mineSeen(s, b, me)) tile(ch, co, b.x, b.y, "^", " ", b.t <= 30 ? LRED : LMAG); continue; }
    // Same rule as look.js bombPos, inlined to avoid its array per bomb per frame.
    const slide = (b.dx || b.dy) && !s.grid[(b.y + b.dy) * W + b.x + b.dx], f = slide ? Math.min(Math.max(b.sc || 0, 0), KICK_EVERY) / KICK_EVERY : 0;
    const x = Math.round(b.x + (b.dx | 0) * f), y = Math.round(b.y + (b.dy | 0) * f);
    const hot = b.t <= 30 && (still || b.t % 8 < 4);
    tile(ch, co, x, y, b.ty === B_MINI ? "o" : "0", " ", hot ? LRED : b.ty === B_ICE ? LCYN : b.ty === B_CLUSTER ? YEL : WHT);
  }
  fl.fill(0);
  for (const f of s.flames) fl[f.y * W + f.x] = f.i ? 2 : 1;
  for (const f of s.flames) {
    const x = f.x, y = f.y, right = flAt(x + 1, y), hz = flAt(x - 1, y) || right, vt = flAt(x, y - 1) || flAt(x, y + 1);
    const g0 = hz && vt ? "*" : hz ? "-" : vt ? "|" : "+";
    const col = f.i ? (f.t > FLAME / 2 ? WHT : LCYN) : f.t > FLAME / 2 ? YEL : LRED;
    tile(ch, co, x, y, g0, right ? "-" : " ", col);
  }
  const tm = teamsOf(s);
  for (const p of s.players) {
    if (!p.alive || p.dormant) continue;
    if (p.inv > 0 && me >= 0 && p.id !== me && !(tm && tm[p.id] === tm[me])) continue;
    const x = Math.min(W - 1, Math.max(0, Math.floor(p.x / T))), y = Math.min(H - 1, Math.max(0, Math.floor(p.y / T)));
    const foe = p.id >= nh;
    const c = p.id === me ? "@" : foe ? (cop ? "c" : "z") : letterAt(g.names?.[p.id], p.id, view.cb);
    const col = p.fz > 0 ? LCYN : foe ? ansiOf(cop ? foeLook(true).ring : foeLook().ring) : cellCol(s, p.id);
    const i = (MAP_ROW + y) * COLS + x * 2;
    ch[i] = c.charCodeAt(0); co[i] = col;
  }
  if (bk && bk.carrier >= 0 && s.players[bk.carrier]?.alive) { const p = s.players[bk.carrier]; mark(ch, co, Math.floor(p.x / T), Math.floor(p.y / T), "$", YEL); }
  const po = s.potato, ph = po && s.players[po.holder];
  if (ph?.alive) mark(ch, co, Math.floor(ph.x / T), Math.floor(ph.y / T), "*", still || po.t > 150 || s.tick % 8 < 4 ? LRED : YEL);
}

// Message line: one message at a time, a newer one replaces it only after HOLD ticks unless it matters more.
// "--More--" pins your own death until you are back (respawn) or the round resets.
export const HOLD = 75, SHOW = 300;
export function createLog() {
  return {
    text: "", prio: -1, at: -1e9, more: false,
    push(text, prio, t, more = false) {
      if (this.more || (t - this.at < HOLD && prio <= this.prio)) return false;
      this.text = text; this.prio = prio; this.at = t; this.more = more;
      return true;
    },
    unpin() { this.more = false; this.prio = -1; },
    reset() { this.text = ""; this.prio = -1; this.at = -1e9; this.more = false; },
    view(t) { return this.more || t - this.at < SHOW ? this.text : ""; },
  };
}

export const PICK_TEXT = [
  "You eat the peanut butter. You feel explosive.",
  "Your blasts reach further.",
  "Your feet feel lighter.",
  "You lace up the kicking boots.",
  "A remote! Your bombs await your word.",
  "You feel oddly slippery.",
  "A faint glow surrounds you.",
  "Ugh. This one was cursed.",
  "You pull on a padded glove.",
  "Your fists itch for a bomb to punch.",
  "Cluster bombs! How generous.",
  "You pocket a mine. Careful now.",
  "Your fingers go numb with frost.",
];
export const BOOM_TEXT = ["The bomb explodes!", "You hear a loud bang.", "The blast echoes off the walls.", "Something goes boom nearby."];
export const EVENT_TEXT = { bombrain: "It starts raining bombs.", itemrain: "Things fall from the sky.", frenzy: "Everyone suddenly feels hasty.", quake: "The floor rumbles beneath you.", swap: "Space twists around you." };

// Game-event diff into log lines (allocation only when a line is pushed). Lives in main.js: guests rebuild g on every snapshot.
export function createFeed() {
  const obs = createObserver(), log = createLog();
  const NONE = -128, bomb = new Int8Array(W * H).fill(NONE);
  let g = null, tick = -1, sd = 0, ev = null, done = false, cash = 0, stars = 0, holder = -1, carrier = -1, booms = 0, mine = 0;
  const nm = (i) => {
    const s = g.s;
    if (i >= humansOf(s)) return s.wanted ? "The cop" : "The grunt";
    return String(g.names?.[i] || `Player ${i + 1}`);
  };
  const on = (kind, a, b, c) => {
    const s = g.s, me = g.me, t = s.tick;
    if (kind === "reset") { log.reset(); log.push("You enter the arena. Mind the fuses.", 3, t); }
    else if (kind === "bomb") {
      let o = -1;
      for (const q of s.bombs) if (q.x === a && q.y === b) { if (q.ty === B_MINE) return; o = q.owner; }
      if (o === me && me >= 0) log.push("You light a fuse.", 1, t);
      else log.push("You hear a fuse hissing.", 0, t);
    } else if (kind === "die") {
      if (a === me) {
        log.unpin();
        log.push(s.wanted?.why?.[a] === 1 ? "You are busted..." : "You die...", 9, t, true);
      } else log.push(a >= humansOf(s) ? `${nm(a)} is caught in the blast.` : `${nm(a)} is caught in the blast. ${nm(a)} dies.`, a >= humansOf(s) ? 2 : 5, t);
    } else if (kind === "wall") log.push("The wall crumbles.", 0, t);
    else if (kind === "pick") {
      let who = -1;
      for (const p of s.players) if (p.alive && Math.floor(p.x / T) === a && Math.floor(p.y / T) === b) who = p.id;
      if (who === me && me >= 0) log.push(PICK_TEXT[c] ?? "You pick something up.", c === BOMB_UP ? 5 : 4, t);
      else if (who >= 0) log.push(`${nm(who)} picks something up.`, 1, t);
    }
  };
  return {
    log,
    // Returns the message line for this frame ("" when quiet). Banners (round start, winner) take the line.
    feed(game) {
      g = game;
      const s = g.s, me = g.me;
      if (s.tick < tick) { log.reset(); sd = 0; ev = null; done = false; }
      booms = 0; mine = 0;
      if (tick >= 0 && s.tick > tick) {
        for (const f of s.flames) {
          const i = f.y * W + f.x, o = bomb[i];
          if (o === NONE) continue;
          booms++;
          if (o === me && me >= 0) mine++;
          bomb[i] = NONE;
        }
      }
      obs(s, on);
      const t = s.tick;
      if (booms) log.push(booms > 1 ? "Kaboom! The bombs explode in a chain!" : mine ? "Your bomb explodes!" : BOOM_TEXT[(t >> 4) % BOOM_TEXT.length], booms > 1 ? 3 : 2, t);
      bomb.fill(NONE);
      for (const q of s.bombs) if (q.ty !== B_MINE && q.ty !== B_MINI) bomb[q.y * W + q.x] = q.owner;
      if ((s.sd | 0) > 0 && !sd) log.push("The walls are closing in!", 6, t);
      sd = s.sd | 0;
      const et = s.event?.type ?? null;
      if (et && et !== ev && EVENT_TEXT[et]) log.push(EVENT_TEXT[et], 5, t);
      ev = et;
      const p = me >= 0 ? s.players[me] : null;
      if (p && log.more && p.alive) { log.unpin(); log.push("You are back on your feet.", 4, t); }
      if (s.wanted && me >= 0 && me < humansOf(s)) {
        const c = s.wanted.cash[me] | 0, st = s.wanted.stars[me] | 0;
        if (tick >= 0 && c > cash) log.push(`You pocket the cash. ($${c})`, 3, t);
        if (tick >= 0 && st > stars) log.push(st >= 3 ? "Sirens wail. They know your face now." : "You hear sirens in the distance.", 4, t);
        cash = c; stars = st;
      }
      if (s.potato) { if (s.potato.holder === me && holder !== me && tick >= 0) log.push("Someone hands you a hot potato!", 5, t); holder = s.potato.holder; }
      if (s.bank) { if (s.bank.carrier === me && carrier !== me && me >= 0) log.push("You grab the loot! Run home.", 5, t); carrier = s.bank.carrier; }
      if (s.done && !done) {
        const w = s.winner;
        log.push(w < 0 ? "Nobody walks out of this one." : w === me ? "You win the round!" : `${nm(w)} wins the round.`, 7, t);
      }
      done = s.done;
      tick = s.tick;
      const line = log.view(t);
      return log.more ? line : g.banner ? String(g.banner) : line;
    },
  };
}

const secs = (t) => Math.max(0, Math.floor((t | 0) / 60));
// Bottom lines (40 columns): who you are and your stats, then round, time and mode. Rebuilt 4 times a second.
export function statusLines(g) {
  const s = g.s, me = g.me, p = me >= 0 ? s.players[me] : null;
  let a;
  if (!p) a = `${humansOf(s)} players in the arena.`;
  else if (!p.alive && !s.done) a = outText(s, me);
  else {
    const hb = heldBombs(p);
    a = `${String(g.names?.[me] || "You").slice(0, 10)}  Bmb:${p.bombs} Rng:${p.range} Spd:${Math.round((p.speed || 1) * 10) / 10}${hb ? ` ${hb.name[0]}${hb.name.slice(1).toLowerCase()}:${hb.n}` : ""}`;
  }
  const sud = s.cfg?.suddenDeath !== false && s.tick >= SUDDEN - 300 ? (s.tick >= SUDDEN ? "SUDDEN DEATH" : "Sudden death soon") : "";
  const tail = [sud || modeText(s), eventText(s)].filter(Boolean).join("  ");
  const b = `Round ${g.round || 1}  T:${secs(s.tick)}${tail ? "  " + tail : ""}`;
  return [a.slice(0, COLS), b.replace(/·/g, "-").slice(0, COLS)];
}

// Sidebar (9 columns): one glyph, name and score per participant, dimmed once out.
export function sideLines(g) {
  const s = g.s, out = [];
  for (const e of hudEntries(g)) {
    const glyph = e.i === g.me ? "@" : letterOf(e.name, e.i, view.cb);
    out.push([`${glyph} ${String(e.name || `P${e.i + 1}`).slice(0, 7)}`, e.alive ? cellCol(s, e.i) : DRK]);
    const pts = e.pts >= 0 ? (s.wanted ? ` $${e.pts}` : ` ${e.pts}p`) : "";
    out.push([`  ${e.alive ? "" : "RIP "}${e.score >= 0 ? `W${e.score}` : ""}${pts}${e.stars > 0 ? " " + "*".repeat(e.stars) : ""}`.slice(0, 9), e.alive ? GRY : DRK]);
  }
  return out;
}

export function puts(ch, co, col, row, str, c, max = COLS) {
  const i0 = row * COLS + col, n = Math.min(str.length, COLS - col, max);
  for (let k = 0; k < n; k++) {
    const code = str.charCodeAt(k);
    ch[i0 + k] = code === 8212 || code === 8211 ? 45 : code;
    co[i0 + k] = c;
  }
}

// The whole screen into ch/co. side/status are cached arrays from sideLines/statusLines; msg is the message line.
export function compose(g, ch, co, msg, side, status, more) {
  ch.fill(32); co.fill(GRY);
  drawMap(g, ch, co);
  if (msg) {
    puts(ch, co, 0, 0, msg, WHT, more ? COLS - 9 : COLS);
    if (more) puts(ch, co, Math.min(msg.length, COLS - 9) + 1, 0, "--More--", WHT | INV);
  }
  for (let r = 0; r < side.length && r < 13; r++) puts(ch, co, SIDE, MAP_ROW + r, side[r][0], side[r][1]);
  puts(ch, co, 0, ROWS - 2, status[0], GRY);
  puts(ch, co, 0, ROWS - 1, status[1], GRY);
}

// Canvas glue. Redraws only the cells that changed since the last frame (all of them after a resize or when a
// retro palette rewrote the canvas). Returns true when it drew.
export function createTerminal() {
  const ch = new Uint16Array(N), co = new Uint8Array(N), pch = new Uint16Array(N), pco = new Uint8Array(N);
  const feed = createFeed(), chr = [];
  let w = 0, h = 0, cw = 0, chh = 0, side = [], status = ["", ""], st = -99, key = -1, fnt = "";
  const font = (px) => `${px}px "DejaVu Sans Mono", Menlo, Consolas, "Liberation Mono", "Courier New", monospace`;
  return {
    feed,
    frame(c, g, full) {
      const s = g.s, msg = feed.feed(g), p = g.me >= 0 ? s.players[g.me] : null;
      const k = p ? (p.bombs | 0) * 1e6 + (p.range | 0) * 1e4 + (p.alive ? 1 : 0) * 100 + (p.spn | 0) : 0;
      if (s.tick - st >= 15 || s.tick < st || k !== key) {
        st = s.tick; key = k;
        status = statusLines(g);
        side = sideLines(g);
      }
      compose(g, ch, co, msg, side, status, feed.log.more);
      const cv = c.canvas;
      if (cv.width !== w || cv.height !== h) { w = cv.width; h = cv.height; cw = w / COLS; chh = h / ROWS; fnt = font(Math.floor(chh * 0.9)); full = true; }
      let any = full;
      if (!any) for (let i = 0; i < N; i++) if (ch[i] !== pch[i] || co[i] !== pco[i]) { any = true; break; }
      if (!any) return false;
      c.save();
      c.setTransform(1, 0, 0, 1, 0, 0);
      if (full) { c.fillStyle = ANSI[BLK]; c.fillRect(0, 0, w, h); }
      c.font = fnt;
      c.textAlign = "center";
      c.textBaseline = "middle";
      let fill = -1;
      for (let i = 0; i < N; i++) {
        if (!full && ch[i] === pch[i] && co[i] === pco[i]) continue;
        const x = (i % COLS) * cw, y = Math.floor(i / COLS) * chh, inv = co[i] & INV, col = co[i] & 15;
        if (!full || inv) { c.fillStyle = inv ? ANSI[col] : ANSI[BLK]; c.fillRect(Math.floor(x), Math.floor(y), Math.ceil(cw) + 1, Math.ceil(chh) + 1); fill = -1; }
        const code = ch[i];
        if (code !== 32) {
          const want = inv ? BLK : col;
          if (want !== fill) { c.fillStyle = ANSI[want]; fill = want; }
          c.fillText((chr[code] ??= String.fromCharCode(code)), x + cw / 2, y + chh * 0.54);
        }
        pch[i] = ch[i]; pco[i] = co[i];
      }
      if (full) { pch.set(ch); pco.set(co); }
      c.restore();
      return true;
    },
  };
}

// --- BBS splash -------------------------------------------------------------------------------------------------

// Handshake sounds (ms from the click), each recipe <= 1.4 s because snd.ui lets the menu context sleep 1.5 s
// after the last call: dial tone, DTMF, 2100 Hz answer with phase reversals, V.8-style chirps, scrambled training.
export const HANDSHAKE = [["dialtone", 0], ["dtmf", 650], ["answer", 1500], ["chirp", 2800], ["train", 3300]];
export const DIAL_NUMBER = "555-0128";
export const STEPS = [["dial", 0], ["wait", 1500], ["connect", 4300], ["banner", 4800], ["menu", 5400]];
export const TYPE_MS = 70;
export const SYSOP = "PhE!";
export const MENU = "[K]aboom Arena  [H]all of fame  [G]oodbye";
export const GREETZ = "greetz: hotcode, neuralien, s0RC3Ry, Wolverine, Larsen, Mikasoft, MosFet, Happy, DheA (wink wink), xs4all.nl, phrack, PhE!";
export const SIGNOFF = "hack the planet ftw";
export const DIAL_TEXT = `ATDT ${DIAL_NUMBER}`;
export const CONNECT = "CONNECT 28800";

export function stepAt(ms) {
  let i = 0;
  while (i + 1 < STEPS.length && ms >= STEPS[i + 1][1]) i++;
  const [name, at] = STEPS[i];
  return { name, i, typed: name === "dial" ? Math.min(DIAL_TEXT.length, Math.floor((ms - at) / TYPE_MS)) : DIAL_TEXT.length };
}

// Our own block-letter KABOOM, 6 rows: "#" full block, "^" upper half, "v" lower half. Drawn as rectangles so no
// font has to carry the CP437 glyphs.
export const BANNER = [
  "##  ##  ####  #####   ####   ####  ##   ##",
  "## ##  ##  ## ##  ## ##  ## ##  ## ### ###",
  "####   ###### #####  ##  ## ##  ## ## # ##",
  "## ##  ##  ## ##  ## ##  ## ##  ## ##   ##",
  "##  ## ##  ## #####   ####   ####  ##   ##",
  "^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^",
];
// One 16-colour gradient per row (ANSI indices), the shadow row dark.
export const BANNER_COLS = [LRED, LRED, YEL, YEL, WHT, DRK];

function drawBanner(cv) {
  const cols = BANNER[0].length, rows = BANNER.length, cw = 8, rh = 14;
  cv.width = cols * cw; cv.height = rows * rh;
  const c = cv.getContext("2d");
  for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) {
    const g = BANNER[r][k];
    if (g === " ") continue;
    c.fillStyle = ANSI[BANNER_COLS[r]];
    if (g === "#") {
      c.fillRect(k * cw, r * rh, cw, rh);
      c.fillStyle = "#0003"; c.fillRect(k * cw, r * rh + rh / 2, cw, rh / 2);
    } else if (g === "^") { c.globalAlpha = 0.5; c.fillRect(k * cw, r * rh, cw, rh / 3); c.globalAlpha = 1; }
  }
}

// Shown once per session after a click on the Terminal button, never online. During the handshake any key or tap
// jumps to the menu; there, K (or any key) starts a solo match, H opens the hall of fame, G goes back to Classic, Esc just closes.
export function bootAscii({ reduced, busy, sound, start, classic, fame }) {
  try { if (sessionStorage.getItem("asciisplash") === "1") return; sessionStorage.setItem("asciisplash", "1"); } catch {}
  if (busy() || document.getElementById("bbs")) return;
  const el = Object.assign(document.createElement("div"), { id: "bbs", tabIndex: -1 });
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-label", "BBS dial-up splash (parody)");
  const scr = Object.assign(document.createElement("div"), { className: "scr" });
  const foot = Object.assign(document.createElement("small"), { textContent: `${DISCLAIMER} Any key or tap: skip, then enter.` });
  el.append(scr, foot);
  document.activeElement?.blur?.();
  document.body.append(el);
  el.focus();
  const timers = [];
  let page = false;
  const done = () => {
    timers.forEach(clearTimeout);
    timers.length = 0;
    removeEventListener("keydown", onKey, true);
    el.remove();
  };
  const line = (txt, cls = "") => Object.assign(document.createElement("p"), { textContent: txt, className: cls });
  const btn = (label, fn) => {
    const b = Object.assign(document.createElement("button"), { textContent: label });
    b.onpointerdown = (e) => e.stopPropagation();
    b.onclick = () => { done(); fn?.(); };
    return b;
  };
  function menu() {
    page = true;
    timers.forEach(clearTimeout);
    timers.length = 0;
    const cv = Object.assign(document.createElement("canvas"), { className: "ban" });
    drawBanner(cv);
    const keys = Object.assign(document.createElement("p"), { className: "door" });
    keys.append(btn("[K]aboom Arena", start), btn("[H]all of fame", fame), btn("[G]oodbye", classic));
    keys.setAttribute("aria-label", MENU);
    scr.replaceChildren(
      line(DIAL_TEXT, "g"), line(CONNECT, "g"), cv,
      line(`-=[ Kaboom Arena BBS ]=-  node 1 of 1  sysop: ${SYSOP}`, "c"),
      line("Door games online. Bombs are free, the line is not.", "w"),
      keys,
      line(GREETZ, "m"), line(SIGNOFF, "y"), line("Select: _", "w"),
    );
  }
  function onKey(e) {
    e.preventDefault();
    e.stopPropagation();
    const k = e.key.toLowerCase();
    if (!page && k !== "k" && k !== "g") return menu();
    done();
    if (k === "escape") return;
    if (k === "h") fame();
    else if (k === "g") classic();
    else start();
  }
  addEventListener("keydown", onKey, true);
  el.addEventListener("pointerdown", () => (page ? done() : menu()));
  if (reduced()) return menu();
  const t0 = performance.now();
  for (const [name, at] of HANDSHAKE) timers.push(setTimeout(() => sound(name), at));
  let last = "";
  const tick = () => {
    if (page) return;
    const st = stepAt(performance.now() - t0), id = `${st.name}${st.typed}`;
    if (id !== last) {
      last = id;
      const cur = performance.now() % 500 < 250 ? "_" : " ";
      if (st.name === "dial") scr.replaceChildren(line("ATZ", "g"), line("OK", "g"), line(DIAL_TEXT.slice(0, st.typed) + cur, "g"));
      else if (st.name === "wait") scr.replaceChildren(line("ATZ", "g"), line("OK", "g"), line(DIAL_TEXT, "g"), line("", ""), line("(the modem sings)", "d"));
      else if (st.name === "connect") scr.replaceChildren(line("ATZ", "g"), line("OK", "g"), line(DIAL_TEXT, "g"), line(CONNECT, "g"));
      else if (st.name === "banner") scr.replaceChildren(line(CONNECT, "g"), line("Detecting ANSI... yes.", "w"));
      else return menu();
    }
    timers.push(setTimeout(tick, 40));
  };
  tick();
}
