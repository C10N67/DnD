/* La forja de mapas: el pintor realista.

   Lo que hace que un plano parezca un lugar y no un dibujo: terrenos que se
   funden unos con otros, agua con hondura y orilla mojada, muros con grosor
   (el lomo de sillares o de vigas y la cara que baja hasta el suelo, en
   sombra), puertas de tablas y herraje, sombras que echan los muros y los
   objetos, y luz que se para en las paredes.

   Aquí solo hay piezas sueltas; el orden lo lleva renderDesign
   (forja-draw.js). Todo en Canvas 2D: funciona igual sin tarjeta gráfica. */

import { rng, noise2, lightPoly, smoothPath } from "./forja-core.js";
import { matPattern, planPattern, hasMat, photoOf } from "./forja-mats.js";
import { SPRITES, drawSprite } from "./forja-sprites.js";

/* Hacia dónde cae la sombra: el sol está arriba a la izquierda */
const SUN = [0.6, 0.8];
/* Lo que levanta un muro, en casillas, para su sombra */
const WALL_H = 0.55;
/* Lo ancha que se ve la cara del muro que da a la sala, en casillas */
const FACE = 0.15;

const canvasOf = (w, h) => { const c = document.createElement("canvas"); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };

/* ---------- Máscaras a poca resolución ----------
   Una silueta desenfocada y mordida con ruido: el borde de la hierba, la
   hondura del agua, la sombra. Se pintan en casillas y se estiran. */
const quality = (cols, rows, ppc) => Math.max(3, Math.min(14, ppc, Math.sqrt(9e5 / (cols * rows))));

function boxBlur(a, W, H, r) {
  r = Math.round(r);
  if (r < 1) return a;
  const b = new Float32Array(W * H), k = 1 / (2 * r + 1), cl = (v, m) => (v < 0 ? 0 : v > m ? m : v);
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0, o = 0; y < H; y++, o += W) {
      let s = 0;
      for (let x = -r; x <= r; x++) s += a[o + cl(x, W - 1)];
      for (let x = 0; x < W; x++) { b[o + x] = s * k; s += a[o + cl(x + r + 1, W - 1)] - a[o + cl(x - r, W - 1)]; }
    }
    for (let x = 0; x < W; x++) {
      let s = 0;
      for (let y = -r; y <= r; y++) s += b[cl(y, H - 1) * W + x];
      for (let y = 0; y < H; y++) { a[y * W + x] = s * k; s += b[cl(y + r + 1, H - 1) * W + x] - b[cl(y - r, H - 1) * W + x]; }
    }
  }
  return a;
}

/* draw(ctx) pinta la silueta en casillas. Devuelve los valores (0 a 1).
   Si se le da la caja de la pieza en casillas, solo se pinta ese trozo más el
   margen que ocupa el difuminado: en un plano grande una mancha pequeña ya no
   obliga a leer y desenfocar el mapa entero. */
