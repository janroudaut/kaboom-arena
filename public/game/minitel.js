// "3615 KABOOM" look: the Classic 2D frame re-rendered as a Videotex page (40x25 cells, 2x3 mosaic blocks, 8 colours,
// one ink and one paper colour per cell). Render-side only, never on the wire.
import { outText, modeText, eventText, hudEntries, palette, humansOf } from "./look.js";
import { SUDDEN } from "./sim.js";

export const DISCLAIMER = "Parody. Not affiliated with any telecom operator.";
export const COLS = 40, ROWS = 25, SX = 80, SY = 75, TOP_ROWS = 2;
// Videotex order: index = R | G << 1 | B << 2 (black, red, green, yellow, blue, magenta, cyan, white).
export const VTX = ["#000000", "#ff0000", "#00ff00", "#ffff00", "#0000ff", "#ff00ff", "#00ffff", "#ffffff"];
const RGB = VTX.map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
const CUT = 128;
// Mid greys go to blue rather than splitting into black/white noise: Videotex pages drew their structure in blue.
export function vtxIndex(r, g, b) {
  const hi = Math.max(r, g, b), lo = Math.min(r, g, b);
  if (hi - lo < 48 && hi > 96 && hi < 176) return 4;
  return (r > CUT ? 1 : 0) | (g > CUT ? 2 : 0) | (b > CUT ? 4 : 0);
}
export const vtxHex = (hex) => vtxIndex(...[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
const bits = (a, b) => ((a ^ b) & 1) + (((a ^ b) >> 1) & 1) + ((a ^ b) >> 2);

// One mosaic cell: 6 colour indices (row-major, 2 wide) -> paper | ink << 3 | mask << 6 (mask bit k = block k in ink).
// Videotex allows two colours per cell: the two most frequent survive, others snap to the closer of the two.
const cnt = new Uint8Array(8);
export function clash(c) {
  cnt.fill(0);
  for (let k = 0; k < 6; k++) cnt[c[k]]++;
  let a = c[0], b = -1;
  for (let i = 0; i < 8; i++) if (cnt[i] > cnt[a]) a = i;
  for (let i = 0; i < 8; i++) if (i !== a && cnt[i] && (b < 0 || cnt[i] > cnt[b])) b = i;
  if (b < 0) return a;
  let mask = 0;
  for (let k = 0; k < 6; k++) if (c[k] === b || (c[k] !== a && bits(c[k], b) < bits(c[k], a))) mask |= 1 << k;
  return a | (b << 3) | (mask << 6);
}

// src: RGBA of the 240x224 Classic frame; dst: RGBA of the 80x75 block image. Text rows stay black; the arena
// (y 16..224 in src) is resampled onto block rows 6..74, a 3x3 average per block.
const six = new Uint8Array(6);
export function mosaic(src, dst, sw = 240, sh = 224) {
  const top = TOP_ROWS * 3, ah = SY - top, sy0 = sh - 208;
  dst.fill(0);
  for (let i = 3; i < dst.length; i += 4) dst[i] = 255;
  for (let r = TOP_ROWS; r < ROWS; r++) {
    for (let col = 0; col < COLS; col++) {
      for (let k = 0; k < 6; k++) {
        const bx = col * 2 + (k & 1), by = r * 3 + (k >> 1);
        const x = Math.min(sw - 1, Math.floor(((bx + 0.5) * sw) / SX)), y = Math.min(sh - 1, sy0 + Math.floor(((by - top + 0.5) * 208) / ah));
        let rr = 0, gg = 0, b = 0;
        for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
          const o = (Math.min(sh - 1, Math.max(0, y + j)) * sw + Math.min(sw - 1, Math.max(0, x + i))) * 4;
          rr += src[o]; gg += src[o + 1]; b += src[o + 2];
        }
        six[k] = vtxIndex(rr / 9, gg / 9, b / 9);
      }
      const v = clash(six), paper = v & 7, ink = (v >> 3) & 7, mask = v >> 6;
      for (let k = 0; k < 6; k++) {
        const o = ((r * 3 + (k >> 1)) * SX + col * 2 + (k & 1)) * 4, rgb = RGB[(mask >> k) & 1 ? ink : paper];
        dst[o] = rgb[0]; dst[o + 1] = rgb[1]; dst[o + 2] = rgb[2];
      }
    }
  }
  return dst;
}

// Billing gag. The meter runs on game time (stops on pause); the blue box zeroes the total.
export const RATE = 2.23;
export const fr = (x) => `${(Math.round(Math.max(0, +x || 0) * 100) / 100).toFixed(2).replace(".", ",")} F`;
export const costOf = (ms, rate = RATE) => Math.floor((Math.max(0, +ms || 0) / 60000) * rate * 100) / 100;
export const mmss = (ms) => { const s = Math.floor(Math.max(0, +ms || 0) / 1000); return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`; };
export const meterText = (ms) => `Connexion facturée ${RATE.toFixed(2).replace(".", ",")} F/min`.padEnd(30) + fr(costOf(ms)).padStart(8);
export function billOf(ms) {
  const c = costOf(ms);
  return [
    ["Service", "3615 KABOOM"],
    ["Durée", mmss(ms)],
    ["Tarif", `${fr(RATE)}/min`],
    ["Montant", fr(c)],
    ["Remise boîte bleue", `-${fr(c)}`],
    ["TOTAL À PAYER", fr(0)],
  ];
}

// Round start: the page draws row by row ("1200 bauds", sped up to about a second). Reduce motion shows it at once.
export const ROW_MS = 40;
export const rowsShown = (ms, still) => (still ? ROWS : Math.min(ROWS, Math.floor(Math.max(0, ms) / ROW_MS)));

// Connection splash timeline (ms): blue box whistle + MF, 3615 KABOOM typed, Connexion... squeal, then the service page.
export const STEPS = [["box", 0], ["dial", 1900], ["connect", 3300], ["page", 6000]];
export const DIAL = "3615 KABOOM", TYPE_MS = 90;
export const SOUNDS = [["bluebox", 0], ["mf", 1100], ["v23", 3300], ["modem", 4600]];
export function stepAt(ms) {
  let i = 0;
  while (i + 1 < STEPS.length && ms >= STEPS[i + 1][1]) i++;
  const [name, at] = STEPS[i];
  return { name, i, typed: name === "dial" ? Math.min(DIAL.length, Math.floor((ms - at) / TYPE_MS)) : name === "box" ? 0 : DIAL.length };
}

// Canvas glue. draw: render.js draw; extras(c, g): bubbles and emotes drawn over the page.
export function createVideotex(draw, extras) {
  let off = null, oc, blk, bc, img, start = -1, seen = -1, built = -99;
  const font = (px) => `${px}px "Press Start 2P", monospace`;
  const CH = 224 / ROWS, CWD = 6;
  function text(c, str, col, row, ink, paper = "#000", tall = false) {
    const h = tall ? CH * 2 : CH;
    c.fillStyle = paper;
    c.fillRect(col * CWD, row * CH, str.length * CWD, h);
    c.fillStyle = ink;
    c.save();
    c.translate(col * CWD, row * CH + h - (tall ? 3 : 1.5));
    if (tall) c.scale(1, 2);
    c.fillText(str, 0, 0);
    c.restore();
  }
  const center = (c, str, row, ink, tall) => { const s = str.slice(0, COLS); text(c, s, Math.floor((COLS - s.length) / 2), row, ink, "#000", tall); };
  const inkOf = (hex) => { const i = vtxHex(hex); return VTX[i || 7]; };
  return {
    // A new match restarts nothing here: the meter lives in main.js (guests rebuild g on every snapshot).
    frame(c, g, t, still, meterMs) {
      if (!off) {
        off = Object.assign(document.createElement("canvas"), { width: c.canvas.width, height: c.canvas.height });
        oc = off.getContext("2d", { willReadFrequently: true });
        blk = Object.assign(document.createElement("canvas"), { width: SX, height: SY });
        bc = blk.getContext("2d");
        img = bc.createImageData(SX, SY);
      }
      const s = g.s;
      if (s.tick < seen || start < 0) start = t;
      seen = s.tick;
      // getImageData allocates a full frame: rebuild the mosaic at 15 Hz (also the 1200-baud feel).
      if (s.tick - built >= 4 || s.tick < built) {
        built = s.tick;
        draw(oc, { ...g, banner: "", call: null, bub: null, emo: null, bare: true });
        mosaic(oc.getImageData(0, 0, off.width, off.height).data, img.data, off.width, off.height);
        bc.putImageData(img, 0, 0);
      }
      c.save();
      c.imageSmoothingEnabled = false;
      c.drawImage(blk, 0, 0, c.canvas.width, c.canvas.height);
      c.font = font(6);
      c.textAlign = "left";
      text(c, meterText(meterMs).padEnd(COLS - 1) + "C", 0, 0, "#fff");
      const rows = hudEntries(g), w = Math.floor(COLS / Math.max(1, rows.length)), suit = palette().suit;
      rows.forEach((e, k) => {
        const sc = e.score < 0 ? "" : e.pts >= 0 ? `${e.score}·${e.pts}` : `${e.score}`;
        const label = `${e.i + 1}${e.name ? ":" + e.name : ""}`.slice(0, Math.max(1, w - sc.length - 2)) + " " + sc;
        const ink = e.alive ? inkOf(suit[e.i]) : VTX[4];
        if (e.i === g.me) text(c, label.padEnd(w - 1), k * w, 1, "#000", ink);
        else text(c, label, k * w, 1, ink);
      });
      const nh = humansOf(s);
      for (const p of s.players) {
        if (!p.alive || p.dormant || p.id >= nh) continue;
        const col = Math.min(COLS - 1, Math.max(0, Math.floor(p.x / CWD))), row = Math.max(TOP_ROWS, TOP_ROWS + Math.floor(((p.y - 13) * (ROWS - TOP_ROWS)) / 208));
        text(c, String(p.id + 1), col, row, inkOf(suit[p.id]));
      }
      const low = g.me >= 0 && !s.done && s.players[g.me]?.alive === false ? outText(s, g.me) : s.tick >= SUDDEN - 300 && s.cfg?.suddenDeath !== false ? (s.tick >= SUDDEN ? "SUDDEN DEATH" : "SUDDEN DEATH SOON") : modeText(s);
      const ev = eventText(s);
      if (low) text(c, low.slice(0, COLS), 0, ROWS - 1, "#ff0");
      if (ev && (!low || low.length + ev.length < COLS)) text(c, ev, COLS - ev.length, ROWS - 1, "#0ff");
      if (g.call) center(c, ` ${g.call.text} `, 7, "#ff0", true);
      if (g.banner) center(c, ` ${g.banner} `, 11, "#fff", true);
      c.restore();
      extras(c, g);
      const shown = rowsShown(t - start, still);
      if (shown < ROWS) {
        c.fillStyle = "#000";
        c.fillRect(0, shown * CH, c.canvas.width, c.canvas.height);
        c.fillStyle = "#fff";
        c.fillRect(0, shown * CH + 1, CWD, CH - 2);
      }
    },
  };
}

// Connection splash, once per session, only after a click on the 3615 button. Any key or tap skips; on the service
// page Envoi (Enter) starts a solo match, Sommaire and Connexion/Fin (Esc) go back to the menu.
export function bootMinitel({ reduced, busy, sound, start }) {
  try { if (sessionStorage.getItem("minitelsplash") === "1") return; sessionStorage.setItem("minitelsplash", "1"); } catch {}
  if (busy() || document.getElementById("vtxsplash")) return;
  const el = Object.assign(document.createElement("div"), { id: "vtxsplash", tabIndex: -1 });
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-label", "3615 KABOOM connection (parody)");
  const scr = Object.assign(document.createElement("div"), { className: "scr" });
  const keys = Object.assign(document.createElement("div"), { className: "keys" });
  const foot = Object.assign(document.createElement("small"), { textContent: `${DISCLAIMER} Press any key or tap to skip.` });
  el.append(scr, keys, foot);
  document.activeElement?.blur?.();
  document.body.append(el);
  el.focus();
  const timers = [];
  const done = () => {
    timers.forEach(clearTimeout);
    removeEventListener("keydown", onKey, true);
    el.remove();
  };
  const key = (label, fn) => {
    const b = Object.assign(document.createElement("button"), { textContent: label });
    b.onpointerdown = (e) => e.stopPropagation();
    b.onclick = () => { done(); fn?.(); };
    return b;
  };
  let page = false;
  function onKey(e) {
    e.preventDefault();
    e.stopPropagation();
    done();
    if (page && e.key === "Enter") start();
  }
  addEventListener("keydown", onKey, true);
  el.addEventListener("pointerdown", done);
  const line = (txt, cls = "") => Object.assign(document.createElement("p"), { textContent: txt, className: cls });
  const status = (c) => line(c.padStart(COLS), "st");
  function show(name, typed) {
    if (name === "box") {
      const box = Object.assign(document.createElement("div"), { className: "box" });
      for (const k of ["1", "2", "3", "4", "5", "6", "7", "8", "9", "KP", "0", "ST", "2600"]) box.append(Object.assign(document.createElement("i"), { textContent: k }));
      scr.replaceChildren(box, line("2600 Hz... KP 3615 ST", "y"));
    } else if (name === "dial") scr.replaceChildren(status("F"), line(""), line(DIAL.slice(0, typed) + "_", "w"));
    else if (name === "connect") scr.replaceChildren(status("F"), line(""), line(DIAL, "w"), line(""), line("Connexion...", "c"));
    else {
      page = true;
      scr.replaceChildren(status("C"), line("KABOOM ARENA", "dh y"), line("le service qui fait boum", "c"), line(""), line("ENVOI           jouer (start)", "w"), line("SOMMAIRE        menu", "w"), line("CONNEXION/FIN   quitter (quit)", "w"), line(""), line(`Connexion facturée ${fr(RATE)}/min`, "g"));
      keys.replaceChildren(key("Sommaire"), key("Connexion/Fin"), key("Envoi", start));
      timers.push(setTimeout(done, 12000));
    }
  }
  if (reduced()) return show("page");
  const t0 = performance.now();
  for (const [name, at] of SOUNDS) timers.push(setTimeout(() => sound(name), at));
  let last = "";
  const tick = () => {
    const st = stepAt(performance.now() - t0), id = `${st.name}${st.typed}`;
    if (id !== last) { last = id; show(st.name, st.typed); }
    if (st.name !== "page") timers.push(setTimeout(tick, 45));
  };
  tick();
}
