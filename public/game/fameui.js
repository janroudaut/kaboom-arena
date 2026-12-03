import { TABLES, TABLE, load, save, add, rankOf, show, entry, initials, press, CHARS } from "./fame.js";
import { dayKey, prevKey } from "./daily.js";

const $ = (id) => document.getElementById(id);
const el = (tag, props) => Object.assign(document.createElement(tag), props);
const INIT_RE = /^[A-Z0-9.]{3}$/;

// Rows: { i, v (already formatted), x, me }. Everything goes through textContent: world rows come from the network.
function rows(list, items, empty) {
  if (!items.length) return list.replaceChildren(el("li", { className: "empty", textContent: empty }));
  list.replaceChildren(...items.map((r) => {
    const li = el("li", { className: r.me ? "me" : "" });
    li.append(el("span", { textContent: r.i }), el("span", { className: "v", textContent: r.v }), el("small", { textContent: r.x ?? "" }));
    return li;
  }));
}

const cleanTop = (top) => (Array.isArray(top) ? top : []).slice(0, 100)
  .filter((r) => r && INIT_RE.test(r.i) && Number.isInteger(r.s) && r.s >= 0)
  .map((r) => ({ i: r.i, v: String(r.s), x: typeof r.l === "string" ? r.l.replace(/[\p{C}]+/gu, " ").slice(0, 40) : "" }));

const SUBMIT_ERR = {
  rate: "That is a lot of submissions. Give it a few minutes and try again.",
  busy: "The board is checking another run right now. Try again in a moment.",
  time: "This run is too long for the server to check in time. Your local score is safe.",
  size: "This run is longer than the server can check (5 minutes of play). Your local score is safe.",
  bad: "Only today's or yesterday's challenge can be submitted.",
  check: "The server replayed your run and got a different result, so it was not posted. Your local score is safe.",
  net: "No connection to the board right now. Your local score is safe.",
};

