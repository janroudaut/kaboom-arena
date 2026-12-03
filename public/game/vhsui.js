import { createVhs, stamp } from "./vhs.js";

// DOM glue for the replay VHS overlay (#vhs in play/index.html): writes only what changed since the last frame.
export function createVhsUi(root = document.getElementById("game")) {
  const el = root.querySelector("#vhs"), lbl = el.querySelector(".lbl"), stampEl = el.querySelector(".stamp"), band = el.querySelector(".band");
  const vhs = createVhs();
  let on = false, text = "", cur = true, y = -1, h = -1, jx = 0, noise = -1;
  const set = (v) => {
    if (v === on) return;
    on = v;
    el.hidden = !v;
    root.classList.toggle("vhs", v);
    if (!v) root.style.removeProperty("--vj");
  };
  return {
    start(ts) { stampEl.textContent = stamp(ts); vhs.seek(); },
    seek: vhs.seek,
    step(dt, enabled, st) {
      set(enabled);
      if (!enabled) return;
      const v = vhs.step(dt, st), t = v.label + (v.cursor ? "█" : " ");
      if (t !== text) { text = t; lbl.textContent = t; }
      const by = Math.round(v.band * 400) / 4;
      if (by !== y || v.bandH !== h) { y = by; h = v.bandH; band.style.top = `${by}%`; band.style.height = `${v.bandH * 100}%`; }
      if (v.jx !== jx) { jx = v.jx; root.style.setProperty("--vj", `${jx}px`); }
      if (v.noise !== noise) { noise = v.noise; el.style.setProperty("--vn", `${noise * 37}px`); }
    },
  };
}
