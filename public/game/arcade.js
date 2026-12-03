// "Arcade" look: coin-op cabinet gags over the Classic 2D renderer. Render-side only, never on the wire.
import { createCadence } from "./dlss6.js";

export const DISCLAIMER = "Parody. Not affiliated with any arcade maker.";
export const READY_TICKS = 90, CONT_STEP = 450, BLINK = 500;
const PIX = (n) => `${n}px "Press Start 2P", monospace`;

export const hiText = (n) => `HI ${String(Math.min(999999, Math.max(0, Math.floor(+n) || 0))).padStart(6, "0")}`;
// Top of the hall of fame Daily table (`fame.js` shape), else the best of the Daily store (`daily.js` shape, no initials).
export function hiOf(st, fame) {
  const top = fame?.t?.daily?.[0], best = Object.values(st?.days ?? {}).reduce((m, d) => Math.max(m, +d?.best || 0), 0);
  return top && top.v >= best ? { v: top.v, who: top.i } : { v: best, who: "" };
}
export const blinkOn = (t, still) => still || Math.floor(t / BLINK) % 2 === 0;

export const createArcade = (rand = Math.random) => ({ credits: 0, cont: -1, skip: false, tick: -1, bulb: -1e9, cad: createCadence({ bulb: [7000, 16000] }, 6000, rand) });
export function coin(a) {
  if (a.credits >= 9) return false;
  a.credits++;
  return true;
}
export const creditText = (a) => (a.credits ? `CREDIT ${a.credits}` : "");
export const skip = (a) => a.cont >= 0 && !a.skip && (a.skip = true);

// What to show this frame (the rematch overlay carries its own GAME OVER title). t: game clock in ms (stops on pause). solo: offline solo match, the only place CONTINUE runs.
export function overlay(a, g, t, solo) {
  const s = g.s;
  if (s.tick < a.tick) { a.cont = -1; a.skip = false; }
  a.tick = s.tick;
  if (g.rematch) return {};
  if (g.over) return g.story ? {} : { over: true };
  const out = {};
  if (s.tick < READY_TICKS && !s.done) out.ready = g.me >= 0 ? `PLAYER ${g.me + 1} READY` : "PLAYERS READY";
  const p = g.me >= 0 && s.players[g.me];
  if (solo && p && !p.alive && !s.done && !s.survival && !s.wanted && !a.skip) {
    if (a.cont < 0) a.cont = t;
    const n = 9 - Math.floor((t - a.cont) / CONT_STEP);
    if (n >= 0) out.cont = n;
    else a.skip = true;
  }
  return out;
}

// One marquee letter is a dying bulb: a short stutter now and then, on game time.
export function bulbOff(a, t, still) {
  if (still) return false;
  if (a.cad.due("bulb", t)) a.bulb = t;
  const d = t - a.bulb;
  return d < 720 && Math.floor(d / 90) % 2 === 0;
}

let vig = null;
function text(c, str, x, y, size, col) {
  c.font = PIX(size);
  c.fillStyle = "#000";
  c.fillText(str, x + 1, y + 1);
  c.fillStyle = col;
  c.fillText(str, x, y);
}

// Drawn after render.js draw() and before the palette pass, so CGA/EGA/VGA quantise it too.
export function drawArcade(c, ov, t, still) {
  const CW = c.canvas.width, CH = c.canvas.height;
  c.save();
  c.textAlign = "center";
  if (ov.ready) text(c, ov.ready, CW / 2, CH * 0.24, 8, blinkOn(t, still) ? "#ffd23c" : "#fff");
  if (ov.cont !== undefined) {
    c.fillStyle = "#000a";
    c.fillRect(0, 16, CW, CH - 16);
    text(c, "CONTINUE?", CW / 2, CH * 0.52, 12, "#4af2ff");
    text(c, String(ov.cont), CW / 2, CH * 0.75, 32, "#ffd23c");
    text(c, "ANY KEY", CW / 2, CH * 0.88, 8, "#fff");
  }
  if (ov.over) {
    c.fillStyle = "#000c";
    c.fillRect(CW / 2 - 70, CH * 0.7 - 18, 140, 30);
    text(c, "GAME OVER", CW / 2, CH * 0.7 + 2, 12, "#e8453c");
  }
  if (!vig) {
    vig = c.createRadialGradient(CW / 2, CH / 2, CH * 0.35, CW / 2, CH / 2, CH * 0.85);
    vig.addColorStop(0, "#0000");
    vig.addColorStop(1, "#000b");
  }
  c.fillStyle = vig;
  c.fillRect(0, 0, CW, CH);
  c.restore();
}

// Attract-mode line over the home background bot match (home.js); blinks on that match's ticks.
export const attractText = (credits, tick, still) => (credits ? `CREDIT ${credits}` : blinkOn(tick * (1000 / 60), still) ? "INSERT COIN" : "");

export const BOOT_LINES = ["KABOOM ARENA  BOARD REV. B", "", "RAM CHECK ........ OK", "ROM CHECK ........ OK", "SOUND ............ OK", "COIN MECH ........ FREE PLAY", "", "© 199X KABOOM WORKS"];

// Power-on self test, once per session, only after a click on the Arcade button. Any key or tap skips.
export function bootArcade({ reduced, busy, chime }) {
  try { if (sessionStorage.getItem("arcadesplash") === "1") return; sessionStorage.setItem("arcadesplash", "1"); } catch {}
  if (busy() || document.getElementById("arcsplash")) return;
  const el = Object.assign(document.createElement("div"), { id: "arcsplash", tabIndex: -1 });
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-label", "Arcade power-on test (parody)");
  el.style.cssText = "position:fixed;inset:0;z-index:60;display:flex;flex-direction:column;justify-content:center;gap:10px;padding:24px max(24px,12vw);background:#000;color:#5f5;font:clamp(9px,2.4vw,16px)/1.6 'Press Start 2P',monospace;white-space:pre-wrap";
  const pre = document.createElement("div"), foot = document.createElement("small");
  foot.style.cssText = "color:#8a8;font:12px/1.5 system-ui,sans-serif";
  foot.textContent = `${DISCLAIMER} Press any key or tap to skip.`;
  el.append(pre, foot);
  document.activeElement?.blur?.();
  document.body.append(el);
  el.focus();
  let timer = 0, n = 0;
  const done = () => {
    clearTimeout(timer);
    removeEventListener("keydown", skipKey, true);
    el.remove();
  };
  const skipKey = (e) => { e.preventDefault(); e.stopPropagation(); done(); };
  addEventListener("keydown", skipKey, true);
  el.addEventListener("pointerdown", done);
  if (reduced()) {
    pre.textContent = BOOT_LINES.join("\n");
    chime?.();
    timer = setTimeout(done, 1800);
    return;
  }
  const line = () => {
    pre.textContent = BOOT_LINES.slice(0, ++n).join("\n");
    if (n < BOOT_LINES.length) timer = setTimeout(line, 260);
    else { chime?.(); timer = setTimeout(done, 1200); }
  };
  line();
}