export function createFameUi({ storage, layer, onShow, sfx = () => {}, now = Date.now }) {
  let tab = "daily", day = 0, world = null, ask = null;

  // ---- World board (Daily only) -------------------------------------------------------------------------------------

  async function board(date) {
    try {
      const r = await fetch(`/fame.json?date=${encodeURIComponent(date)}`, { headers: { accept: "application/json" } });
      if (!r.ok) { if (r.status === 404) world = false; return null; }
      const top = cleanTop((await r.json())?.top);
      world = true;
      return top;
    } catch {
      return null;
    }
  }
  const worldOn = async () => world ?? ((await board(dayKey(now()))) !== null || world === true);

  async function submit(date, init, replay, score) {
    try {
      const r = await fetch("/fame", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ date, initials: init, score, replay }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok && Number.isInteger(j.score)) return { ok: true, text: `Checked by the server: ${j.score} pts${Number.isInteger(j.rank) ? `, #${j.rank} today` : ""}.${j.best > j.score ? ` Your best under ${init} stays ${j.best}.` : ""}` };
      return { ok: false, text: SUBMIT_ERR[r.status === 429 ? "rate" : r.status === 503 ? j.error === "time" ? "time" : "busy" : r.status === 413 || j.error === "long" ? "size" : j.error === "bad" ? "bad" : "check"] };
    } catch {
      return { ok: false, text: SUBMIT_ERR.net };
    }
  }

  // ---- screen -------------------------------------------------------------------------------------------------------

  async function render() {
    const tabs = [...TABLES.map((t) => [t.id, t.name]), ...((await worldOn()) ? [["world", "World"]] : [])];
    $("fameTabs").replaceChildren(...tabs.map(([id, name]) => {
      const b = el("button", { className: "chip", textContent: name, onclick: () => { tab = id; render(); } });
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", String(id === tab));
      return b;
    }));
    $("fameDays").hidden = tab !== "world";
    for (const b of $("fameDays").children) b.setAttribute("aria-pressed", String(+b.dataset.day === day));
    if (tab === "world") {
      const date = day ? prevKey(dayKey(now())) : dayKey(now());
      $("fameNote").textContent = `Daily challenge of ${date} (UTC), checked by the server.`;
      rows($("fameList"), (await board(date)) ?? [], "Nobody yet. Finish today's Daily and submit it!");
      return;
    }
    const t = TABLE[tab], st = load(storage);
    $("fameNote").textContent = t.low ? "Fastest full Story run, in game time (all fights and retries)." : t.id === "streak" ? "Solo matches won in a row, counted when the streak ends." : `Best ${t.unit === "$" ? "cash" : t.id === "daily" ? "score" : t.unit} in one ${t.id === "daily" ? "Daily run" : "solo match"}.`;
    rows($("fameList"), st.t[tab].map((e) => ({ i: e.i, v: show(tab, e.v), x: [e.x, e.d].filter(Boolean).join(" · ") })), "Empty. Your initials could be the first.");
  }
  for (const b of $("fameDays").children) b.onclick = () => { day = +b.dataset.day; render(); };

  // ---- initials entry overlay -----------------------------------------------------------------------------------------

  function paint() {
    const box = document.querySelector(".fe-letters");
    box.replaceChildren(...ask.e.c.map((k, i) => {
      const d = el("div", { className: i === ask.e.pos ? "on" : "" });
      const up = el("button", { className: "alt", textContent: "▲", onclick: () => key("up", i) }), dn = el("button", { className: "alt", textContent: "▼", onclick: () => key("down", i) });
      up.setAttribute("aria-label", "Next letter"); dn.setAttribute("aria-label", "Previous letter");
      d.append(up, el("b", { textContent: CHARS[k], onclick: () => { ask.e.pos = i; paint(); } }), dn);
      return d;
    }));
    box.setAttribute("aria-label", `Your initials: ${initials(ask.e)}, letter ${ask.e.pos + 1} of 3`);
  }

  function key(k, at) {
    if (!ask || ask.e.done || $("feAsk").hidden) return;
    if (at !== undefined) ask.e.pos = at;
    press(ask.e, k);
    sfx("blip");
    if (ask.e.done) return ask.resolve(initials(ask.e));
    paint();
  }

  function close() {
    if (!ask) return;
    const a = ask;
    ask = null;
    $("fameEntry").hidden = true;
    layer.close();
    a.resolve(null);
    a.after?.();
  }

  // Resolves with the initials, or null when skipped. The overlay stays open for the result view.
  function askInitials(title, sub, after) {
    if (ask) close();
    return new Promise((resolve) => {
      ask = { e: entry(load(storage).last), resolve: (v) => { if (ask) ask.resolve = () => {}; resolve(v); }, after };
      $("feTitle").textContent = title;
      $("feSub").textContent = sub;
      $("feMsg").textContent = "";
      $("feAsk").hidden = false;
      $("feDone").hidden = true;
      $("feClose").textContent = "Skip";
      $("fameEntry").hidden = false;
      layer.open();
      paint();
      $("feOk").focus();
    });
  }

  function result(id, at, upload) {
    const st = load(storage);
    $("feAsk").hidden = true;
    $("feDone").hidden = false;
    $("feClose").textContent = "Continue";
    rows($("feList"), st.t[id].map((e, k) => ({ i: e.i, v: show(id, e.v), x: e.x ?? e.d, me: k === at })), "");
    $("feSubmit").hidden = !upload;
    $("feSubmit").disabled = false;
    $("feSubmit").onclick = async () => {
      $("feSubmit").disabled = true;
      $("feMsg").textContent = "Sending your run to the server, it replays every input…";
      const r = await upload();
      $("feMsg").textContent = r.text;
      $("feSubmit").hidden = r.ok;
      $("feSubmit").disabled = false;
    };
    $("feClose").focus();
  }

  $("feOk").onclick = () => key("ok");
  $("feBack").onclick = () => key("back");
  $("feClose").onclick = close;
  addEventListener("keydown", (e) => {
    if (!ask) return;
    e.stopImmediatePropagation();
    if (e.code === "Escape") { e.preventDefault(); return close(); }
    if ($("feAsk").hidden || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", Enter: "ok", NumpadEnter: "ok", Backspace: "back" }[e.code] ?? (e.key.length === 1 ? e.key : null);
    if (k === null || (k.length === 1 && !CHARS.includes(k.toUpperCase()))) return;
    e.preventDefault();
    if (!e.repeat || k.length > 2) key(k);
  }, true);

  // A finished result: asks for initials when it makes a table, then shows the table. upload (Daily) adds Submit.
  // after runs when the box closes (the next offer).
  async function offer(id, v, x, upload, after) {
    if (!TABLE[id] || rankOf(load(storage), id, v) < 0) return false;
    const t = TABLE[id], init = await askInitials("NEW HIGH SCORE", `${t.name}: ${show(id, v)}${t.unit === "time" || t.unit === "$" ? "" : ` ${t.unit}`}. Enter your initials.`, after);
    if (!init) return true;
    const st = load(storage), at = add(st, id, { i: init, v, d: dayKey(now()), ...(x ? { x } : {}) });
    save(storage, st);
    result(id, at, upload && (() => upload(init)));
    return true;
  }

  // Daily world submit without a local entry: initials first, then the server answer in the same box.
  async function send(date, replay, score) {
    const init = await askInitials("WORLD BOARD", `Daily ${date}: ${score} pts. Initials to show on the board.`);
    if (!init) return;
    const st = load(storage);
    st.last = init;
    save(storage, st);
    $("feAsk").hidden = true;
    $("feDone").hidden = false;
    $("feList").replaceChildren();
    $("feSubmit").hidden = true;
    $("feClose").textContent = "Continue";
    $("feMsg").textContent = "Sending your run to the server, it replays every input…";
    const r = await submit(date, init, replay, score);
    $("feMsg").textContent = r.text;
    const top = await board(date);
    if (top) rows($("feList"), top.slice(0, 10).map((x) => ({ ...x, me: x.i === init })), "");
    $("feClose").focus();
  }

  return {
    open(t) { if (t) tab = t; day = 0; render(); onShow(); },
    render,
    offer,
    send,
    submit,
    board,
    worldOn,
    isOpen: () => !!ask,
    close,
    nav(dx, dy) { if (ask) key(dy < 0 ? "up" : dy > 0 ? "down" : dx < 0 ? "left" : "right"); },
    press() { if (!ask) return false; if ($("feAsk").hidden) close(); else key("ok"); return true; },
  };
}