export function field(design, ppc, blur, draw, box = null) {
  const q = quality(design.cols, design.rows, ppc);
  const fullW = Math.ceil(design.cols * q), fullH = Math.ceil(design.rows * q);
  let x0 = 0, y0 = 0, x1 = fullW, y1 = fullH;
  if (box) {
    const pad = 2 * Math.round(blur * q) + 2;
    x0 = Math.max(0, Math.floor(box.x * q) - pad);
    y0 = Math.max(0, Math.floor(box.y * q) - pad);
    x1 = Math.min(fullW, Math.ceil((box.x + box.w) * q) + pad);
    y1 = Math.min(fullH, Math.ceil((box.y + box.h) * q) + pad);
  }
  const W = Math.max(0, x1 - x0), H = Math.max(0, y1 - y0);
  const c = canvasOf(W, H), x = c.getContext("2d", { willReadFrequently: true });
  if (W && H) {
    x.translate(-x0, -y0);
    x.scale(q, q);
    x.fillStyle = x.strokeStyle = "#000"; x.lineJoin = x.lineCap = "round";
    draw(x);
  }
  const d = W && H ? x.getImageData(0, 0, W, H).data : null, v = new Float32Array(W * H);
  if (d) for (let i = 0; i < v.length; i++) v[i] = d[i * 4 + 3] / 255;
  return { W, H, q, x0, y0, fullW, fullH, v: boxBlur(v, W, H, blur * q) };
}
/* Los valores hechos lienzo: f(valor, ruido) da la opacidad */
let grain = null;
const GRAIN = 256;
function noiseTile() {
  if (grain) return grain;
  grain = new Float32Array(GRAIN * GRAIN);
  for (let y = 0; y < GRAIN; y++) for (let x = 0; x < GRAIN; x++) grain[y * GRAIN + x] = noise2(x / 9, y / 9, 5) * 0.6 + noise2(x / 3.1, y / 3.1, 9) * 0.4;
  return grain;
}
export function toMask(F, f, rgb = [0, 0, 0]) {
  if (!F.W || !F.H) return null;
  const c = canvasOf(F.W, F.H), x = c.getContext("2d"), img = x.createImageData(F.W, F.H), n = noiseTile(), d = img.data;
  for (let y = 0, i = 0; y < F.H; y++) {
    const gy = (F.y0 + y) % GRAIN;
    for (let xx = 0; xx < F.W; xx++, i++) {
      const o = i * 4;
      d[o] = rgb[0]; d[o + 1] = rgb[1]; d[o + 2] = rgb[2];
      d[o + 3] = 255 * f(F.v[i], n[gy * GRAIN + ((F.x0 + xx) % GRAIN)]);
    }
  }
  x.putImageData(img, 0, 0);
  c._crop = { x0: F.x0, y0: F.y0, w: F.W, h: F.H, fullW: F.fullW, fullH: F.fullH };
  return c;
}
const step = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
function lay(ctx, c, W, H, alpha = 1, op = "source-over") {
  if (!c) return;
  ctx.save();
  ctx.globalAlpha *= alpha; ctx.globalCompositeOperation = op; ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
  const m = c._crop;
  if (m) {
    const sx = W / m.fullW, sy = H / m.fullH;
    ctx.drawImage(c, m.x0 * sx, m.y0 * sy, m.w * sx, m.h * sy);
  } else ctx.drawImage(c, 0, 0, W, H);
  ctx.restore();
}
const cropRect = (c, W, H) => {
  const m = c && c._crop;
  if (!m) return { x0: 0, y0: 0, x1: W, y1: H };
  const sx = W / m.fullW, sy = H / m.fullH;
  return { x0: m.x0 * sx, y0: m.y0 * sy, x1: (m.x0 + m.w) * sx, y1: (m.y0 + m.h) * sy };
};
function unionRect(canvases, W, H) {
  let x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (const c of canvases) {
    const r = cropRect(c, W, H);
    if (r.x0 < x0) x0 = r.x0; if (r.y0 < y0) y0 = r.y0;
    if (r.x1 > x1) x1 = r.x1; if (r.y1 > y1) y1 = r.y1;
  }
  return { x0: Math.max(0, Math.floor(x0)), y0: Math.max(0, Math.floor(y0)), x1: Math.min(W, Math.ceil(x1)), y1: Math.min(H, Math.ceil(y1)) };
}

const trace = (x, loops, close = true) => { x.beginPath(); for (const l of loops) { l.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); if (close) x.closePath(); } };

/* ---------- Terreno ----------
   Un material cuyo borde se deshace en el de debajo. draw pinta la silueta;
   box, en casillas, dice dónde está para no gastar un lienzo entero. */
export function blend(ctx, design, ppc, mat, draw, { box = null, soft = 0.3, ragged = 0.5 } = {}) {
  const W = design.cols * ppc, H = design.rows * ppc;
  const b = box || { x: 0, y: 0, w: design.cols, h: design.rows };
  const x0 = Math.max(0, Math.floor((b.x - 1) * ppc)), y0 = Math.max(0, Math.floor((b.y - 1) * ppc));
  const x1 = Math.min(W, Math.ceil((b.x + b.w + 1) * ppc)), y1 = Math.min(H, Math.ceil((b.y + b.h + 1) * ppc));
  if (x1 <= x0 || y1 <= y0) return;
  const mask = toMask(field(design, ppc, soft, draw, box), (v, n) => step(0.36, 0.64, v + n * ragged * Math.min(1, 4 * v * (1 - v) + 0.05)));
  if (!mask) return;
  const l = canvasOf(x1 - x0, y1 - y0), x = l.getContext("2d");
  x.translate(-x0, -y0);
  x.fillStyle = planPattern(x, mat, ppc, W, H); x.fillRect(x0, y0, x1 - x0, y1 - y0);
  lay(x, mask, W, H, 1, "destination-in");
  ctx.drawImage(l, x0, y0);
}

