import { W, KICK_EVERY, spikeIn, SPIKE_ON, SPIKE_WARN, ABILITIES, B_MINE, MINE_DELAY, BANK_TIME, WANTED_TIME } from "./sim.js";

// ground/speck: 2 checker shades; hard: [base, hi, lo, face, faceHi, faceLo, stud]; soft: [base, brick, highlight].
// d3: ground colours + speckle, hard colour/metalness, soft [base, hue, sat, light], background, hemisphere [sky, ground, k], sun [colour, k].
export const THEMES = {
  grass: {
    name: "Grass",
    ground: ["#47a050", "#3f9348"], speck: ["#53ad5c", "#4aa254"],
    hard: ["#6c6c80", "#9a9ab0", "#43435a", "#82829a", "#a8a8be", "#5a5a70", "#54546a"],
    soft: ["#7a4220", "#c27a3e", "#e0a066"],
    d3: { ground: ["#41ae54", "#37a049"], speck: ["#ffffff10", "#00000014"], hard: 0x9a9fb8, metal: 0.7, soft: ["#6d3a1c", 20, 54, 40], bg: 0x16162b, hemi: [0xdfe9ff, 0x66785a, 1.5], sun: [0xffecc8, 2.8] },
  },
  snow: {
    name: "Snow",
    ground: ["#e8f0f8", "#dce8f2"], speck: ["#ffffff", "#c4d6ea"],
    hard: ["#5f7fa6", "#a8c8e8", "#38557a", "#7aa0c8", "#bcdcf4", "#4e6f96", "#44628a"],
    soft: ["#6a4a38", "#b08a68", "#f4f8ff"],
    d3: { ground: ["#a4b6cc", "#98abc4"], speck: ["#ffffff30", "#2a4a7014"], hard: 0x6a90bc, metal: 0.25, soft: ["#7a5a46", 24, 34, 46], bg: 0x2a3a58, hemi: [0xe6f0ff, 0x8898b0, 0.8], sun: [0xffffff, 1.3] },
  },
  desert: {
    name: "Desert",
    ground: ["#e0c078", "#d6b46a"], speck: ["#ecd08c", "#c9a35a"],
    hard: ["#9c7448", "#d0a870", "#6a4a2c", "#b48a58", "#d8b27c", "#8a6238", "#7a5430"],
    soft: ["#7a3a22", "#c8643c", "#f09870"],
    d3: { ground: ["#b8975a", "#ae8b50"], speck: ["#fff0c030", "#6a481814"], hard: 0xa88050, metal: 0.1, soft: ["#7a3a22", 12, 58, 46], bg: 0x4a3524, hemi: [0xfff0d0, 0xb08850, 0.9], sun: [0xffd890, 1.7] },
  },
  lava: {
    name: "Lava",
    ground: ["#3a2c30", "#332528"], speck: ["#ff6a1a", "#c43c10"],
    hard: ["#2c2433", "#5a4a68", "#14101a", "#3a3044", "#6a5878", "#241c2c", "#ff5a1a"],
    soft: ["#2a1410", "#7a3220", "#ff7a2a"],
    d3: { ground: ["#46363a", "#3a2c30"], speck: ["#ff7a2a70", "#00000030"], hard: 0x6a5878, metal: 0.45, soft: ["#3a1c14", 10, 62, 34], bg: 0x2a0c08, hemi: [0xffa070, 0x601c10, 1.1], sun: [0xff9a50, 2.4] },
  },
  night: {
    name: "Night",
    ground: ["#233456", "#1e2c4c"], speck: ["#35497a", "#4a68a8"],
    hard: ["#3a3a5c", "#6c6ca0", "#1c1c34", "#4a4a74", "#7a7ab0", "#2e2e4c", "#8ab0ff"],
    soft: ["#2e1c3a", "#7a4a8a", "#c090d8"],
    d3: { ground: ["#2c4068", "#24365a"], speck: ["#8ab0ff30", "#00000020"], hard: 0x6a6a9c, metal: 0.5, soft: ["#3a2448", 285, 32, 44], bg: 0x070a18, hemi: [0x7a96d8, 0x28304c, 1.1], sun: [0xaec4ff, 2.0] },
  },
};
for (const [key, t] of Object.entries(THEMES)) t.key = key;

export const themeOf = (cfg) => (Object.hasOwn(THEMES, cfg?.theme) ? THEMES[cfg.theme] : THEMES.grass);

