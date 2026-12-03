import * as THREE from "three";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { W, H, T } from "./sim.js";
import { createObserver } from "./fx.js";
import { createGovernor, createCadence } from "./dlss6.js";
import { teamsOf } from "./look.js";
import { BAYER4, lowRes, snapGrid, GRADE_GAIN, GRADE_LIFT, hdPasses, yawOf, easeYaw, chasePose, markOccluders, CHASE, CHASE_TALL, tipOf, MEMCARD, QTE, trophyText, DISCLAIMER, splashState, LOOK_NAMES } from "./retrofx.js";

const MOBILE = matchMedia("(pointer: coarse)").matches;
const GAP = 6, SHOW = 3, QTE_S = 2.5, POP_S = 1.4;
const PIN = /[?&]ps3=max\b/.test(location.search);

const U = { retroSnap: { value: new THREE.Vector2() }, retroFlat: { value: 0 }, retroAff: { value: 0 } };
const AFF_MAP = THREE.ShaderChunk.map_fragment.replace(/vMapUv/g, "retroUv");
// Affine warp without `noperspective` (not in GLSL ES 3.00): interpolate uv*w and w, divide per fragment.
function patch(m) {
  if (!m?.isMeshStandardMaterial || m.userData.retro || Object.hasOwn(m, "onBeforeCompile")) return;
  m.userData.retro = true;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = "uniform vec2 retroSnap;\n#ifdef USE_MAP\nvarying vec3 vAffUv;\n#endif\n" + sh.vertexShader.replace("#include <project_vertex>", `#include <project_vertex>
  if (retroSnap.x > 0.0 && gl_Position.w > 0.0) gl_Position.xy = floor(gl_Position.xy / gl_Position.w * retroSnap + 0.5) / retroSnap * gl_Position.w;
#ifdef USE_MAP
  vAffUv = vec3(vMapUv * gl_Position.w, gl_Position.w);
#endif`);
    sh.fragmentShader = "uniform float retroFlat;\nuniform float retroAff;\n#ifdef USE_MAP\nvarying vec3 vAffUv;\n#endif\n" + sh.fragmentShader
      .replace("#include <map_fragment>", `#ifdef USE_MAP
vec2 retroUv = mix(vMapUv, vAffUv.xy / vAffUv.z, retroAff);
#endif
${AFF_MAP}`)
      .replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\nif (retroFlat > 0.5) { vec3 fn = cross(dFdx(vViewPosition), dFdy(vViewPosition)); if (dot(fn, fn) > 1e-12) { normal = normalize(fn); nonPerturbedNormal = normal; } }");
  };
  m.needsUpdate = true;
}
const scanOne = (o) => { if (Array.isArray(o.material)) o.material.forEach(patch); else patch(o.material); };

