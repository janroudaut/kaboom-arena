// VHS overlay state for replay playback. Pure: main.js feeds it elapsed ms and writes the result to the DOM.
export const GAG = "JAN 01 1997 12:00 AM";
export const SEEK_MS = 700;
const MON = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

export function stamp(ts) {
  const d = new Date(ts);
  if (!(ts > 0) || Number.isNaN(d.getTime())) return GAG;
  const h = d.getHours(), m = d.getMinutes();
  return `${MON[d.getMonth()]} ${String(d.getDate()).padStart(2, "0")} ${d.getFullYear()} ${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

export function createVhs() {
  const v = { t: 0, until: 0, label: "", cursor: true, band: 0, bandH: 0, jx: 0, noise: 0 };
  // Cheap deterministic jitter in -1..1 from a 50 ms slot.
  const wob = (slot) => ((Math.imul(slot, 2654435761) >>> 16) & 255) / 127.5 - 1;
  return {
    v,
    seek() { v.until = v.t + SEEK_MS; },
    // Returns the same object every call: label, blinking cursor, tracking band (y 0..1, height 0..1), horizontal jitter in px.
    step(dt, { paused, speed, still }) {
      v.t += dt;
      const seeking = v.t < v.until, fast = seeking || speed > 1, slot = (v.t / 50) | 0;
      v.label = paused && !seeking ? "PAUSE ||" : fast ? "▶▶" : speed < 1 ? "SLOW ▶" : "PLAY ▶";
      v.cursor = still || ((v.t / 500) | 0) % 2 === 0;
      v.band = still ? 0.82 : (v.t / (seeking ? 1500 : 9000)) % 1;
      v.bandH = seeking ? 0.14 : paused ? 0.06 : 0.035;
      v.jx = still ? 0 : seeking ? Math.round(wob(slot) * 6) : paused ? Math.round(wob(slot) * 2) : 0;
      v.noise = still ? 0 : slot % 4;
      return v;
    },
  };
}