// Colour-blind mode (Okabe-Ito based) is a flag set by main.js; both renderers read colours through palette()/teamInfo().
export const view = { cb: false, still: false };
const PALETTES = {
  std: { suit: ["#f2f2f2", "#454556", "#e8453c", "#3c7be8"], dark: ["#b8b8c4", "#262633", "#a32a24", "#2452a8"] },
  cb: { suit: ["#f0e442", "#0072b2", "#d55e00", "#56b4e9"], dark: ["#a89f1c", "#00486f", "#8f3e00", "#2e7fae"] },
};
const dim = (h) => `#${[1, 3, 5].map((i) => Math.round(parseInt(h.slice(i, i + 2), 16) * 0.65).toString(16).padStart(2, "0")).join("")}`;
let custom = null;
// Story mode: suit colours per player index (rest stays standard); colour-blind mode still wins.
export const setSuits = (cols) => {
  const n = cols?.length ?? 0;
  custom = cols && { suit: [...cols, ...PALETTES.std.suit.slice(n)], dark: [...cols.map(dim), ...PALETTES.std.dark.slice(n)] };
};
export const palette = () => (view.cb ? PALETTES.cb : custom ?? PALETTES.std);

const TEAMS_BY = {
  std: [{ name: "Gold", col: "#ffd23c" }, { name: "Cyan", col: "#38d6e8" }],
  cb: [{ name: "Pink", col: "#cc79a7" }, { name: "Green", col: "#009e73" }],
};
export const teamInfo = (t) => { const l = view.cb ? TEAMS_BY.cb : TEAMS_BY.std; return l[t] ?? l[0]; };
// Survival and Most Wanted teams (humans vs enemy or police slots) are not shown as teams: those slots get their own look.
export const teamsOf = (s) => (Array.isArray(s?.cfg?.teams) && s.cfg.mode !== "survival" && s.cfg.mode !== "wanted" ? s.cfg.teams : null);

// Participants who can win rounds: all players, except the enemy slots of survival.
export const humansOf = (s) => s?.cfg?.humans ?? s?.players?.length ?? 0;
export const isFoe = (s, p) => p.id >= humansOf(s);
const FOE = { std: { suit: "#9c1f3a", dark: "#5e1124", ring: "#ff3b30" }, cb: { suit: "#7a3fb0", dark: "#46216a", ring: "#ffffff" } };
const COP = { std: { suit: "#22346e", dark: "#121c40", ring: "#4a8dff", cap: "#141a30" }, cb: { suit: "#2e2e3e", dark: "#16161f", ring: "#ffffff", cap: "#0c0c12" } };
// Enemy slots: survival foes, or the police in Most Wanted (navy, peaked cap, red/blue light).
export const foeLook = (cop = false) => (cop ? (view.cb ? COP.cb : COP.std) : view.cb ? FOE.cb : FOE.std);
export const isCop = (s) => s?.cfg?.mode === "wanted";
export const LIGHTS = ["#ff3b30", "#3c8bff"];
// Which light of the cop siren is lit (0 red, 1 blue): alternates on game time, fixed with reduce motion.
export const sirenPhase = (tick, id = 0) => (view.still ? 0 : ((tick + id * 7) >> 4) & 1);

// Floor/hazard/mode colours shared by both renderers. Teleporter pairs also differ by ring count, spikes by tip height.
export const FLOORC = {
  ice: { base: "#8fd3ff", hi: "#effaff", lo: "#4fa8e0" },
  conv: { base: "#3c3c4c", edge: "#24242f", arrow: "#ffd23c" },
  tele: ["#c06bff", "#2ee6a6", "#ff9a3c", "#ff6ab0"],
  spike: { plate: "#2e2e3a", tip: "#b8b8c8", warn: "#ffb02a", hot: "#ff3b30" },
  hill: "#ffd23c", next: "#ffffff", potato: "#ff8a2a", bank: "#5ee08a", cash: "#7ee06a", star: "#ffd23c", vault: ["#5b6270", "#8d96a8", "#2f343e", "#ffd23c"],
};
export const EVENT_INFO = {
  bombrain: { name: "BOMB RAIN", col: "#ff4a3c" }, itemrain: { name: "ITEM RAIN", col: "#4ade80" }, frenzy: { name: "FRENZY", col: "#ff3d8a" },
  quake: { name: "QUAKE", col: "#d4a060" }, swap: { name: "SWAP", col: "#c06bff" },
};
export const MODE_INFO = {
  classic: { name: "Classic", short: "Classic" },
  hill: { name: "King of the Hill", short: "Hill", banner: "KING OF THE HILL" },
  potato: { name: "Hot Potato", short: "Potato", banner: "HOT POTATO" },
  survival: { name: "Survival", short: "Survival", banner: "SURVIVAL" },
  bank: { name: "Ka-Bank CTF", short: "Ka-Bank", banner: "KA-BANK CTF" },
  wanted: { name: "Most Wanted", short: "Wanted", banner: "MOST WANTED" },
};
export const modeOf = (cfg) => (Object.hasOwn(MODE_INFO, cfg?.mode) ? cfg.mode : "classic");

// 0 retracted, 1 telegraph, 2 deadly; spikeIn counts down to the deadly window.
export function spikePhase(s, i) {
  const v = spikeIn(s, i);
  return v === 0 ? 2 : v <= SPIKE_ON - SPIKE_WARN ? 1 : 0;
}

const secs = (t) => Math.max(1, Math.ceil((t | 0) / 60));

