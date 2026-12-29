/* La foto que se mueve: el agua ondula y brilla, el follaje se mece y la lava
   late, sobre la propia imagen del plano.

   Una máscara pequeña dice qué es cada sitio (rojo agua, verde follaje, azul
   lava). La tarjeta gráfica vuelve a pintar solo esos sitios con la imagen un
   poco desplazada; el resto queda como está. Sin WebGL la foto se queda
   quieta, que también vale. */

const VERT = "attribute vec2 p; varying vec2 v; void main() { v = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }";
const FRAG = `precision highp float;
varying vec2 v;
uniform sampler2D uImg, uMask;
uniform vec2 uView, uSpan, uGrid, uOff, uScale;
uniform float uT, uWind;
float h(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1., 0.)), f.x), mix(h(i + vec2(0., 1.)), h(i + vec2(1., 1.)), f.x), f.y); }
void main() {
  vec2 c = uView + vec2(v.x, 1. - v.y) * uSpan;
  if (c.x < 0. || c.y < 0. || c.x > uGrid.x || c.y > uGrid.y) discard;
  vec3 m = texture2D(uMask, c / uGrid).rgb;
  float a = max(m.r, max(m.g, m.b));
  if (a < .03) discard;
  vec2 d = vec2(0.), q = c;
  if (m.r > .02) {
    vec2 w1 = vec2(n(c * 1.3 + uT * vec2(.32, .21)), n(c * 1.3 + 40. + uT * vec2(-.24, .29))) - .5;
    vec2 w2 = vec2(n(c * 3.4 - uT * vec2(.5, .33)), n(c * 3.4 + 9. + uT * vec2(.41, -.52))) - .5;
    d += (w1 * .16 + w2 * .055) * m.r;
    q += w1 * 1.3 + w2 * .4;
  }
  if (m.g > .02) {
    float ph = n(c * .45) * 6.28;
    vec2 dir = vec2(cos(uWind), sin(uWind));
    d += (dir * (sin(uT * 1.25 + ph + dot(c, dir) * .5) * .032 + sin(uT * 2.9 + ph * 2.3) * .011) + (vec2(n(c * 4. + uT * .9), n(c * 4. + 17. - uT * .8)) - .5) * .022) * m.g;
  }
  if (m.b > .02) d += (vec2(n(c * .9 + uT * .1), n(c * .9 + 30. - uT * .08)) - .5) * .2 * m.b;
  vec3 col = texture2D(uImg, (c + d) * uScale + uOff).rgb;
  float lum = dot(col, vec3(.3, .59, .11));
  if (m.r > .02) {
    float g = (1. - abs(2. * n(q * 1.7 + uT * vec2(.22, .1)) - 1.)) * (1. - abs(2. * n(q * 2.3 - uT * vec2(.12, .2)) - 1.));
    col += m.r * pow(g, 5.) * (.05 + lum * .4) * vec3(.62, .78, .85);
  }
  if (m.b > .02) col *= 1. + m.b * lum * (.45 * sin(uT * .9 + n(c * .6) * 9.) + .25 * (n(c * 2. + uT * .7) - .5));
  float k = smoothstep(.03, .3, a);
  gl_FragColor = vec4(min(col, 1.) * k, k);
}`;

/* Lo más que se pinta en cada fotograma, y lo menos si el aparato no da más */
const MAX_PIXELS = 2.4e6, MIN_PIXELS = 0.6e6;

/* El trozo de la máscara donde algo se mueve, de 0 a 1, o null si nada */
export function movingBox(px, w, h) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
    if (Math.max(px[i], px[i + 1], px[i + 2]) < 16) continue;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return x1 < 0 ? null : [Math.max(0, x0 - 1) / w, Math.max(0, y0 - 1) / h, Math.min(w, x1 + 2) / w, Math.min(h, y1 + 2) / h];
}