/* ---------- Agua ----------
   El fondo se ve en la orilla y se pierde en lo hondo; la tierra de al lado
   está mojada. draw pinta la silueta de toda el agua. */
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const BED = { sea: "sand", swamp: "mud", still: "cave" };
export function water(ctx, design, ppc, st, draw, { reach = 1.1, box = null } = {}) {
  const W = design.cols * ppc, H = design.rows * ppc, swamp = st.waterMotion === "swamp";
  const F = field(design, ppc, 0.14, draw, box), D = field(design, ppc, reach, draw, box);
  const first = toMask(F, (v, n) => step(0.02, 0.5, v + n * 0.1 * v) * 0.5, [12, 10, 6]);
  if (!first) return;
  lay(ctx, first, W, H);
  const col = hex(st.water), at = k => `rgb(${col.map(v => Math.round(v * k)).join(",")})`;
  const deep = toMask(D, (v, n) => step(0.42, 0.95, v + n * 0.05) * (swamp ? 0.95 : 0.9), col.map(v => v * (swamp ? 0.42 : 0.5)));
  const edge = toMask(F, (v, n) => step(0.44, 0.56, v + n * 0.12));
  const r = unionRect([first, deep, edge], W, H);
  const lx = r.x1 - r.x0, ly = r.y1 - r.y0;
  if (lx <= 0 || ly <= 0) return;
  const l = canvasOf(lx, ly), x = l.getContext("2d");
  x.translate(-r.x0, -r.y0);
  x.fillStyle = planPattern(x, BED[st.waterMotion] || "cave", ppc, W, H); x.fillRect(r.x0, r.y0, lx, ly);
  x.globalCompositeOperation = "multiply"; x.fillStyle = at(1.55); x.fillRect(r.x0, r.y0, lx, ly);
  x.globalCompositeOperation = "source-over";
  lay(x, deep, W, H);
  const wave = ripples(x, ppc);
  if (wave) { x.globalCompositeOperation = "soft-light"; x.globalAlpha = st.waterMotion === "sea" ? 0.75 : swamp ? 0.25 : 0.45; x.fillStyle = wave; x.fillRect(r.x0, r.y0, lx, ly); x.globalAlpha = 1; }
  lay(x, edge, W, H, 1, "destination-in");
  ctx.drawImage(l, r.x0, r.y0);
  /* La raya de espuma donde el mar toca la arena */
  if (st.waterMotion === "sea") lay(ctx, toMask(F, (v, n) => step(0.5, 0.6, v) * step(0.86, 0.66, v) * step(-0.35, 0.5, n) * 0.6, [232, 240, 240]), W, H);
}
/* El oleaje de una imagen quieta: la pendiente de las olas (oleaje.webp)
   alumbrada por el sol, en gris */
let rippleTile = null;
function ripples(ctx, ppc) {
  const img = photoOf("oleaje");
  if (!img) return null;
  if (!rippleTile) {
    rippleTile = canvasOf(img.width, img.height);
    const x = rippleTile.getContext("2d");
    x.drawImage(img, 0, 0);
    const im = x.getImageData(0, 0, img.width, img.height), d = im.data;
    for (let o = 0; o < d.length; o += 4) d[o] = d[o + 1] = d[o + 2] = 128 + ((d[o] - 128) * SUN[0] + (d[o + 1] - 128) * SUN[1]) * 1.5 + Math.max(0, d[o + 2] - 150) * 0.35;
    x.putImageData(im, 0, 0);
  }
  const p = ctx.createPattern(rippleTile, "repeat");
  p.setTransform(new DOMMatrix().scale(6 * ppc / rippleTile.width));
  return p;
}

