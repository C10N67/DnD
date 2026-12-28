/* Mesa: los fondos vivos del launcher.

   Cada escena está modelada, iluminada y pintada en 3D (tools/escenas, con
   Blender), pero no es un vídeo: llega como una imagen por cada luz (la luna,
   las antorchas, el rayo…) más otra con la profundidad, el cielo y el agua. La
   tarjeta gráfica las suma en directo, y por eso, cuando una llama tiembla,
   tiembla también su luz en la piedra; el agua refleja de verdad, la niebla
   pasa por detrás de las columnas y la cámara se asoma un poco al mover el
   ratón. Nada se repite: no hay bucle.

   Se pinta en dos pasos: la escena, a una resolución que se ajusta sola a lo
   que da el aparato, y encima una composición que cambia de una a otra
   quemando la anterior como un papel, y que hace el salto de «Jugar».

   Con la pestaña escondida no se pinta nada; con «reducir movimiento» se
   pinta un solo fotograma, quieto. Mientras llega una escena, o sin WebGL, el
   launcher enseña su foto (art/escenas/<id>.webp). */

import { DATOS } from "./escenas-datos.js";
import { ESCENAS, COMUN, PIE } from "./escenas-tinta.js";

const DIR = "art/escenas/vivas/";
/* Las que se mueven; las demás son una pintura */
export const SCENE_NAMES = Object.keys(ESCENAS);

/* La composición: disolución con borde en ascuas, viñeta, grano y el salto */
const MIX = `
precision highp float; uniform sampler2D uA,uB; uniform vec2 uR; uniform float uK,uT,uE,uC,uDim;
float h2(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float ns(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*ns(p); p=p*2.03+3.1; a*=.5; } return s; }
void main(){ vec2 uv=gl_FragCoord.xy/uR; vec2 p=(gl_FragCoord.xy-.5*uR)/uR.y; vec2 o=vec2(uC,0.);
  vec3 c; if(uE>.001){ vec2 d=(p-o)*uE*.05; vec3 s=vec3(0.); for(int i=0;i<8;i++){ float f=float(i)/8.; s+=texture2D(uA,uv-d*f).rgb; } c=s/8.; } else c=texture2D(uA,uv).rgb;
  if(uK<1.){ vec3 b=texture2D(uB,uv).rgb; float n=fbm(p*3.4)*.62+fbm(p*13.)*.16+length(p-o)*.34; float k=uK*1.5-.12; float d=n-k; float burn=smoothstep(.0,.13,d); vec3 old=b*mix(.12,1.,burn); vec3 mx=mix(c,old,smoothstep(-.004,.004,d)); mx+=vec3(1.,.42,.1)*exp(-abs(d)*70.)*1.5+vec3(1.,.78,.4)*exp(-abs(d)*230.)*1.3; c=mx; }
  float v=length(p-o*.5); c*=1.-.30*smoothstep(.45,1.15,v); c*=uDim; c=mix(c,vec3(1.,.9,.68),smoothstep(.55,1.,uE)*.92*smoothstep(1.3,.0,length(p-o)-uE*.7));
  c+=(h2(gl_FragCoord.xy+fract(uT)*61.)-.5)*.022; gl_FragColor=vec4(c,1.); }`;

const VERT = "attribute vec2 a; void main(){ gl_Position=vec4(a,0.,1.); }";
/* El temblor de cada luz de fuego: ruido suave a tres ritmos */
const rnd = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const wave = (t, s) => { const i = Math.floor(t), f = t - i, k = f * f * (3 - 2 * f); return rnd(i + s * 57) * (1 - k) + rnd(i + 1 + s * 57) * k; };
const pulse = (t, s) => .74 + .26 * wave(t * 2.1, s) + .24 * wave(t * 6.7, s + 40) + .1 * wave(t * 15, s + 80);
const SAMPLERS = ["uL0", "uL1", "uL2", "uL3", "uD", "uF", "uS", "uN"];

