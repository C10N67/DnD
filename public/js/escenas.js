/* Mesa: los fondos vivos del launcher.

   Cada escena está modelada, iluminada y pintada en 3D (tools/escenas, con
   Blender), pero no es un vídeo: llega como una imagen por cada luz (la luna,
   las antorchas, el rayo…) más otra con la profundidad, el cielo y el agua. La
   tarjeta gráfica las suma en directo, y por eso, cuando una llama tiembla,
   tiembla también su luz en la piedra; el agua refleja de verdad, la niebla
   pasa por detrás de las columnas y la cámara se asoma un poco al mover el
   ratón. Nada se repite: no hay bucle.

   Se pinta en dos pasos: la escena, a la resolución que el aparato puede mover
   con holgura (se mide su gráfica antes de enseñarla; muchos portátiles solo
   tienen la del procesador), y encima una composición que cambia de una a otra
   quemando la anterior como un papel, y que hace el salto de «Jugar».

   Con la pestaña escondida no se pinta nada; con «reducir movimiento» se
   pinta un solo fotograma, quieto. Mientras llega una escena, sin WebGL, o si la
   gráfica no puede ni con la resolución mínima, el launcher enseña su foto
   (art/escenas/<id>.webp). */

import { DATOS } from "./escenas-datos.js";
import { ESCENAS, COMUN, NUBES, PIE } from "./escenas-tinta.js";

const DIR = "art/escenas/vivas/";
/* Las que se mueven; las demás son una pintura */
export const SCENE_NAMES = Object.keys(ESCENAS);

/* Milisegundos de gráfica por fotograma: deja media máquina libre para lo demás */
export const HOLGURA = 13;
const MINIMA = .42, AGUANTE = 26;
/* Qué fracción de la resolución puede mover un aparato: coste en ms por megapíxel y tamaño entero
   en megapíxeles. 0: ni la mínima, mejor la foto quieta que una animación a tirones */
export function fitScale(cost, area, budget = HOLGURA) {
  if (cost * area * MINIMA * MINIMA > AGUANTE) return 0;
  return Math.max(MINIMA, Math.min(1, Math.sqrt(budget / Math.max(1e-6, cost * area))));
}

/* La composición: disolución con borde en ascuas, viñeta, grano y el salto */
const MIX = `
precision highp float; uniform sampler2D uA,uB; uniform vec2 uR; uniform float uK,uT,uE,uC,uDim; uniform vec3 uPx;
float h2(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float ns(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*ns(p); p=p*2.03+3.1; a*=.5; } return s; }
void main(){ vec2 uv=gl_FragCoord.xy/uR; vec2 p=(gl_FragCoord.xy-.5*uR)/uR.y; vec2 o=vec2(uC,0.);
  vec3 c; if(uE>.001){ vec2 d=(p-o)*uE*.05; vec3 s=vec3(0.); for(int i=0;i<8;i++){ float f=float(i)/8.; s+=texture2D(uA,uv-d*f).rgb; } c=s/8.; } else { c=texture2D(uA,uv).rgb;
    /* Al ampliar se pierde filo: se le devuelve */
    if(uPx.z>.01){ vec2 e=vec2(uPx.x,0.),g=vec2(0.,uPx.y); c=max(c+(c-.25*(texture2D(uA,uv+e).rgb+texture2D(uA,uv-e).rgb+texture2D(uA,uv+g).rgb+texture2D(uA,uv-g).rgb))*uPx.z,0.); } }
  if(uK<1.){ vec3 b=texture2D(uB,uv).rgb; float n=fbm(p*3.4)*.62+fbm(p*13.)*.16+length(p-o)*.34; float k=uK*1.5-.12; float d=n-k; float burn=smoothstep(.0,.13,d); vec3 old=b*mix(.12,1.,burn); vec3 mx=mix(c,old,smoothstep(-.004,.004,d)); mx+=vec3(1.,.42,.1)*exp(-abs(d)*70.)*1.5+vec3(1.,.78,.4)*exp(-abs(d)*230.)*1.3; c=mx; }
  float v=length(p-o*.5); c*=1.-.30*smoothstep(.45,1.15,v); c*=uDim; c=mix(c,vec3(1.,.9,.68),smoothstep(.55,1.,uE)*.92*smoothstep(1.3,.0,length(p-o)-uE*.7));
  c+=(h2(gl_FragCoord.xy+fract(uT)*61.)-.5)*.022; gl_FragColor=vec4(c,1.); }`;