class Motion {
  constructor() {
    this.canvas = document.createElement("canvas");
    const gl = this.gl = this.canvas.getContext("webgl", { premultipliedAlpha: true, preserveDrawingBuffer: true, alpha: true, antialias: false, depth: false });
    this.ok = !!gl && this.init();
  }
  init() {
    const gl = this.gl, p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(s)); return false; }
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return false;
    gl.useProgram(p);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(p, "p");
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    this.u = Object.fromEntries(["uImg", "uMask", "uView", "uSpan", "uGrid", "uOff", "uScale", "uT", "uWind"].map(k => [k, gl.getUniformLocation(p, k)]));
    this.tex = [0, 1].map(i => {
      const t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      return t;
    });
    gl.uniform1i(this.u.uImg, 0); gl.uniform1i(this.u.uMask, 1);
    this.box = null; this.maxPixels = MAX_PIXELS;
    this.max = Math.min(3072, gl.getParameter(gl.MAX_TEXTURE_SIZE));
    return true;
  }
  put(unit, src) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, this.tex[unit]);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
  }
  /* key cambia cuando cambia la imagen: subirla a la tarjeta cuesta */
  setImage(key, src, w, h) {
    if (this._img === key) return;
    this._img = key; this.maxPixels = MAX_PIXELS;
    const k = Math.min(1, this.max / Math.max(w, h));
    if (k < 1) {
      const c = document.createElement("canvas"); c.width = Math.round(w * k); c.height = Math.round(h * k);
      c.getContext("2d").drawImage(src, 0, 0, c.width, c.height); src = c;
    }
    this.put(0, src);
  }
  setMask(key, src) {
    if (this._mask === key) return;
    /* La clave puede ser la máscara entera en texto: para la vista basta un
       contador que sube cuando cambia, sin copiarla a cada fotograma */
    this._mask = key; this._maskSeq = (this._maskSeq || 0) + 1; this.put(1, src);
    const c = document.createElement("canvas"), w = c.width = src.naturalWidth || src.width, h = c.height = src.naturalHeight || src.height, x = c.getContext("2d", { willReadFrequently: true });
    x.drawImage(src, 0, 0);
    this.box = movingBox(x.getImageData(0, 0, w, h).data, w, h);
  }
  get live() { return !!this.box && this.maxPixels > 0; }
  /* El aparato no llega: menos puntos y, en último caso, la foto quieta hasta
     que cambie de plano. Devuelve si quedaba algo que aflojar. */
  ease(last = false) {
    if (!this.live) return false;
    if (this.maxPixels > MIN_PIXELS) this.maxPixels = Math.max(MIN_PIXELS, this.maxPixels * 0.6);
    else if (last) this.maxPixels = 0;
    else return false;
    return true;
  }
  /* La máscara que viaja con el mapa: se descifra una vez. Devuelve si está lista. */
  loadMask(data, done) {
    if (this._mask === data) return true;
    if (this._loading !== data) {
      this._loading = data;
      const img = new Image();
      img.onload = () => { if (this._loading === data) { this.setMask(data, img); done && done(); } };
      img.src = data;
    }
    return false;
  }
  /* El tablero en (x, y), con cell píxeles por casilla, recortado a la vista.
     off y scale: de casillas a la imagen (de 0 a 1). */
  render(ctx, { x, y, cell, cols, rows, vw, vh, dpr = 1, off = [0, 0], scale = [1 / cols, 1 / rows], wind = 30, maxPixels = MAX_PIXELS }, t) {
    const b = this.box;
    if (!this.live) return;
    const W = cols * cell, H = rows * cell, x0 = Math.max(0, Math.floor(x + b[0] * W)), y0 = Math.max(0, Math.floor(y + b[1] * H));
    const w = Math.min(vw, Math.ceil(x + b[2] * W)) - x0, h = Math.min(vh, Math.ceil(y + b[3] * H)) - y0;
    if (w < 2 || h < 2) return;
    const s = Math.min(dpr, Math.sqrt(Math.min(maxPixels, this.maxPixels) / (w * h))), rw = Math.max(2, Math.round(w * s)), rh = Math.max(2, Math.round(h * s)), gl = this.gl, u = this.u, cv = this.canvas;
    const now = performance.now();
    const view = `${rw}|${rh}|${x0 - x}|${y0 - y}|${cell}|${cols}|${rows}|${off[0]}|${off[1]}|${scale[0]}|${scale[1]}|${this._img}|${this._maskSeq || 0}|${wind}`;
    const blit = () => {
      ctx.save(); ctx.imageSmoothingEnabled = true;
      ctx.drawImage(cv, 0, cv.height - rh, rw, rh, x0, y0, w, h);
      ctx.restore();
    };
    if (this._view === view && now - (this._at || 0) < 32) { blit(); return; }
    this._view = view; this._at = now;
    if (cv.width < rw || cv.height < rh || cv.width * cv.height > rw * rh * 4) {
      cv.width = Math.ceil(rw / 64) * 64; cv.height = Math.ceil(rh / 64) * 64;
    }
    gl.viewport(0, 0, rw, rh); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(u.uView, (x0 - x) / cell, (y0 - y) / cell); gl.uniform2f(u.uSpan, w / cell, h / cell); gl.uniform2f(u.uGrid, cols, rows);
    gl.uniform2f(u.uOff, ...off); gl.uniform2f(u.uScale, ...scale);
    gl.uniform1f(u.uT, t % 3600); gl.uniform1f(u.uWind, wind * Math.PI / 180);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    blit();
  }
}

const pool = new Map();
/* Las claves de imagen y máscara salen de un contador común: el Motion
   guardado sobrevive a quien lo usa (la forja se abre y se cierra) y una
   clave repetida daría por puesta la textura anterior */
let motionKey = 0;
export const nextMotionKey = () => ++motionKey;
/* Uno por quien lo usa (el tablero, la forja), o null si no hay WebGL */
export function getMotion(name = "map") {
  if (!pool.has(name)) { let m; try { m = new Motion(); } catch { m = { ok: false }; } pool.set(name, m); }
  const m = pool.get(name);
  /* Los móviles retiran la tarjeta a las pestañas de fondo: se empieza de nuevo */
  if (m.ok && m.gl.isContextLost()) { pool.delete(name); return getMotion(name); }
  return m.ok ? m : null;
}