/* ---------- Sombras ---------- */
/* Una silueta arrastrada en la dirección de la luz: draw(ctx, n, i) la pinta
   n veces, cada vez un poco más allá */
function cast(design, ppc, len, blur, draw) {
  return toMask(field(design, ppc, blur, x => {
    const n = Math.max(1, Math.ceil(len * 9));
    for (let i = 0; i <= n; i++) { x.save(); x.translate(SUN[0] * len * i / n, SUN[1] * len * i / n); draw(x); x.restore(); }
  }), v => v);
}
/* La sombra que el edificio echa fuera */
export function buildingShadow(ctx, design, ppc, loops, st) {
  if (!loops.length) return;
  lay(ctx, cast(design, ppc, WALL_H, 0.09, x => { trace(x, loops); x.fill("evenodd"); x.lineWidth = st.wallWidth; x.stroke(); }), design.cols * ppc, design.rows * ppc, 0.6);
}
/* Dentro: el rincón en penumbra a lo largo de las paredes, y la sombra corta
   de cada muro hacia donde no llega la luz */
export function wallShade(ctx, design, ppc, loops, walls, st) {
  const W = design.cols * ppc, H = design.rows * ppc, w = st.wallWidth;
  const line = (x, k) => { x.lineWidth = w + k; trace(x, loops); x.stroke(); trace(x, walls, false); x.stroke(); };
  lay(ctx, toMask(field(design, ppc, 0.34, x => line(x, 0.62)), v => v), W, H, 0.62);
  lay(ctx, cast(design, ppc, 0.3, 0.06, x => line(x, 0.14)), W, H, 0.4);
}
/* La roca maciza que rodea una mazmorra o una cueva: se ve junto a las salas
   y se pierde en lo negro */
export function depthsShade(ctx, design, ppc, loops) {
  if (!loops.length) return;
  lay(ctx, toMask(field(design, ppc, 0.85, x => { trace(x, loops); x.fill("evenodd"); x.lineWidth = 1.1; x.stroke(); }), (v, n) => 0.97 * (1 - step(0.1, 0.98, v + n * 0.08))), design.cols * ppc, design.rows * ppc);
}
export function propShadows(ctx, design, ppc, items, indoors) {
  const tall = it => (it.kind === "img" ? 0.12 : SPRITES[it.kind] ? SPRITES[it.kind][1] : 0);
  /* Sobre una foto, las sombras caen como en ella */
  const [dx, dy, stretch] = (design.base && design.base.sun) || [...SUN, 0.62];
  const list = items.filter(it => tall(it) > 0);
  if (!list.length) return;
  const W = design.cols * ppc, H = design.rows * ppc;
  const put = (x, it, dx, dy, k = 1) => { x.save(); x.translate(it.x + dx, it.y + dy); x.rotate((it.rot || 0) * Math.PI / 180); x.scale((it.flip ? -1 : 1) * it.scale * k, it.scale * k); drawSprite(x, it); x.restore(); };
  lay(ctx, toMask(field(design, ppc, 0.05, x => {
    for (const it of list) {
      /* Bajo techo no hay sol: la sombra es corta, de lámpara */
      const len = Math.min(3, tall(it) * it.scale * (indoors(it) ? 0.28 : stretch)), n = Math.max(1, Math.ceil(len * 8));
      for (let i = 1; i <= n; i++) put(x, it, dx * len * i / n, dy * len * i / n);
    }
  }), v => v), W, H, 0.52);
  /* El roce con el suelo */
  lay(ctx, toMask(field(design, ppc, 0.09, x => { for (const it of list) put(x, it, 0, 0, 1.04); }), v => v), W, H, 0.45);
}

/* ---------- Muros ----------
   Una tira a lo largo de un trazo, a escuadra en las esquinas. Cada tramo se
   pinta en sus propias coordenadas (x a lo largo, y hacia dentro), así las
   hileras de piedra siguen al muro gire hacia donde gire. */