const VERT = "attribute vec2 a; void main(){ gl_Position=vec4(a,0.,1.); }";
/* El temblor de cada luz de fuego: ruido suave a tres ritmos */
const rnd = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const wave = (t, s) => { const i = Math.floor(t), f = t - i, k = f * f * (3 - 2 * f); return rnd(i + s * 57) * (1 - k) + rnd(i + 1 + s * 57) * k; };
const pulse = (t, s) => .74 + .26 * wave(t * 2.1, s) + .24 * wave(t * 6.7, s + 40) + .1 * wave(t * 15, s + 80);
const SAMPLERS = ["uL0", "uL1", "uL2", "uL3", "uD", "uF", "uS", "uN", "uW"];

/* createScenes(canvas) -> { show(id), focus(x), launch(ms), pause(on), dim(v), destroy() }, o null sin WebGL.
   onShow(id, viva): la escena ya está en pantalla (hasta entonces se ve su foto), o viva=false si se queda en foto
   porque la gráfica no puede con ella. */
export function createScenes(canvas, { still = false, onFail = () => {}, onShow = () => {} } = {}) {
  let gl = null, two = false;
  const how = { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "high-performance", preserveDrawingBuffer: false };
  try { gl = canvas.getContext("webgl2", how); two = !!gl; if (!gl) gl = canvas.getContext("webgl", how); } catch { gl = null; }
  if (!gl) return null;
  let programs = new Map(), sets = new Map(), pics = new Map();
  let targets = [], quad = null, mixProg = null, noise = null, clouds = null;

  function start(frag) {
    const mk = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const vs = mk(gl.VERTEX_SHADER, VERT), fs = mk(gl.FRAGMENT_SHADER, frag), p = gl.createProgram();
    gl.attachShader(p, vs); gl.attachShader(p, fs); gl.bindAttribLocation(p, 0, "a"); gl.linkProgram(p);
    return { p, vs, fs };
  }
  function build(frag, names, { p, vs, fs } = start(frag)) {
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getShaderInfoLog(fs) || gl.getProgramInfoLog(p) || "shader");
    gl.deleteShader(vs); gl.deleteShader(fs);
    const u = {};
    for (const n of names) u[n] = gl.getUniformLocation(p, n);
    return { p, u };
  }
  /* En Windows, preparar uno de estos programas puede llevar segundos: preguntar antes de que acabe congelaría la página */
  async function program(id) {
    if (programs.has(id)) return;
    const src = (ESCENAS[id].defs || "") + COMUN + ESCENAS[id].tinta + PIE, ext = gl.getExtension("KHR_parallel_shader_compile"), job = start(src);
    while (ext && !dead && !gl.isContextLost() && !gl.getProgramParameter(job.p, ext.COMPLETION_STATUS_KHR)) await new Promise(ok => setTimeout(ok, 25));
    if (dead || gl.isContextLost() || programs.has(id)) return;
    programs.set(id, build(src, ["uR", "uT", "uM", "uC", "uE", "uFx", "uNear", "uK", "uP", "uX", "uY", "uZ", "uTan", "uBP", "uBX", "uBY", "uBZ", "uBTan", "uBK", "uQ", "uV", ...SAMPLERS], job));
  }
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
  function bake() {
    const n = 1024, fine = two && gl.getExtension("EXT_color_buffer_float"), { p, u } = build(NUBES, ["uN"]), tex = gl.createTexture(), fb = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (fine) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, n, n, 0, gl.RG, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.viewport(0, 0, n, n);
    gl.useProgram(p);
    gl.bindTexture(gl.TEXTURE_2D, noise); gl.uniform1i(u.uN, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.deleteFramebuffer(fb); gl.deleteProgram(p);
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
    mixProg = build(MIX, ["uR", "uT", "uC", "uE", "uA", "uB", "uK", "uDim", "uPx"]);
    /* Ruido de partida siempre igual: así la foto fija y la escena casan */
    const raw = new Uint8Array(256 * 256 * 4); let s = 20261228;
    for (let i = 0; i < raw.length; i++) { s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 | 0; raw[i] = (s ^ (s >>> 13)) >>> 11 & 255; }
    noise = texture(raw, true, 256);
    clouds = bake();
    targets = [0, 1].map(() => {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      return { tex, fb: gl.createFramebuffer(), w: 0, h: 0 };
    });
  }

  let now = "", before = "", next = "", mixAt = 0, mixMs = 1500, clock = 11, last = 0;
  let scale = 1, budget = HOLGURA, focusX = 0, focusTo = 0, dimTo = 1, dim = 1;
  let mx = 0, my = 0, tx = 0, ty = 0, launchAt = 0, launchMs = 0, raf = 0, timer = 0, paused = false, dead = false, slow = 0, quick = 0, frames = 0;
  let cssW = 0, cssH = 0, cssDirty = false;
  /* Lo que cuesta cada escena en este aparato, en ms por megapíxel; quiet: se queda en foto */
  const cost = new Map(); let area = 1, top = 1, quiet = false, retry = 0, recheckAt = 0;

  /* Las medidas CSS del lienzo se leen al redimensionar, no en cada fotograma */
  function measureCanvas() {
    cssW = canvas.clientWidth || 0; cssH = canvas.clientHeight || 0;
    const dpr = Math.min(devicePixelRatio || 1, 1.5), w = Math.max(2, Math.round(cssW * dpr)), h = Math.max(2, Math.round(cssH * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      /* En foto quieta cambiar el tamaño del lienzo lo deja en blanco: se
         aplaza hasta que vuelva a pintarse */
      if (quiet && !paused && !still) cssDirty = true;
      else { canvas.width = w; canvas.height = h; cssDirty = false; }
    } else cssDirty = false;
    /* Las fotos miden 1920: pintar a más no enseña nada nuevo */
    if (cssW) { area = cssW * cssH / 1e6; top = Math.min(1, 1920 / cssW); }
  }
  function size() {
    if (cssDirty || !cssW || !cssH) measureCanvas();
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    return [Math.max(2, Math.round(cssW * dpr)), Math.max(2, Math.round(cssH * dpr))];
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
    const { p, u } = programs.get(id), def = ESCENAS[id], d = DATOS[id], other = def.otra ? DATOS[def.otra] : null, set = sets.get(id);
    target(t, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
    gl.viewport(0, 0, w, h);
    gl.useProgram(p);
    SAMPLERS.forEach((n, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, n === "uN" ? noise : n === "uW" ? clouds : set[n] || noise); gl.uniform1i(u[n], i); });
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
  /* Leer un punto obliga a la gráfica a terminar: es el único cronómetro que hay en todos los navegadores */
  const dot = new Uint8Array(4), sync = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, targets[0].fb); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, dot); };
  function weigh(id, w, h) {
    target(targets[0], w, h);
    sync(); const from = performance.now();
    scene(id, targets[0], w, h, 0); sync();
    return (performance.now() - from) / (w * h / 1e6);
  }
  function fit() {
    const k = fitScale((cost.get(now) || 0) + (mixAt && cost.get(before) || 0), area * top * top, budget) * top;
    /* Un cambio pequeño no compensa el saltito que se nota */
    if (!k) scale = MINIMA * top; else if (Math.abs(k / scale - 1) > .12 || k === top) scale = k;
    return k;
  }
  /* La primera vez que sale una escena se pinta tres veces en pequeño; la primera no vale, que aún está arrancando */
  function measure(id) {
    size();
    const side = Math.sqrt(area * 1e6), w = Math.round(side * .45), h = Math.round(side * .25);
    cost.set(id, Math.min(...[0, 1, 2].map(() => weigh(id, w, h)).slice(1)));
    recheckAt = performance.now() + 15000;
  }
  function rest() {
    stop();
    recheckAt = 0;
    quiet = true; mixAt = 0; before = "";
    onShow(now, false);
    /* Pudo pillar al equipo ocupado: otras dos oportunidades */
    const id = now;
    if (retry++ < 2) setTimeout(() => { if (dead || now !== id || !quiet || paused || !sets.has(id) || document.hidden) return; try { measure(id); } catch (e) { return fail(e); } budget = HOLGURA; if (fit()) { quiet = false; frames = slow = 0; wake(); onShow(id, true); } else rest(); }, 4000);
  }
  function paint(at) {
    const [W, H] = size();
    const css = Math.min(devicePixelRatio || 1, 1.5), w = Math.max(2, Math.round(W / css * scale)), h = Math.max(2, Math.round(H / css * scale));
    let k = mixAt ? Math.min(1, (at - mixAt) / mixMs) : 1;
    if (still) k = 1;
    const e = launchAt ? Math.min(1, (at - launchAt) / launchMs) : 0, energy = e * e * (3 - 2 * e);
    scene(now, targets[0], w, h, energy);
    if (k < 1 && before && sets.has(before)) scene(before, targets[1], w, h, 0);
    else { if (before) { before = ""; trim(); } if (mixAt) { mixAt = 0; fit(); } k = 1; }
    const { p, u } = mixProg;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.useProgram(p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, targets[0].tex); gl.uniform1i(u.uA, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, (k < 1 ? targets[1] : targets[0]).tex); gl.uniform1i(u.uB, 1);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform2f(u.uR, W, H); gl.uniform1f(u.uK, k); gl.uniform1f(u.uT, clock); gl.uniform1f(u.uE, energy); gl.uniform1f(u.uC, focusX * W / H); gl.uniform1f(u.uDim, dim);
    gl.uniform3f(u.uPx, 1 / w, 1 / h, Math.min(.5, (1 - scale) * .9));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  /* A 30 imágenes por segundo como mucho cuando no hay cambio ni salto ni se mueve el ratón: basta para un
     fondo y ahorra batería. Cada poco se vuelve a medir, porque un portátil que se calienta va más despacio. */
  function tick(at) {
    raf = 0;
    if (dead || paused || quiet || document.hidden || !now) return;
    const busy = mixAt || launchAt, moving = Math.abs(tx - mx) + Math.abs(ty - my) > .02;
    if (!busy && !moving && at - last < 30) { schedule(30 - (at - last)); return; }
    const gap = at - last;
    last = at;
    const dt = Math.min(.1, gap / 1000);
    clock += dt;
    const ease = 1 - Math.exp(-dt * 2.6);
    mx += (tx - mx) * ease; my += (ty - my) * ease; focusX += (focusTo - focusX) * ease; dim += (dimTo - dim) * ease;
    try { paint(at); } catch (e) { fail(e); return; }
    if (++frames > 6 && gap < 1000 && !busy) {
      /* Llega tarde aunque la medida diga que puede: hay algo más usando la gráfica, así que se pide menos */
      if (gap > 48) {
        quick = 0;
        if (++slow > 5) {
          slow = 0;
          if (scale <= MINIMA * top && gap > 90) return rest();
          /* Solo se vuelve a medir si los fotogramas empeoran (calor, otra
             tarea en la gráfica): en reposo no se llama a readPixels. */
          try { const t = targets[0]; cost.set(now, (cost.get(now) + weigh(now, t.w, t.h)) / 2); } catch (e) { fail(e); return; }
          budget = Math.max(3, budget * .7);
          recheckAt = performance.now() + 15000;
          if (!fit()) return rest();
        }
      }
      else { slow = 0; if (++quick > 600 && budget < HOLGURA) { quick = 0; budget = Math.min(HOLGURA, budget * 1.2); } }
    }
    schedule(0);
  }
  function stop() {
    if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(raf);
    raf = 0;
    clearTimeout(timer); timer = 0;
    clearTimeout(wake.t);
  }
  function schedule(delay = 0) {
    if (dead || paused || quiet || document.hidden || !now) return;
    clearTimeout(timer); timer = 0;
    if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(raf);
    raf = 0;
    const go = () => {
      timer = 0;
      if (dead || paused || quiet || document.hidden || !now) return;
      raf = requestAnimationFrame(tick);
    };
    if (delay > 0) timer = setTimeout(go, delay);
    else raf = requestAnimationFrame(tick);
  }
  const wake = () => {
    if (dead || !now) return;
    if (still || paused) { clearTimeout(wake.t); wake.t = setTimeout(() => { if (dead || !sets.has(now)) return; focusX = focusTo; dim = dimTo; mixAt = 0; before = ""; const s = scale; size(); scale = top; try { paint(performance.now()); } catch (e) { fail(e); } scale = s; }, 30); return; }
    if (quiet) return;
    /* Un pico pasajero no deja la calidad clavada baja para siempre: de vez
       en cuando se vuelve a medir, solo al despertar o al redimensionar. */
    if (recheckAt && performance.now() >= recheckAt) {
      if (scale < top && cost.has(now) && sets.has(now)) {
        try { measure(now); } catch (e) { return fail(e); }
        budget = HOLGURA;
        if (!fit()) return rest();
      } else recheckAt = 0;
    }
    /* Se cargó en pausa: aún no se sabe lo que cuesta */
    if (!cost.has(now) && sets.has(now)) { try { measure(now); } catch (e) { return fail(e); } if (!fit()) return rest(); }
    if (!raf && !timer && !document.hidden) { last = performance.now() - 33; schedule(0); }
  };
  function fail(e) { if (dead) return; dead = true; console.warn("Escena:", e && e.message); onFail(e); }

  const move = e => { if (e.pointerType === "touch") return; tx = (e.clientX / innerWidth - .5) * 2; ty = -(e.clientY / innerHeight - .5) * 2; };
  const lost = e => { e.preventDefault(); stop(); };
  const back = () => { try { setup(); const id = next || now; now = ""; before = ""; next = ""; show(id, { instant: true }); } catch (e) { fail(e); } };
  const onResize = () => { measureCanvas(); stop(); wake(); };
  const onVisibility = () => { if (document.hidden) stop(); else wake(); };
  let ro = null;
  if (typeof ResizeObserver !== "undefined") {
    try { ro = new ResizeObserver(() => { measureCanvas(); stop(); wake(); }); ro.observe(canvas); } catch { ro = null; }
  }
  addEventListener("pointermove", move, { passive: true });
  addEventListener("resize", onResize);
  document.addEventListener("visibilitychange", onVisibility);
  canvas.addEventListener("webglcontextlost", lost);
  canvas.addEventListener("webglcontextrestored", back);
  try { setup(); } catch (e) { dead = true; console.warn("Escena:", e.message); return null; }
  measureCanvas();

  async function show(id, { instant = false } = {}) {
    if (dead || !ESCENAS[id] || id === next) return;
    if (id === now) { next = ""; wake(); onShow(id, !quiet); return; }
    next = id;
    /* Sin red, se queda la foto: no es motivo para apagar las demás escenas */
    try { await load(id); } catch (e) { if (next === id) next = ""; console.warn("Escena:", e.message); return; }
    if (dead || next !== id || !sets.has(id)) return;
    try { await program(id); } catch (e) { return fail(e); }
    if (dead || next !== id || !sets.has(id) || !programs.has(id)) return;
    measureCanvas();
    recheckAt = 0;
    try { if (!still && !paused && !cost.has(id)) measure(id); } catch (e) { return fail(e); }
    next = "";
    before = instant || still || paused || quiet ? "" : now;
    quiet = false; retry = 0;
    now = id;
    mixAt = before ? performance.now() : 0;
    if (!still && !paused && !fit()) return rest();
    trim();
    wake();
    onShow(id, true);
  }
  return {
    show,
    /* Dónde está el centro de la escena, en fracción del ancho (0 es el medio) */
    focus(x) { focusTo = x; if (!frames) focusX = x; wake(); },
    dim(v) { dimTo = v; wake(); },
    launch(ms = 1500) { if (still || paused || dead) return; launchAt = performance.now(); launchMs = ms; wake(); },
    pause(on) { paused = on; if (on) stop(); else wake(); },
    /* Para las pruebas y las capturas */
    freeze(t, k = 1) { clock = t; scale = k; paused = true; stop(); mixAt = 0; before = ""; focusX = focusTo; dim = dimTo; paint(performance.now()); },
    get scale() { return scale; },
    get showing() { return now; },
    destroy() {
      dead = true;
      stop();
      if (ro) ro.disconnect();
      removeEventListener("pointermove", move);
      removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibility);
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", back);
      const x = gl.getExtension("WEBGL_lose_context");
      if (x) x.loseContext();
    }
  };
}