// HUD line for the running chaos event ("" when none).
export function eventText(s) {
  const e = s?.event, info = e && EVENT_INFO[e.type];
  return info ? `${info.name} ${secs(e.on > 0 ? e.on : e.t)}s` : "";
}

// HUD line for the active mode ("" in classic).
export function modeText(s) {
  if (s?.survival) return `WAVE ${s.survival.wave || "1 IN"}${s.survival.wave ? " · NEXT" : ""} ${secs(s.survival.next)}s`;
  if (s?.hill) return `HILL MOVES ${secs(s.hill.t)}s`;
  if (s?.potato) return `POTATO ${secs(s.potato.t)}s`;
  if (s?.bank) return `${bankState(s.bank)} · ${secs(BANK_TIME - s.tick)}s`;
  if (s?.wanted) {
    let n = 0;
    for (const p of s.players) if (p.alive && p.id >= humansOf(s)) n++;
    return `${n ? `COPS ${n}` : "STREETS QUIET"} · ${secs(WANTED_TIME - s.tick)}s`;
  }
  return "";
}

export function bankState(bk) {
  if (bk.carrier >= 0) return "LOOT ON THE MOVE";
  if (bk.bag) return "LOOT DROPPED";
  if (bk.t > 0) return `VAULT RESTOCKS ${secs(bk.t)}s`;
  return `VAULT ${bk.hp | 0}/3`;
}

// Centre line while the local player is down: Most Wanted says why and counts down the respawn.
export function outText(s, id) {
  const w = s?.wanted;
  if (!w || id < 0 || id >= humansOf(s)) return "You're out – spectating";
  return `${w.why?.[id] === 1 ? "BUSTED" : "BLOWN UP"} · back in ${secs(w.resp?.[id])}s`;
}

const CURSE_NAMES = { slow: "SLOW", fast: "HYPER", reverse: "REVERSED", nobomb: "NO BOMBS", auto: "BOMB SPAM" };
export const curseText = (p) => (p?.curse ? `${CURSE_NAMES[p.curse.type] ?? "CURSED"} ${Math.ceil((p.curse.t | 0) / 60)}s` : "");

// HUD rows in display order (team members grouped when teams are on).
// score is -1 when wins do not apply (survival); pts are the hill points, bank deliveries or Most Wanted cash (stars then set, else -1).
export function hudEntries(g) {
  const tm = teamsOf(g.s), n = humansOf(g.s), surv = !!g.s.survival, w = g.s.wanted, hill = g.s.hill?.score ?? g.s.bank?.score ?? w?.cash;
  const rows = [];
  g.s.players.forEach((p, i) => {
    if (i < n) rows.push({ i, alive: p.alive, name: g.names?.[i] ?? "", score: surv ? -1 : Number(g.scores?.[i]) | 0, pts: hill ? hill[i] | 0 : -1, stars: w ? Math.min(5, w.stars?.[i] | 0) : -1, team: tm ? tm[i] : -1 });
  });
  return tm ? rows.sort((a, b) => a.team - b.team || a.i - b.i) : rows;
}

// Special bombs (bomb.ty). Shapes differ too (studs, flat disc, crystal), colour is never the only cue.
export const BOMB_INFO = [null, { name: "CLUSTER", col: "#ffb02a" }, { name: "MINE", col: "#9be36a" }, { name: "ICE", col: "#7ad0ff" }, { name: "MINI", col: "#ff8a2a" }];
export const ICE_FLAME = ["#3a7bd8", "#7ad0ff", "#d6f4ff", "#ffffff"];

// Mines are hidden from rivals: the owner and its team see them, everyone sees one that was triggered. me < 0 (shared screen) sees none.
export const mineSeen = (s, b, me) => b.t <= MINE_DELAY || (me >= 0 && (b.owner === me || (!!s.cfg?.teams && s.cfg.teams[b.owner] === s.cfg.teams[me])));

// HUD facts of one player's extras: ability (name, readiness 0..1, seconds left) and the special bombs held ("" when none).
export function abilityInfo(p) {
  const a = p && ABILITIES[p.ab];
  if (!a) return null;
  const cd = Math.max(0, p.cd | 0);
  return { name: a[1], key: a[0], ready: cd === 0, frac: 1 - cd / a[2], secs: Math.ceil(cd / 60) };
}
export const heldBombs = (p) => (p?.spn > 0 && BOMB_INFO[p.sp] ? { ...BOMB_INFO[p.sp], n: p.spn, ty: p.sp } : null);

// Tile position of a bomb; sliding bombs advance continuously towards the next tile (sc counts ticks since the last hop).
export function bombPos(b, grid) {
  if (!(b.dx || b.dy)) return [b.x, b.y];
  if (grid[(b.y + b.dy) * W + b.x + b.dx]) return [b.x, b.y];
  const f = Math.min(Math.max(b.sc || 0, 0), KICK_EVERY) / KICK_EVERY;
  return [b.x + b.dx * f, b.y + b.dy * f];
}