function strip(ctx, line, closed, y0, y1, ppc, paint) {
  const n = line.length, segs = closed ? n : n - 1, dir = [];
  for (let i = 0; i < segs; i++) {
    const a = line[i], b = line[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6;
    dir.push([(b[0] - a[0]) / L, (b[1] - a[1]) / L, L]);
  }
  /* Cuánto se corre el corte a inglete de cada extremo por casilla de ancho */
  const miter = (u, v) => { if (!u || !v) return 0; const c = u[0] * v[0] + u[1] * v[1], s = u[0] * v[1] - u[1] * v[0]; return Math.max(-1.6, Math.min(1.6, s / (1 + Math.max(-0.6, c)))); };
  let along = 0;
  for (let i = 0; i < segs; i++) {
    const [ux, uy, L] = dir[i], a = line[i];
    const m0 = miter(closed || i ? dir[(i - 1 + segs) % segs] : null, dir[i]), m1 = miter(dir[i], closed || i < segs - 1 ? dir[(i + 1) % segs] : null);
    ctx.save();
    ctx.transform(ppc * ux, ppc * uy, -ppc * uy, ppc * ux, ppc * a[0], ppc * a[1]);
    const e = 0.6 / ppc;
    ctx.beginPath();
    ctx.moveTo(m0 * y0 - e, y0); ctx.lineTo(L - m1 * y0 + e, y0); ctx.lineTo(L - m1 * y1 + e, y1); ctx.lineTo(m0 * y1 - e, y1); ctx.closePath();
    paint(along, ux, uy, L);
    ctx.restore();
    along += L;
  }
}

/* loops: el borde del suelo, con el dentro a su derecha. walls: tabiques
   sueltos, con sala a los dos lados. */
export function drawWalls(ctx, ppc, loops, walls, st, floorPath) {
  const w = st.wallWidth, wood = st.wallMat === "wood", rock = st.wallMat === "rock";
  /* Los tabiques se alargan media anchura para casar con el muro que tocan */
  const ext = walls.filter(l => l.length > 1).map(l => {
    const p = l.map(q => q.slice()), grow = (a, b) => { const L = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1; a[0] += (a[0] - b[0]) / L * w / 2; a[1] += (a[1] - b[1]) / L * w / 2; };
    if (Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]) > 0.05) { grow(p[0], p[1]); grow(p[p.length - 1], p[p.length - 2]); }
    return p;
  });
  if (rock) return rockWalls(ctx, ppc, loops, ext, w, floorPath);
  const faceMat = wood ? "wallwood" : "wallstone", capMat = wood ? "capwood" : "capstone";
  /* La cara: la fábrica del muro, vista muy de lado, más oscura hacia el
     suelo y según a dónde mire */
  const face = (line, closed) => strip(ctx, line, closed, w / 2 - 0.01, w / 2 + FACE, ppc, (along, ux, uy) => {
    ctx.fillStyle = matPattern(ctx, faceMat, 1, { x: -along, y: w / 2, sy: FACE * 3.4 }); ctx.fill();
    const lit = 0.5 - 0.5 * (-uy * -SUN[0] + ux * -SUN[1]);          // 0 de cara a la luz, 1 de espaldas
    const g = ctx.createLinearGradient(0, w / 2, 0, w / 2 + FACE);
    g.addColorStop(0, `rgba(0,0,0,${0.12 + 0.36 * lit})`); g.addColorStop(1, `rgba(0,0,0,${0.6 + 0.25 * lit})`);
    ctx.fillStyle = g; ctx.fill();
  });
  for (const l of loops) face(l, true);
  for (const l of ext) { face(l, false); face(l.slice().reverse(), false); }
  /* El lomo, con su canto en sombra y el filo que coge la luz */
  const cap = (line, closed) => {
    strip(ctx, line, closed, -w / 2 - 0.035, w / 2 + 0.035, ppc, () => { ctx.fillStyle = "rgba(8,7,6,.85)"; ctx.fill(); });
    strip(ctx, line, closed, -w / 2, w / 2, ppc, (along, ux, uy) => {
      ctx.fillStyle = matPattern(ctx, capMat, 1, { x: -along, y: -w / 2, sy: w }); ctx.fill();
      const s = (-uy * SUN[0] + ux * SUN[1]) * 0.3, g = ctx.createLinearGradient(0, -w / 2, 0, w / 2);
      g.addColorStop(0, s > 0 ? `rgba(255,250,235,${s})` : `rgba(0,0,0,${-s * 1.5})`); g.addColorStop(0.35, "rgba(0,0,0,0)"); g.addColorStop(0.65, "rgba(0,0,0,0)"); g.addColorStop(1, s > 0 ? `rgba(0,0,0,${s * 1.5})` : `rgba(255,250,235,${-s})`);
      ctx.fillStyle = g; ctx.fill();
    });
  };
  for (const l of loops) cap(l, true);
  for (const l of ext) cap(l, false);
}
/* Roca viva: una pared que baja en talud, sin sillares */
function rockWalls(ctx, ppc, loops, walls, w, floorPath) {
  const stroke = (style, width) => { ctx.strokeStyle = style; ctx.lineWidth = width * ppc; ctx.stroke(floorPath); };
  ctx.save();
  ctx.lineJoin = ctx.lineCap = "round";
  ctx.save(); ctx.clip(floorPath, "evenodd");
  stroke(matPattern(ctx, "wallrock", ppc * 0.7), 0.5);
  for (const [k, a] of [[0.62, 0.16], [0.5, 0.2], [0.36, 0.2], [0.2, 0.22]]) stroke(`rgba(0,0,0,${a})`, k);
  ctx.restore();
  stroke("rgba(6,5,4,.8)", w * 0.5);
  /* El filo de arriba, que coge un poco de luz */
  ctx.save(); ctx.translate(SUN[0] * ppc * 0.03, SUN[1] * ppc * 0.03); stroke("rgba(255,244,225,.13)", w * 0.28); ctx.restore();
  for (const l of walls) {
    ctx.beginPath(); l.forEach(([x, y], i) => (i ? ctx.lineTo(x * ppc, y * ppc) : ctx.moveTo(x * ppc, y * ppc)));
    for (const [s, k] of [["rgba(6,5,4,.85)", w + 0.1], [matPattern(ctx, "wallrock", ppc * 0.7), w]]) { ctx.strokeStyle = s; ctx.lineWidth = k * ppc; ctx.stroke(); }
  }
  ctx.restore();
}

