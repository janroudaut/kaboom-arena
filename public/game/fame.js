// Local hall of fame (localStorage `fame`, storage injected) and the arcade three-initials entry. Pure.

export const CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.";
export const KEEP = 10;
const INIT_RE = /^[A-Z0-9.]{3}$/, KEY_RE = /^\d{4}-\d\d-\d\d$/;

// low: smaller is better (story clear time, in game ticks).
export const TABLES = [
  { id: "daily", name: "Daily", unit: "pts" },
  { id: "survival", name: "Survival", unit: "waves" },
  { id: "wanted", name: "Most Wanted", unit: "$" },
  { id: "bank", name: "Ka-Bank", unit: "bags" },
  { id: "hill", name: "Hill", unit: "pts" },
  { id: "story", name: "Story", unit: "time", low: true },
  { id: "streak", name: "Win streak", unit: "wins" },
];
export const TABLE = Object.fromEntries(TABLES.map((t) => [t.id, t]));

export const fresh = () => ({ last: "AAA", run: 0, t: Object.fromEntries(TABLES.map((t) => [t.id, []])) });

export function sanitize(o) {
  const st = fresh();
  if (!o || typeof o !== "object") return st;
  if (INIT_RE.test(o.last)) st.last = o.last;
  if (Number.isInteger(o.run) && o.run >= 0 && o.run < 1e6) st.run = o.run;
  for (const t of TABLES) {
    const rows = Array.isArray(o.t?.[t.id]) ? o.t[t.id] : [];
    for (const e of rows.slice(0, KEEP)) {
      if (!e || !INIT_RE.test(e.i) || !Number.isInteger(e.v) || e.v < 0 || e.v > 1e9 || !KEY_RE.test(e.d)) continue;
      st.t[t.id].push({ i: e.i, v: e.v, d: e.d, ...(typeof e.x === "string" && e.x ? { x: e.x.slice(0, 24) } : {}) });
    }
    st.t[t.id].sort((a, b) => (t.low ? a.v - b.v : b.v - a.v));
  }
  return st;
}

export function load(storage) {
  try { return sanitize(JSON.parse(storage.getItem("fame"))); } catch { return fresh(); }
}
export function save(storage, st) {
  try { storage.setItem("fame", JSON.stringify(st)); } catch {}
}

// Rank (0-based) a value would take, or -1. Ties go below the older entries, the arcade way.
export function rankOf(st, id, v) {
  const t = TABLE[id], rows = st.t[id];
  if (!t || !Number.isInteger(v) || v <= 0) return -1;
  const k = rows.findIndex((e) => (t.low ? v < e.v : v > e.v));
  const at = k < 0 ? rows.length : k;
  return at < KEEP ? at : -1;
}

export function add(st, id, entry) {
  const at = rankOf(st, id, entry.v);
  if (at < 0) return -1;
  st.t[id].splice(at, 0, entry);
  st.t[id].length = Math.min(st.t[id].length, KEEP);
  if (INIT_RE.test(entry.i)) st.last = entry.i;
  return at;
}

export const show = (id, v) => {
  if (id !== "story") return TABLE[id]?.unit === "$" ? `$${v}` : String(v);
  const s = Math.floor(v / 60);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

// Table and value a finished solo round adds to (summed over the rounds of a match), or null.
export function roundValue(s) {
  const m = s.cfg?.mode;
  if (m === "survival") return { id: "survival", v: s.survival?.wave | 0 };
  if (m === "wanted") return { id: "wanted", v: s.wanted?.cash[0] | 0 };
  if (m === "bank") return { id: "bank", v: s.bank?.score[0] | 0 };
  if (m === "hill") return { id: "hill", v: s.hill?.score[0] | 0 };
  return null;
}

// Solo win streak: returns the streak that just ended (a loss), else 0.
export function streak(st, won) {
  if (won) { st.run++; return 0; }
  const ended = st.run;
  st.run = 0;
  return ended;
}

// ---- initials entry: up/down cycle the letter, left/right move, a typed character sets it, ok confirms ----

export const entry = (last = "AAA") => ({ c: [...(INIT_RE.test(last) ? last : "AAA")].map((ch) => CHARS.indexOf(ch)), pos: 0, done: false });
export const initials = (e) => e.c.map((k) => CHARS[k]).join("");

export function press(e, key) {
  if (e.done) return e;
  const n = CHARS.length;
  if (key === "up") e.c[e.pos] = (e.c[e.pos] + 1) % n;
  else if (key === "down") e.c[e.pos] = (e.c[e.pos] + n - 1) % n;
  else if (key === "left" || key === "back") e.pos = Math.max(0, e.pos - 1);
  else if (key === "right") e.pos = Math.min(2, e.pos + 1);
  else if (key === "ok") { if (e.pos === 2) e.done = true; else e.pos++; }
  else if (typeof key === "string" && key.length === 1 && CHARS.includes(key.toUpperCase())) {
    e.c[e.pos] = CHARS.indexOf(key.toUpperCase());
    if (e.pos < 2) e.pos++;
  }
  return e;
}
