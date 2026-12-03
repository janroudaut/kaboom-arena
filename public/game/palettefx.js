// Palette pass for the 2D canvases (Classic, Bomberstein 3D): one tiny WebGL canvas at the source's internal size,
// drawn back over the source. The source is redrawn from scratch every frame, so nothing accumulates.
import { PALS, PAL_GLSL, palUniforms } from "./retropal.js";

const VS = "attribute vec2 a; varying vec2 v; void main(){ v = a * 0.5 + 0.5; gl_Position = vec4(a, 0.0, 1.0); }";
const FS = `precision mediump float; uniform sampler2D t; varying vec2 v;${PAL_GLSL}
void main(){ gl_FragColor = vec4(palMap(texture2D(t, v).rgb, gl_FragCoord.xy), 1.0); }`;

let gl = null, loc = null, cur = "", dead = false;

function init() {
  const cv = document.createElement("canvas");
  gl = cv.getContext("webgl", { alpha: false, antialias: false, depth: false, preserveDrawingBuffer: true });
  if (!gl) return false;
  const sh = (type, src) => {
    const o = gl.createShader(type);
    gl.shaderSource(o, src); gl.compileShader(o);
    if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o));
    return o;
  };
  const pr = gl.createProgram();
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS));
  gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(pr);
  gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const a = gl.getAttribLocation(pr, "a");
  gl.enableVertexAttribArray(a);
  gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  loc = Object.fromEntries(["palC", "palN", "palMode", "palGain", "palSpread", "palBayer"].map((n) => [n, gl.getUniformLocation(pr, n)]));
  return true;
}

export function palette2d(src, k) {
  if (dead || !PALS[k]) return;
  try {
    if (!gl && !init()) { dead = true; return; }
    if (gl.isContextLost()) return;
    const cv = gl.canvas;
    if (cv.width !== src.width || cv.height !== src.height) { cv.width = src.width; cv.height = src.height; gl.viewport(0, 0, cv.width, cv.height); }
    if (k !== cur) {
      cur = k;
      const u = palUniforms(k);
      gl.uniform3fv(loc.palC, u.cols); gl.uniform1f(loc.palN, u.n); gl.uniform1f(loc.palMode, u.mode); gl.uniform1f(loc.palGain, u.gain);
      gl.uniform3fv(loc.palSpread, u.spread); gl.uniform1fv(loc.palBayer, u.bayer);
    }
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const c = src.getContext("2d");
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1; c.globalCompositeOperation = "copy";
    c.drawImage(cv, 0, 0);
    c.restore();
  } catch (err) {
    console.error(err);
    dead = true;
  }
}