/* ---------- Puertas ---------- */
export function realDoor(ctx, it, ppc, st) {
  const len = Math.hypot(it.x2 - it.x1, it.y2 - it.y1), w = Math.max(st.wallWidth, 0.14), wood = st.wallMat === "wood";
  ctx.save();
  ctx.translate((it.x1 + it.x2) / 2 * ppc, (it.y1 + it.y2) / 2 * ppc);
  ctx.rotate(Math.atan2(it.y2 - it.y1, it.x2 - it.x1));
  ctx.scale(ppc, ppc);
  const block = (x, y, bw, bh, mat, dark = 0, along = 0) => {
    ctx.fillStyle = "rgba(6,5,4,.85)"; ctx.fillRect(x - 0.018, y - 0.018, bw + 0.036, bh + 0.036);
    ctx.fillStyle = matPattern(ctx, mat, 1, { x: along, y, sy: mat.startsWith("cap") ? bh : 0 }); ctx.fillRect(x, y, bw, bh);
    if (dark) { ctx.fillStyle = `rgba(0,0,0,${dark})`; ctx.fillRect(x, y, bw, bh); }
    const e = 0.02;
    ctx.fillStyle = "rgba(255,248,230,.2)"; ctx.fillRect(x, y, bw, e); ctx.fillRect(x, y, e, bh);
    ctx.fillStyle = "rgba(0,0,0,.35)"; ctx.fillRect(x, y + bh - e, bw, e); ctx.fillRect(x + bw - e, y, e, bh);
  };
  const cap = wood ? "capwood" : "capstone", jamb = Math.min(0.13, len * 0.14), half = len / 2, out = w / 2 + FACE;
  /* El hueco: umbral de piedra o de tabla, en penumbra bajo el dintel */
  if (it.kind !== "secret" && it.kind !== "window") {
    ctx.fillStyle = matPattern(ctx, hasMat(st.floorMat) ? st.floorMat : wood ? "planks" : "flagstone", 1, { x: it.x1, y: it.y1 }); ctx.fillRect(-half, -out, len, out * 2);
    const g = ctx.createLinearGradient(0, -out, 0, out);
    g.addColorStop(0, "rgba(0,0,0,.25)"); g.addColorStop(0.5, "rgba(0,0,0,.62)"); g.addColorStop(1, "rgba(0,0,0,.25)");
    ctx.fillStyle = g; ctx.fillRect(-half, -out, len, out * 2);
    for (const s of [-1, 1]) block(s < 0 ? -half - 0.03 : half - jamb + 0.03, -w / 2 - 0.045, jamb, w + 0.09, cap, 0, s * 1.7);
  }
  const iron = (x, y, bw, bh) => { ctx.fillStyle = "#17171a"; ctx.fillRect(x, y, bw, bh); ctx.fillStyle = "rgba(255,255,255,.2)"; ctx.fillRect(x, y, bw, Math.min(0.012, bh / 3)); };
  /* Una hoja, desde su gozne en (0, 0) hacia la derecha */
  const leaf = L => {
    const t = Math.max(0.12, w * 0.6);
    ctx.fillStyle = "rgba(0,0,0,.4)"; ctx.fillRect(0.02, -t / 2 + 0.05, L, t);
    block(0, -t / 2, L, t, "capwood", 0.05, L * 3);
    for (const k of [0.16, 0.78]) iron(L * k, -t / 2 - 0.012, 0.055, t + 0.024);
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(L * 0.9, s * (t / 2 + 0.018), 0.026, 0, Math.PI * 2); ctx.fillStyle = "#b08a45"; ctx.fill(); }
  };
  const inner = len - jamb * 2 + 0.06;
  switch (it.kind) {
    case "door": ctx.translate(-inner / 2, 0); leaf(inner); break;
    case "double": for (const s of [1, -1]) { ctx.save(); ctx.scale(s, 1); ctx.translate(-inner / 2, 0); leaf(inner / 2 - 0.012); ctx.restore(); } break;
    case "open": ctx.translate(-inner / 2, -w * 0.2); ctx.rotate(-Math.PI / 2.25); leaf(inner); break;
    case "portcullis":
      iron(-inner / 2, -0.03, inner, 0.06);
      for (let i = 0, n = Math.max(4, Math.round(inner / 0.15)); i <= n; i++) { ctx.beginPath(); ctx.arc(-inner / 2 + i * inner / n, 0, 0.042, 0, Math.PI * 2); ctx.fillStyle = "#1d1d20"; ctx.fill(); ctx.beginPath(); ctx.arc(-inner / 2 + i * inner / n - 0.01, -0.012, 0.018, 0, Math.PI * 2); ctx.fillStyle = "rgba(255,255,255,.3)"; ctx.fill(); }
      break;
    case "secret":
      ctx.fillStyle = "rgba(255,236,190,.75)"; ctx.font = "bold 0.3px Georgia, serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("S", 0, 0.01);
      break;
    case "window": {
      block(-half, -w / 2 - 0.02, len, w + 0.04, cap, 0.2);
      const g = ctx.createLinearGradient(-half, -w / 2, half, w / 2);
      g.addColorStop(0, "#8fb4c4"); g.addColorStop(0.45, "#dcebee"); g.addColorStop(0.55, "#9dbfcc"); g.addColorStop(1, "#6f97a9");
      ctx.fillStyle = "#0c0b0a"; ctx.fillRect(-half + 0.08, -w * 0.24, len - 0.16, w * 0.48);
      ctx.fillStyle = g; ctx.fillRect(-half + 0.1, -w * 0.17, len - 0.2, w * 0.34);
      ctx.fillStyle = "#1b1511"; for (let i = 1, n = Math.max(2, Math.round(len * 4)); i < n; i++) ctx.fillRect(-half + 0.1 + i * (len - 0.2) / n - 0.012, -w * 0.2, 0.024, w * 0.4);
      break;
    }
  }
  ctx.restore();
}