/* createScenes(canvas) -> { show(id), focus(x), launch(ms), pause(on), dim(v), destroy() }, o null sin WebGL.
   onShow(id): la escena ya está en pantalla (hasta entonces se ve su foto). */
export function createScenes(canvas, { still = false, onFail = () => {}, onShow = () => {} } = {}) {
  let gl = null, two = false;
  const how = { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "high-performance", preserveDrawingBuffer: false };
  try { gl = canvas.getContext("webgl2", how); two = !!gl; if (!gl) gl = canvas.getContext("webgl", how); } catch { gl = null; }
  if (!gl) return null;
  let programs = new Map(), sets = new Map(), pics = new Map();
  let targets = [], quad = null, mixProg = null, noise = null;

  function build(frag, names) {
    const mk = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const vs = mk(gl.VERTEX_SHADER, VERT), fs = mk(gl.FRAGMENT_SHADER, frag), p = gl.createProgram();
    gl.attachShader(p, vs); gl.attachShader(p, fs); gl.bindAttribLocation(p, 0, "a"); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getShaderInfoLog(fs) || gl.getProgramInfoLog(p) || "shader");
    gl.deleteShader(vs); gl.deleteShader(fs);
    const u = {};
    for (const n of names) u[n] = gl.getUniformLocation(p, n);
    return { p, u };
  }
  const program = id => {
    if (!programs.has(id)) programs.set(id, build((ESCENAS[id].defs || "") + COMUN + ESCENAS[id].tinta + PIE, ["uR", "uT", "uM", "uC", "uE", "uFx", "uNear", "uK", "uP", "uX", "uY", "uZ", "uTan", "uBP", "uBX", "uBY", "uBZ", "uBTan", "uBK", "uQ", "uV", ...SAMPLERS]));
    return programs.get(id);
  };
  function texture(src, repeat, size) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, !size);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    if (size) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, src);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    const mips = two && !size;
    if (mips) gl.generateMipmap(gl.TEXTURE_2D);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return tex;
  }
  /* Las imágenes se descargan una vez; al volver a una escena ya están */
  const picture = name => {
    if (!pics.has(name)) pics.set(name, new Promise((ok, no) => { const i = new Image(); i.onload = () => (i.decode ? i.decode().catch(() => {}) : Promise.resolve()).then(() => ok(i)); i.onerror = () => { pics.delete(name); no(new Error("No ha llegado " + name)); }; i.src = DIR + name + ".webp"; }));
    return pics.get(name);
  };
  async function load(id) {
    const files = ESCENAS[id].fotos, names = Object.keys(files);
    const imgs = await Promise.all(names.map(n => picture(files[n])));
    if (dead || gl.isContextLost() || sets.has(id)) return;
    const out = {};
    names.forEach((n, i) => { out[n] = texture(imgs[i]); });
    sets.set(id, out);
  }
  /* En la memoria de la tarjeta, solo la de ahora y la anterior */
  function trim() {
    for (const [id, set] of sets) if (id !== now && id !== before && id !== next) { for (const t of Object.values(set)) gl.deleteTexture(t); sets.delete(id); }
  }
  function setup() {
    programs = new Map(); sets = new Map();
    quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    mixProg = build(MIX, ["uR", "uT", "uC", "uE", "uA", "uB", "uK", "uDim"]);
    /* Ruido de partida siempre igual: así la foto fija y la escena casan */
    const raw = new Uint8Array(256 * 256 * 4); let s = 20261228;
    for (let i = 0; i < raw.length; i++) { s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 | 0; raw[i] = (s ^ (s >>> 13)) >>> 11 & 255; }
    noise = texture(raw, true, 256);
    targets = [0, 1].map(() => {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      return { tex, fb: gl.createFramebuffer(), w: 0, h: 0 };
    });
  }

  let now = "", before = "", next = "", mixAt = 0, mixMs = 1500, clock = 11, last = 0;
  let scale = Math.min(1, 1500 / Math.max(700, innerWidth)), focusX = 0, focusTo = 0, dimTo = 1, dim = 1;
  let mx = 0, my = 0, tx = 0, ty = 0, launchAt = 0, launchMs = 0, raf = 0, paused = false, dead = false, slow = 0, quick = 0, frames = 0;

  function size() {
    const dpr = Math.min(devicePixelRatio || 1, 1.5), w = Math.max(2, Math.round(canvas.clientWidth * dpr)), h = Math.max(2, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    return [w, h];
  }
  function target(t, w, h) {
    if (t.w === w && t.h === h) return;
    t.w = w; t.h = h;
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, w, h, 0, gl.RGB, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
  }
  function scene(id, t, w, h, energy) {
    const { p, u } = program(id), def = ESCENAS[id], d = DATOS[id], other = def.otra ? DATOS[def.otra] : null, set = sets.get(id);
    target(t, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
    gl.viewport(0, 0, w, h);
    gl.useProgram(p);
    SAMPLERS.forEach((n, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, n === "uN" ? noise : set[n] || noise); gl.uniform1i(u[n], i); });
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform2f(u.uR, w, h); gl.uniform1f(u.uT, clock); gl.uniform2f(u.uM, mx, my); gl.uniform1f(u.uE, energy);
    gl.uniform1f(u.uC, focusX); gl.uniform1f(u.uFx, def.centro); gl.uniform1f(u.uNear, d.cerca || 1);
    const k = n => [0, 1, 2, 3].map(i => n[i] || 0);
    gl.uniform4fv(u.uK, k(d.luz)); if (u.uBK) gl.uniform4fv(u.uBK, k(other ? other.luz : []));
    const cam = (c, q) => { ["P", "X", "Y", "Z"].forEach((n, i) => { if (u[q + n]) gl.uniform3fv(u[q + n], c[i]); }); if (u[q + "Tan"]) gl.uniform1f(u[q + "Tan"], c[4]); };
    cam(d.cam, "u"); if (other) cam(other.cam, "uB");
    if (u.uQ) { const q = new Float32Array(64); def.puntos.flatMap(n => (d.marcas[n] || (other && other.marcas[n]) || [])).slice(0, 16).forEach((m, i) => q.set(m, i * 4)); gl.uniform4fv(u.uQ, q); }
    if (u.uV) gl.uniform1fv(u.uV, Float32Array.from({ length: 12 }, (x, i) => pulse(clock, i)));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function paint(at) {
    const [W, H] = size();
    const css = Math.min(devicePixelRatio || 1, 1.5), w = Math.max(2, Math.round(W / css * scale)), h = Math.max(2, Math.round(H / css * scale));
    let k = mixAt ? Math.min(1, (at - mixAt) / mixMs) : 1;
    if (still) k = 1;
    const e = launchAt ? Math.min(1, (at - launchAt) / launchMs) : 0, energy = e * e * (3 - 2 * e);
    scene(now, targets[0], w, h, energy);
    if (k < 1 && before && sets.has(before)) scene(before, targets[1], w, h, 0);
    else { if (before) { before = ""; trim(); } mixAt = 0; k = 1; }
    const { p, u } = mixProg;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.useProgram(p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, targets[0].tex); gl.uniform1i(u.uA, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, (k < 1 ? targets[1] : targets[0]).tex); gl.uniform1i(u.uB, 1);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform2f(u.uR, W, H); gl.uniform1f(u.uK, k); gl.uniform1f(u.uT, clock); gl.uniform1f(u.uE, energy); gl.uniform1f(u.uC, focusX * W / H); gl.uniform1f(u.uDim, dim);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  /* La resolución se adapta: si cuesta, baja; si sobra, sube. A 30 imágenes
     por segundo como mucho cuando no hay cambio ni salto ni se mueve el ratón: basta
     para un fondo y ahorra batería. */
  function tick(at) {
    raf = 0;
    if (dead || paused || document.hidden || !now) return;
    const busy = mixAt || launchAt, moving = Math.abs(tx - mx) + Math.abs(ty - my) > .02;
    if (!busy && !moving && at - last < 30) { raf = requestAnimationFrame(tick); return; }
    const gap = at - last;
    last = at;
    const dt = Math.min(.1, gap / 1000);
    clock += dt;
    const ease = 1 - Math.exp(-dt * 2.6);
    mx += (tx - mx) * ease; my += (ty - my) * ease; focusX += (focusTo - focusX) * ease; dim += (dimTo - dim) * ease;
    try { paint(at); } catch (e) { fail(e); return; }
    if (++frames > 6 && gap < 1000 && !busy) {
      if (gap > 48) { quick = 0; if (++slow > 5 && scale > .3) { scale = Math.max(.3, scale * .8); slow = 0; } }
      else if (gap < 37) { slow = 0; if (++quick > 240 && scale < 1) { scale = Math.min(1, scale * 1.12); quick = -900; } }
    }
    raf = requestAnimationFrame(tick);
  }
  const wake = () => {
    if (dead || !now) return;
    if (still || paused) { clearTimeout(wake.t); wake.t = setTimeout(() => { if (dead || !sets.has(now)) return; focusX = focusTo; dim = dimTo; mixAt = 0; before = ""; try { paint(performance.now()); } catch (e) { fail(e); } }, 30); return; }
    if (!raf && !document.hidden) { last = performance.now() - 33; raf = requestAnimationFrame(tick); }
  };
  function fail(e) { if (dead) return; dead = true; console.warn("Escena:", e && e.message); onFail(e); }

  const move = e => { if (e.pointerType === "touch") return; tx = (e.clientX / innerWidth - .5) * 2; ty = -(e.clientY / innerHeight - .5) * 2; };
  const lost = e => { e.preventDefault(); cancelAnimationFrame(raf); raf = 0; };
  const back = () => { try { setup(); const id = next || now; now = ""; before = ""; next = ""; show(id, { instant: true }); } catch (e) { fail(e); } };
  addEventListener("pointermove", move, { passive: true });
  addEventListener("resize", wake);
  document.addEventListener("visibilitychange", wake);
  canvas.addEventListener("webglcontextlost", lost);
  canvas.addEventListener("webglcontextrestored", back);
  try { setup(); } catch (e) { dead = true; console.warn("Escena:", e.message); return null; }

  async function show(id, { instant = false } = {}) {
    if (dead || !ESCENAS[id] || id === next) return;
    if (id === now) { next = ""; wake(); onShow(id); return; }
    next = id;
    /* Sin red, se queda la foto: no es motivo para apagar las demás escenas */
    try { await load(id); } catch (e) { if (next === id) next = ""; console.warn("Escena:", e.message); return; }
    if (dead || next !== id || !sets.has(id)) return;
    next = "";
    try { program(id); } catch (e) { return fail(e); }
    before = instant || still || paused ? "" : now;
    now = id;
    mixAt = before ? performance.now() : 0;
    trim();
    wake();
    onShow(id);
  }
  return {
    show,
    /* Dónde está el centro de la escena, en fracción del ancho (0 es el medio) */
    focus(x) { focusTo = x; if (!frames) focusX = x; wake(); },
    dim(v) { dimTo = v; wake(); },
    launch(ms = 1500) { if (still || paused || dead) return; launchAt = performance.now(); launchMs = ms; wake(); },
    pause(on) { paused = on; if (!on) wake(); },
    /* Para las pruebas y las capturas */
    freeze(t, k = 1) { clock = t; scale = k; paused = true; mixAt = 0; before = ""; focusX = focusTo; dim = dimTo; paint(performance.now()); },
    get scale() { return scale; },
    get showing() { return now; },
    destroy() {
      dead = true;
      cancelAnimationFrame(raf);
      removeEventListener("pointermove", move);
      removeEventListener("resize", wake);
      document.removeEventListener("visibilitychange", wake);
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", back);
      const x = gl.getExtension("WEBGL_lose_context");
      if (x) x.loseContext();
    }
  };
}