const LOOK_SHADER = {
  uniforms: {
    tDiffuse: { value: null }, mode: { value: 0 }, res: { value: new THREE.Vector2(1, 1) }, bayer: { value: BAYER4 }, focus: { value: new THREE.Vector2(0.5, 0.5) },
    dof: { value: 0 }, smear: { value: 0 }, grain: { value: 0 }, bars: { value: 0 }, time: { value: 0 }, gain: { value: new THREE.Vector3(...GRADE_GAIN) }, lift: { value: new THREE.Vector3(...GRADE_LIFT) },
  },
  vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float mode, dof, smear, grain, bars, time; uniform vec2 res, focus; uniform float bayer[16]; uniform vec3 gain, lift; varying vec2 vUv;
    float rnd(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      if (mode < 0.5) {
        ivec2 p = ivec2(mod(gl_FragCoord.xy, 4.0));
        float d = (bayer[p.y * 4 + p.x] + 0.5) / 16.0 - 0.5;
        gl_FragColor = vec4(clamp(floor(c * 31.0 + 0.5 + d) / 31.0, 0.0, 1.0), 1.0);
        return;
      }
      vec2 asp = vec2(res.x / res.y, 1.0);
      float r = dof * smoothstep(0.1, 0.5, distance(vUv * asp, focus * asp));
      if (r > 0.0) {
        vec2 px = r * 7.0 / res; vec3 a = c;
        a += texture2D(tDiffuse, vUv + vec2(px.x, 0.0)).rgb + texture2D(tDiffuse, vUv - vec2(px.x, 0.0)).rgb;
        a += texture2D(tDiffuse, vUv + vec2(0.0, px.y)).rgb + texture2D(tDiffuse, vUv - vec2(0.0, px.y)).rgb;
        a += texture2D(tDiffuse, vUv + px * 0.7).rgb + texture2D(tDiffuse, vUv - px * 0.7).rgb;
        a += texture2D(tDiffuse, vUv + vec2(px.x, -px.y) * 0.7).rgb + texture2D(tDiffuse, vUv + vec2(-px.x, px.y) * 0.7).rgb;
        c = a / 9.0;
      }
      if (abs(smear) > 0.0005) {
        vec3 a = c;
        for (int i = 1; i <= 4; i++) a += texture2D(tDiffuse, vUv + vec2(smear * float(i), 0.0)).rgb;
        c = a / 5.0;
      }
      c = clamp(c, 0.0, 1.0);
      c = min(vec3(1.0), lift + c * c * (3.0 - 2.0 * c) * gain * (1.0 - lift));
      c = mix(vec3(dot(c, vec3(0.3, 0.59, 0.11))), c, 0.75);
      vec2 v = vUv - 0.5; c *= 1.0 - dot(v, v) * 1.1;
      c += (rnd(vUv * res + fract(time) * 91.0) - 0.5) * grain;
      if (abs(vUv.y - 0.5) > 0.5 - bars) c = vec3(0.0);
      gl_FragColor = vec4(c, 1.0);
    }`,
};

const CSS = `
.rt-tip, .rt-qte, .rt-trophy { position: absolute; display: none; pointer-events: none; font-family: var(--pixel, monospace); }
.rt-tip { left: 50%; bottom: 14%; transform: translateX(-50%); width: min(90vw, 560px); padding: 10px 14px; background: #000c; border: 2px solid #8a9ad8; color: #dfe6ff; font-size: 11px; line-height: 1.8; white-space: pre-line; text-align: left; }
.rt-qte { left: 50%; top: 58%; transform: translateX(-50%); padding: 8px 14px; background: #0009; color: #fff; font: 700 16px/1.3 system-ui, sans-serif; letter-spacing: .04em; }
.rt-trophy { right: 10px; bottom: 18%; max-width: 70vw; padding: 8px 12px; background: #000c; border-left: 4px solid #c8a24a; color: #f2e6c4; font: 600 13px/1.4 system-ui, sans-serif; }
#hud3.ps3 .h3-banner { letter-spacing: .02em; }
`;

export function createLooks(r3, { face }) {
  const x = r3.ext, { scene, camera, composer, bloom, finish, sun, hardMesh, softMesh } = x;
  const pass = new ShaderPass(LOOK_SHADER);
  const fadeMat = (m) => Object.assign(m.clone(), { transparent: true, opacity: 0.22, depthWrite: false });
  const hf = new THREE.InstancedMesh(hardMesh.geometry, fadeMat(hardMesh.material), W * H), sf = new THREE.InstancedMesh(softMesh.geometry, fadeMat(softMesh.material), W * H);
  hf.frustumCulled = sf.frustumCulled = false;
  hf.count = sf.count = 0;
  const fade = new Uint8Array(W * H), pose = {}, focusV = new THREE.Vector3();
  const style = Object.assign(document.createElement("style"), { textContent: CSS });
  const elTip = Object.assign(document.createElement("div"), { className: "rt-tip" });
  const elQte = Object.assign(document.createElement("div"), { className: "rt-qte", textContent: QTE });
  const elTro = Object.assign(document.createElement("div"), { className: "rt-trophy" });
  const observe = createObserver(), gov = createGovernor();
  let kind = null, still = false, yaw = 0, yawVel = 0, have = false, nScan = -1, popCell = -1, popUntil = 0, clk = 0;
  let saved = false, tipKey = "", tipN = 0, qteUntil = 0, troUntil = 0, toastUntil = 0, walls = 0, picks = 0, cad = createCadence({ trophy: [0, 0] }, GAP);
  const got = new Set(), queue = [];
  let lastLv = -1;

  function scan() {
    if (scene.children.length === nScan) return;
    nScan = scene.children.length;
    scene.traverse(scanOne);
  }

  function apply() {
    const ps2 = kind === "ps2", ps3 = kind === "ps3";
    U.retroFlat.value = U.retroAff.value = ps2 ? 1 : 0;
    if (!ps2) U.retroSnap.value.set(0, 0);
    scene.fog = ps2 ? new THREE.Fog(scene.background, 3.5, CHASE.far - 3) : null;
    sun.castShadow = !ps2;
    camera.fov = kind ? CHASE.fov : 40;
    camera.far = ps2 ? CHASE_TALL.far : 200;
    finish.enabled = !kind;
    x.renderer.domElement.style.imageRendering = ps2 ? "pixelated" : "";
    pass.uniforms.mode.value = ps2 ? 0 : 1;
    pass.uniforms.grain.value = ps3 ? 0.07 : 0;
    x.hud.classList.toggle("ps3", ps3);
    if (ps3) Object.assign(bloom, { strength: 1.6, radius: 1, threshold: 2.2 });
    else Object.assign(bloom, { radius: 0.5, threshold: 0.95 });
    quality();
  }

  function quality() {
    const ps3 = kind === "ps3", hp = hdPasses(ps3 && !MOBILE ? gov.level : -1);
    bloom.enabled = !kind || hp.bloom;
    pass.uniforms.dof.value = hp.dof ? 1 : 0;
    blurOn = hp.blur && !still;
  }
  let blurOn = false;

  function use(k) {
    const was = kind;
    kind = k === "ps2" || k === "ps3" ? k : null;
    if (kind && !was) {
      composer.addPass(pass);
      scene.add(hf, sf);
      x.hud.append(elTip, elQte, elTro);
      document.head.append(style);
      have = false; nScan = -1; gov.level = 3;
    } else if (!kind && was) {
      composer.removePass(pass);
      scene.remove(hf, sf);
      for (const e of [elTip, elQte, elTro, style]) e.remove();
    }
    apply();
    x.setLook(kind ? api : null);
  }

  function newRound(s) {
    saved = false; qteUntil = 0; have = false;
    popCell = -1;
    if (kind !== "ps2" || still) return;
    const from = (Math.random() * W * H) | 0;
    for (let k = 0; k < W * H; k++) {
      const i = (from + k) % (W * H);
      if (s.grid[i] === 2) { popCell = i; popUntil = clk + POP_S; break; }
    }
  }

  const award = (k) => { if (!got.has(k)) { got.add(k); queue.push(k); } };
  let curG = null, shownQ = false, shownT = false;
  function onEv(ev, a) {
    const g = curG;
    if (ev === "reset") return newRound(g.s);
    if (ev === "die" && (a === g.me || (g.me < 0 && a === 0))) { if (!still) qteUntil = clk + QTE_S; award("die"); }
    else if (ev === "wall" && ++walls === 25) award("wall");
    else if (ev === "pick" && ++picks === 8) award("pick");
  }

  const api = {
    hf, sf,
    ratio: (w, h, dpr) => (kind === "ps2" ? lowRes(w, h).ratio : MOBILE ? 1 : Math.min(dpr, 1.5)),
    resize(pw, ph) {
      pass.uniforms.res.value.set(pw, ph);
      if (kind === "ps2") { const [a, b] = snapGrid({ w: pw, h: ph }); U.retroSnap.value.set(a, b); }
    },
    perf(fps, dt) {
      if (kind !== "ps3" || MOBILE || PIN) return;
      const lv = gov.update(fps, dt, true);
      if (lv && gov.level !== lastLv) { lastLv = gov.level; quality(); }
    },
    setStill(on) { still = on; if (on) { popCell = -1; qteUntil = troUntil = 0; queue.length = 0; } quality(); },
    frame(g, rdt, dt) {
      clk += dt;
      scan();
      const s = g.s, me = g.me >= 0 ? g.me : 0, p = s.players[me];
      curG = g;
      observe(s, onEv);
      fade.fill(0);
      if (popCell >= 0) { if (clk < popUntil && s.grid[popCell] === 2) fade[popCell] = 2; else popCell = -1; }
      if (p?.alive || !have) {
        const tgt = yawOf(face(g));
        const ny = have ? easeYaw(yaw, tgt, rdt, still) : tgt;
        yawVel = rdt > 0 ? (ny - yaw) / rdt : 0;
        yaw = ny;
        if (p) { chasePose(pose, p.x / T, p.y / T, yaw, camera.aspect < 1 ? CHASE_TALL : CHASE); have = true; }
      } else yawVel = 0;
      if (have) {
        camera.position.set(pose.x, pose.y, pose.z);
        camera.lookAt(pose.lx, pose.ly, pose.lz);
        const ah = camera.aspect < 1 ? CHASE_TALL.ahead : CHASE.ahead, px = pose.lx - Math.sin(yaw) * ah, pz = pose.lz + Math.cos(yaw) * ah;
        markOccluders(fade, s.grid, W, H, pose.x, pose.y, pose.z, px, 0.6, pz);
        for (const b of s.bombs) if (Math.abs(b.x + 0.5 - px) + Math.abs(b.y + 0.5 - pz) < 8) markOccluders(fade, s.grid, W, H, pose.x, pose.y, pose.z, b.x + 0.5, 0.35, b.y + 0.5);
        for (const q of s.players) if (q.alive && !q.dormant && q !== p) markOccluders(fade, s.grid, W, H, pose.x, pose.y, pose.z, q.x / T, 0.6, q.y / T);
        focusV.set(px, 0.6, pz).project(camera);
        pass.uniforms.focus.value.set(focusV.x * 0.5 + 0.5, focusV.y * 0.5 + 0.5);
      } else { camera.position.copy(camera.userData.base); camera.lookAt(x.center); }
      if (scene.fog) {
        const c = camera.aspect < 1 ? CHASE_TALL : CHASE, d = Math.hypot(c.dist, c.height);
        scene.fog.color.copy(scene.background);
        scene.fog.near = d + 0.5; scene.fog.far = d + 6.5;
      }
      hf.material.color.copy(hardMesh.material.color);
      sf.material.map = softMesh.material.map;
      pass.uniforms.smear.value = blurOn ? Math.max(-0.012, Math.min(0.012, yawVel * -0.0016)) : 0;
      pass.uniforms.time.value = clk;
      return fade;
    },
    hud(g) {
      const s = g.s, ps2 = kind === "ps2", tm = teamsOf(s), me = g.me >= 0 ? g.me : 0;
      const won = s.end >= 0 && (tm && s.winnerTeam >= 0 ? tm[me] === s.winnerTeam : s.winner === me);
      if (won && !saved) {
        saved = true;
        award(g.win > 0 && (g.scores?.[me] ?? 0) + 1 >= g.win ? "match" : "win");
        if (ps2 && !still) { x.elToast.textContent = MEMCARD; x.elToast.className = "h3-toast on"; toastUntil = clk + SHOW; }
      }
      if (toastUntil && clk > toastUntil) { toastUntil = 0; x.elToast.className = "h3-toast"; }
      const loading = ps2 && !!g.banner && (s.end >= 0 || s.done || g.intro > 0);
      const key = loading ? g.banner : "";
      if (key !== tipKey) {
        tipKey = key;
        elTip.style.display = loading ? "block" : "none";
        if (loading) elTip.textContent = `LOADING… PLEASE WAIT\nTip: ${tipOf(tipN++)}`;
      }
      pass.uniforms.bars.value = !ps2 && g.intro > 0 ? 0.11 : 0;
      const q = !ps2 && clk < qteUntil;
      if (q !== shownQ) { shownQ = q; elQte.style.display = q ? "block" : "none"; }
      if (!ps2 && !still && queue.length && clk > troUntil && cad.due("trophy", clk)) { elTro.textContent = trophyText(queue.shift()); troUntil = clk + SHOW; }
      const t = clk < troUntil;
      if (t !== shownT) { shownT = t; elTro.style.display = t ? "block" : "none"; }
      if (ps2) queue.length = 0;
    },
  };
  return { use, get kind() { return kind; } };
}

const SPLASH_CSS = `
#rtsplash { position: fixed; inset: 0; z-index: 40; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; cursor: pointer; text-align: center; color: #e8ecff; background: #000; font-family: system-ui, sans-serif; }
#rtsplash canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
#rtsplash h2, #rtsplash p, #rtsplash small { position: relative; margin: 0; transition: none; }
#rtsplash h2 { font: 300 clamp(18px, 5vw, 40px)/1.3 system-ui, sans-serif; letter-spacing: .18em; }
#rtsplash p { font-size: clamp(12px, 3vw, 16px); min-height: 1.4em; opacity: .9; }
#rtsplash small { font-size: 11px; opacity: .75; }
#rtsplash.ps3 { background: #3a0a14; }
#rtsplash.ps3 h2 { font-weight: 200; letter-spacing: .06em; }
`;

function paintPs2(c, t) {
  const w = c.width, h = c.height, x = c.getContext("2d");
  x.fillStyle = "#03040a"; x.fillRect(0, 0, w, h);
  const u = Math.max(10, Math.min(w, h) / 22);
  for (let k = 0; k < 9; k++) {
    const cx = ((k * 0.13 + 0.06) % 1) * w, n = 2 + ((k * 5) % 6), drift = ((t / 4000 + k * 0.37) % 1) * h * 0.25;
    for (let j = 0; j < n; j++) {
      const y = h * 0.92 - j * u * 1.05 - drift, bomb = (k + j) % 4 === 0;
      x.globalAlpha = 0.25 + 0.6 * (j / n);
      x.fillStyle = bomb ? "#20242e" : k % 2 ? "#3a4a8a" : "#5a6ab8";
      x.fillRect(cx, y, u, u);
      x.fillStyle = bomb ? "#3a4050" : "#8a9ae0";
      x.fillRect(cx, y, u, u * 0.18);
    }
  }
  x.globalAlpha = 1;
  const band = x.createLinearGradient(0, h * 0.25, 0, h * 0.75);
  band.addColorStop(0, "rgba(3,4,10,0)"); band.addColorStop(0.25, "rgba(3,4,10,0.92)"); band.addColorStop(0.75, "rgba(3,4,10,0.92)"); band.addColorStop(1, "rgba(3,4,10,0)");
  x.fillStyle = band; x.fillRect(0, h * 0.25, w, h * 0.5);
}

function paintPs3(c, t) {
  const w = c.width, h = c.height, x = c.getContext("2d");
  const g = x.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, "#5a0f1e"); g.addColorStop(1, "#1a0408");
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  x.lineWidth = 1.2;
  for (let k = 0; k < 14; k++) {
    x.strokeStyle = `rgba(255,${190 + k * 4},${200 + k * 3},${0.05 + k * 0.012})`;
    x.beginPath();
    for (let i = 0; i <= 48; i++) {
      const px = (i / 48) * w, py = h * 0.55 + Math.sin(i * 0.17 + t / 900 + k * 0.12) * h * 0.08 + Math.sin(i * 0.05 - t / 1700) * h * (0.05 + k * 0.004);
      if (i) x.lineTo(px, py); else x.moveTo(px, py);
    }
    x.stroke();
  }
}

export function bootSplash(kind, { reduced, busy, chime }) {
  const key = `${kind}splash`;
  try { if (sessionStorage.getItem(key) === "1") return; sessionStorage.setItem(key, "1"); } catch {}
  if (busy() || document.getElementById("rtsplash")) return;
  const style = Object.assign(document.createElement("style"), { textContent: SPLASH_CSS });
  const cv = document.createElement("canvas"), h2 = document.createElement("h2"), line = document.createElement("p");
  const el = Object.assign(document.createElement("div"), { id: "rtsplash", className: kind, tabIndex: -1 });
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-label", `${LOOK_NAMES[kind]} boot screen (parody)`);
  el.append(cv, h2, line, Object.assign(document.createElement("small"), { textContent: DISCLAIMER }), Object.assign(document.createElement("small"), { textContent: "Press any key or tap to skip" }));
  document.head.append(style);
  document.activeElement?.blur?.();
  document.body.append(el);
  el.focus();
  cv.width = Math.min(innerWidth, 960); cv.height = Math.round((cv.width * innerHeight) / Math.max(1, innerWidth));
  const paint = kind === "ps3" ? paintPs3 : paintPs2;
  const title = kind === "ps3" ? "PS3 — Pain Station" : "FONY Computer Kaboomtainment";
  let raf = 0, timer = 0;
  const done = () => {
    cancelAnimationFrame(raf); clearTimeout(timer);
    removeEventListener("keydown", skip, true);
    removeEventListener("keyup", swallow, true);
    el.remove(); style.remove();
  };
  const skip = (e) => { e.preventDefault(); e.stopPropagation(); done(); };
  const swallow = (e) => e.preventDefault();
  addEventListener("keydown", skip, true);
  addEventListener("keyup", swallow, true);
  el.addEventListener("pointerdown", skip);
  chime?.();
  if (reduced()) {
    paint(cv, 0);
    const end = splashState(kind, 1e9);
    h2.textContent = title;
    line.textContent = end.line;
    timer = setTimeout(done, 1500);
    return;
  }
  const t0 = performance.now();
  const tick = () => {
    const t = performance.now() - t0, st = splashState(kind, t);
    if (st.done) return done();
    paint(cv, t);
    h2.textContent = st.title ? title : "";
    if (line.textContent !== st.line) line.textContent = st.line;
    raf = requestAnimationFrame(tick);
  };
  tick();
}