/* ---------- Puentes y embarcaderos: tablas cruzadas, una a una ---------- */
export function plankWalk(ctx, line, width, ppc, seed) {
  const R = rng(seed), h = width / 2;
  const each = (gap, f) => {
    let next = gap / 2;
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], b = line[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (; next < L; next += gap) { ctx.save(); ctx.translate((a[0] + (b[0] - a[0]) * next / L) * ppc, (a[1] + (b[1] - a[1]) * next / L) * ppc); ctx.rotate(Math.atan2(b[1] - a[1], b[0] - a[0])); ctx.scale(ppc, ppc); f(); ctx.restore(); }
      next -= L;
    }
  };
  /* La sombra en el agua, las vigas de debajo y las tablas */
  ctx.save(); ctx.translate(SUN[0] * 0.16 * ppc, SUN[1] * 0.2 * ppc);
  each(0.22, () => { ctx.fillStyle = "rgba(0,0,0,.42)"; ctx.fillRect(-0.125, -h - 0.03, 0.25, width + 0.06); });
  ctx.restore();
  each(0.22, () => { ctx.fillStyle = "#120d08"; ctx.fillRect(-0.12, -h + 0.05, 0.24, width - 0.1); });
  each(0.22, () => {
    const over = R() * 0.07, off = (R() - 0.5) * 0.07, tone = R() * 0.3, skew = (R() - 0.5) * 0.045;
    ctx.rotate(Math.PI / 2 + skew);
    const x = -h - over + off, L = width + over * 2;
    ctx.fillStyle = matPattern(ctx, "capwood", 1, { x: R() * 8, y: -0.1, sy: 0.2 }); ctx.fillRect(x, -0.1, L, 0.2);
    ctx.fillStyle = `rgba(0,0,0,${tone})`; ctx.fillRect(x, -0.1, L, 0.2);
    ctx.fillStyle = "rgba(255,245,220,.16)"; ctx.fillRect(x, -0.1, L, 0.018); ctx.fillStyle = "rgba(0,0,0,.4)"; ctx.fillRect(x, 0.08, L, 0.02);
    ctx.fillStyle = "#1a1612"; for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(s * (h - 0.09), 0, 0.016, 0, Math.PI * 2); ctx.fill(); }
  });
  /* Postes a los lados */
  each(1.1, () => { for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(0.04, s * (h + 0.02) + 0.05, 0.1, 0, Math.PI * 2); ctx.fillStyle = "rgba(0,0,0,.45)"; ctx.fill(); ctx.beginPath(); ctx.arc(0, s * (h + 0.02), 0.085, 0, Math.PI * 2); ctx.fillStyle = "#2b2017"; ctx.fill(); ctx.beginPath(); ctx.arc(-0.008, s * (h + 0.02) - 0.008, 0.062, 0, Math.PI * 2); ctx.fillStyle = matPattern(ctx, "capwood", 0.5); ctx.fill(); } });
}

/* ---------- Luz ----------
   Aclara lo que hay debajo (no lo tapa con un velo) y se para en los muros. */
export function realLight(ctx, design, it, ppc, power) {
  const x = it.x * ppc, y = it.y * ppc, r = it.radius * ppc, c = hex(it.color);
  ctx.save();
  const poly = lightPoly(design, it.x, it.y, it.radius);
  if (poly) { ctx.beginPath(); poly.forEach(([a, b], i) => (i ? ctx.lineTo(a * ppc, b * ppc) : ctx.moveTo(a * ppc, b * ppc))); ctx.clip(); }
  ctx.globalCompositeOperation = "color-dodge";
  const g = ctx.createRadialGradient(x, y, 0, x, y, r), at = k => `rgb(${c.map(v => Math.round(v * k * power)).join(",")})`;
  g.addColorStop(0, at(0.62)); g.addColorStop(0.3, at(0.42)); g.addColorStop(0.65, at(0.15)); g.addColorStop(1, "rgb(0,0,0)");
  ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
  ctx.restore();
}
export const wallLines = items => items.filter(it => it.type === "wall" && it.kind !== "window" && it.points.length > 1).map(it => (it.smooth ? smoothPath(it.points, false, 6) : it.points));
