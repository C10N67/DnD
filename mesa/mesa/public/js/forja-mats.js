/* La forja de mapas: los materiales.

   Cada material es una foto de verdad (public/tex/, texturas CC0 de Poly
   Haven) que empalma por los cuatro lados. Para que no se note que se
   repite, encima va otra copia girada y movida que solo asoma a manchas, y
   una variación de tono a gran escala (como la luz y la humedad reales de un
   suelo). Mientras las fotos cargan, o si no cargan, se usa el dibujo hecho
   a mano de siempre: tablones con sus vetas, losas con su mortero... */

import { rng } from "./forja-core.js";

/* Colores de base de cada material y cuántas casillas mide su azulejo */
const BASE = {
  planks: ["#a77b4c", 4], deck: ["#9c8466", 4], flagstone: ["#77736b", 4], tiles: ["#bdb6a8", 2], cobble: ["#7d776d", 2],
  carpet: ["#7a2b2b", 2], cave: ["#7d6a52", 4], dirt: ["#8b6b45", 4], grass: ["#5f8a3c", 4], forest: ["#465f2c", 4],
  sand: ["#d9c38f", 4], rock: ["#5f5a54", 4], snow: ["#eef3f7", 4], mud: ["#5e4a33", 4],
  ash: ["#3a3532", 4], basalt: ["#2c2a29", 4], lava: ["#2a1712", 4]
};

const cache = new Map();
const shade = (hex, k, a = 1) => {
  const n = parseInt(hex.slice(1), 16);
  const f = v => Math.max(0, Math.min(255, Math.round(k >= 0 ? v + (255 - v) * k : v * (1 + k))));
  return `rgba(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)},${a})`;
};

/* Pintar algo cerca del borde también al otro lado, para que el azulejo empalme */
function wrap(S, x, y, r, f) {
  for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
    if (x + ox + r < 0 || x + ox - r > S || y + oy + r < 0 || y + oy - r > S) continue;
    f(x + ox, y + oy);
  }
}

/* Manchas suaves claras y oscuras: lo que quita el aspecto de color plano */
function mottle(x, S, R, base, n, size, amount) {
  for (let i = 0; i < n; i++) {
    const px = R() * S, py = R() * S, r = size * (0.5 + R());
    const light = R() < 0.5, a = amount * (0.4 + R() * 0.6);
    wrap(S, px, py, r, (cx, cy) => {
      const g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
      g.addColorStop(0, light ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`); g.addColorStop(1, "rgba(0,0,0,0)");
      x.fillStyle = g; x.fillRect(cx - r, cy - r, r * 2, r * 2);
    });
  }
}
function speckle(x, S, R, n, size, dark = 0.18, light = 0.12) {
  for (let i = 0; i < n; i++) {
    x.fillStyle = R() < 0.55 ? `rgba(0,0,0,${dark * R()})` : `rgba(255,255,255,${light * R()})`;
    const r = size * (0.4 + R());
    x.fillRect(R() * S, R() * S, r, r);
  }
}
function cracks(x, S, R, c, n, len, w) {
  x.strokeStyle = c; x.lineCap = "round";
  for (let i = 0; i < n; i++) {
    let px = R() * S, py = R() * S, a = R() * Math.PI * 2;
    x.lineWidth = w * (0.5 + R());
    x.beginPath(); x.moveTo(px, py);
    for (let k = 0; k < 5; k++) { a += (R() - 0.5) * 1.4; px += Math.cos(a) * len / 5; py += Math.sin(a) * len / 5; x.lineTo(px, py); }
    x.stroke();
  }
}
function pebbles(x, S, R, n, size, base) {
  for (let i = 0; i < n; i++) {
    const px = R() * S, py = R() * S, r = size * (0.5 + R()), k = (R() - 0.5) * 0.5;
    wrap(S, px, py, r, (cx, cy) => {
      x.fillStyle = shade(base, k); x.beginPath(); x.ellipse(cx, cy, r, r * (0.6 + R() * 0.3), R() * 3, 0, Math.PI * 2); x.fill();
      x.strokeStyle = "rgba(0,0,0,.35)"; x.lineWidth = Math.max(0.6, r * 0.18); x.stroke();
    });
  }
}

/* Filas de tablas: cada tabla con su tono, sus juntas y su veta */
function boards(x, S, R, ppc, base, h, nails) {
  for (let y = 0; y < S; y += h) {
    let px = -R() * ppc * 1.5;
    while (px < S) {
      const len = ppc * (1 + R() * 1.8), k = (R() - 0.5) * 0.22;
      const x0 = Math.max(0, px), x1 = Math.min(S, px + len);
      x.fillStyle = shade(base, k); x.fillRect(x0, y, x1 - x0, h);
      /* Veta */
      x.strokeStyle = shade(base, k - 0.18, 0.55); x.lineWidth = Math.max(0.5, ppc * 0.008);
      for (let v = 0; v < 3; v++) {
        const vy = y + h * (0.2 + R() * 0.6);
        x.beginPath(); x.moveTo(x0, vy);
        for (let gx = x0; gx < x1; gx += ppc * 0.25) x.lineTo(gx, vy + (R() - 0.5) * h * 0.12);
        x.stroke();
      }
      if (R() < 0.3) { x.fillStyle = shade(base, k - 0.3, 0.6); x.beginPath(); x.ellipse(x0 + (x1 - x0) * R(), y + h / 2, h * 0.16, h * 0.1, 0, 0, Math.PI * 2); x.fill(); }
      /* Junta */
      if (px + len < S) { x.fillStyle = "rgba(20,12,6,.55)"; x.fillRect(px + len - ppc * 0.012, y, ppc * 0.024, h); }
      if (nails) { x.fillStyle = "rgba(20,14,8,.6)"; for (const nx of [x0 + ppc * 0.06, x1 - ppc * 0.06]) if (nx > x0 && nx < x1) { x.fillRect(nx, y + h * 0.22, ppc * 0.025, ppc * 0.025); x.fillRect(nx, y + h * 0.7, ppc * 0.025, ppc * 0.025); } }
      px += len;
    }
    x.fillStyle = "rgba(20,12,6,.6)"; x.fillRect(0, y, S, Math.max(1, ppc * 0.018));
  }
}

/* Piedra en hileras (sillería): losas de largo distinto con mortero */
function ashlar(x, S, R, ppc, base, h) {
  x.fillStyle = "#2c2a27"; x.fillRect(0, 0, S, S);
  const gap = Math.max(1, ppc * 0.035);
  for (let y = 0; y < S; y += h) {
    let px = -R() * ppc * 0.8;
    while (px < S) {
      const len = ppc * (0.5 + R() * 0.75), k = (R() - 0.5) * 0.25;
      const draw = (ox) => {
        const x0 = px + ox + gap / 2, w = len - gap;
        x.fillStyle = shade(base, k); x.fillRect(x0, y + gap / 2, w, h - gap);
        x.fillStyle = "rgba(255,255,255,.08)"; x.fillRect(x0, y + gap / 2, w, Math.max(1, h * 0.1));
        x.fillStyle = "rgba(0,0,0,.12)"; x.fillRect(x0, y + h - gap / 2 - Math.max(1, h * 0.1), w, Math.max(1, h * 0.1));
      };
      draw(0);
      if (px + len > S) draw(-S);
      if (px < 0) draw(S);
      px += len;
    }
  }
}

function paint(mat, ppc) {
  const [base, cells] = BASE[mat];
  const S = Math.max(16, Math.round(cells * ppc));
  const c = document.createElement("canvas");
  c.width = S; c.height = S;
  const x = c.getContext("2d");
  const R = rng(mat.length * 977 + 13);
  x.fillStyle = base; x.fillRect(0, 0, S, S);
  const unit = S / cells;            // una casilla, en píxeles
  switch (mat) {
    case "planks": boards(x, S, R, unit, base, unit / 4, false); break;
    case "deck": boards(x, S, R, unit, base, unit / 3, true); mottle(x, S, R, base, 10, unit, 0.06); break;
    case "flagstone": ashlar(x, S, R, unit, base, unit / 2); speckle(x, S, R, S * S / (unit * unit) * 60, unit * 0.02); cracks(x, S, R, "rgba(0,0,0,.25)", 6, unit * 0.5, unit * 0.012); break;
    case "tiles": {
      const t = unit / 2;
      for (let j = 0; j < S / t; j++) for (let i = 0; i < S / t; i++) {
        x.fillStyle = shade(base, ((i + j) % 2 ? -0.16 : 0.04) + (R() - 0.5) * 0.06); x.fillRect(i * t, j * t, t, t);
      }
      x.strokeStyle = "rgba(255,255,255,.12)"; x.lineWidth = Math.max(0.5, unit * 0.01);
      cracks(x, S, R, "rgba(255,255,255,.14)", 8, unit * 0.6, unit * 0.008);
      x.strokeStyle = "rgba(0,0,0,.35)"; x.lineWidth = Math.max(1, unit * 0.02);
      x.beginPath(); for (let k = 0; k <= S / t; k++) { x.moveTo(k * t, 0); x.lineTo(k * t, S); x.moveTo(0, k * t); x.lineTo(S, k * t); } x.stroke();
      break;
    }
    case "cobble": {
      x.fillStyle = "#3b3833"; x.fillRect(0, 0, S, S);
      const st = unit / 4;
      for (let j = 0; j < S / st; j++) for (let i = 0; i < S / st; i++) {
        const cx = (i + 0.5 + (R() - 0.5) * 0.3) * st, cy = (j + 0.5 + (R() - 0.5) * 0.3) * st, r = st * (0.42 + R() * 0.08);
        const k = (R() - 0.5) * 0.3;
        wrap(S, cx, cy, r, (px, py) => {
          x.fillStyle = shade(base, k); x.beginPath(); x.ellipse(px, py, r, r * (0.8 + R() * 0.2), R() * 3, 0, Math.PI * 2); x.fill();
          x.fillStyle = "rgba(255,255,255,.1)"; x.beginPath(); x.ellipse(px - r * 0.2, py - r * 0.25, r * 0.5, r * 0.3, 0, 0, Math.PI * 2); x.fill();
        });
      }
      break;
    }
    case "carpet": {
      x.fillStyle = shade(base, 0); x.fillRect(0, 0, S, S);
      x.strokeStyle = "rgba(224,189,118,.45)"; x.lineWidth = Math.max(1, unit * 0.03);
      for (let k = 0; k < S; k += unit / 2) { x.beginPath(); x.moveTo(k, 0); x.lineTo(k + unit / 2, unit / 2); x.lineTo(k, unit); x.lineTo(k + unit / 2, unit * 1.5); x.lineTo(k, unit * 2); x.stroke(); }
      speckle(x, S, R, S * S / (unit * unit) * 120, unit * 0.015, 0.12, 0.06);
      break;
    }
    case "cave": mottle(x, S, R, base, 26, unit * 0.9, 0.12); pebbles(x, S, R, 22, unit * 0.06, "#8a7a62"); cracks(x, S, R, "rgba(30,20,10,.35)", 10, unit * 0.8, unit * 0.015); speckle(x, S, R, S * S / (unit * unit) * 50, unit * 0.025); break;
    case "dirt": mottle(x, S, R, base, 30, unit * 0.8, 0.12); pebbles(x, S, R, 26, unit * 0.045, "#9a8a70"); speckle(x, S, R, S * S / (unit * unit) * 70, unit * 0.02); break;
    case "grass": case "forest": {
      mottle(x, S, R, base, 34, unit * 0.9, 0.12);
      const n = S * S / (unit * unit) * (mat === "grass" ? 90 : 60);
      x.lineCap = "round"; x.lineWidth = Math.max(0.8, unit * 0.012);
      for (let i = 0; i < n; i++) {
        const px = R() * S, py = R() * S, len = unit * (0.05 + R() * 0.07), a = -Math.PI / 2 + (R() - 0.5) * 0.9;
        x.strokeStyle = shade(base, (R() - 0.45) * 0.5, 0.8);
        x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * len, py + Math.sin(a) * len); x.stroke();
      }
      if (mat === "grass") for (let i = 0; i < 14; i++) { x.fillStyle = ["#f2e27a", "#ffffff", "#d98ad0"][i % 3]; x.beginPath(); x.arc(R() * S, R() * S, unit * 0.025, 0, Math.PI * 2); x.fill(); }
      else { pebbles(x, S, R, 30, unit * 0.04, "#6b4f2c"); for (let i = 0; i < 40; i++) { x.fillStyle = shade("#7a5a2a", (R() - 0.5) * 0.4, 0.7); x.beginPath(); x.ellipse(R() * S, R() * S, unit * 0.05, unit * 0.025, R() * 3, 0, Math.PI * 2); x.fill(); } }
      break;
    }
    case "sand": {
      mottle(x, S, R, base, 26, unit, 0.08);
      x.strokeStyle = "rgba(140,110,60,.22)"; x.lineWidth = Math.max(0.8, unit * 0.015);
      for (let i = 0; i < 18; i++) {
        const py = R() * S, amp = unit * 0.06, ph = R() * 6;
        x.beginPath();
        for (let px = 0; px <= S; px += unit * 0.1) x.lineTo(px, py + Math.sin(px / S * Math.PI * 4 + ph) * amp);
        x.stroke();
      }
      speckle(x, S, R, S * S / (unit * unit) * 120, unit * 0.015, 0.15, 0.2);
      break;
    }
    case "rock": mottle(x, S, R, base, 30, unit * 1.1, 0.14); cracks(x, S, R, "rgba(0,0,0,.35)", 16, unit * 1.2, unit * 0.02); speckle(x, S, R, S * S / (unit * unit) * 40, unit * 0.03); break;
    case "snow": mottle(x, S, R, base, 24, unit * 1.1, 0.06); for (let i = 0; i < 14; i++) { x.fillStyle = "rgba(150,180,210,.12)"; x.beginPath(); x.ellipse(R() * S, R() * S, unit * 0.5, unit * 0.18, R() * 3, 0, Math.PI * 2); x.fill(); } speckle(x, S, R, S * S / (unit * unit) * 40, unit * 0.02, 0.05, 0.3); break;
    case "ash": mottle(x, S, R, base, 30, unit, 0.12); speckle(x, S, R, S * S / (unit * unit) * 90, unit * 0.02, 0.3, 0.1); cracks(x, S, R, "rgba(0,0,0,.4)", 10, unit, unit * 0.015); break;
    case "basalt": mottle(x, S, R, base, 30, unit * 1.2, 0.12); cracks(x, S, R, "rgba(0,0,0,.5)", 18, unit * 1.2, unit * 0.025); speckle(x, S, R, S * S / (unit * unit) * 40, unit * 0.03); break;
    case "lava": {
      /* Costra negra, rota en placas, con la lava al rojo asomando entre ellas */
      x.fillStyle = "#1c120f"; x.fillRect(0, 0, S, S);
      mottle(x, S, R, "#1c120f", 26, unit, 0.12);
      x.save();
      x.shadowColor = "rgba(255,110,20,.9)"; x.shadowBlur = unit * 0.12;
      for (const [col, w] of [["#b8320a", 0.05], ["#ff8a1e", 0.022]]) {
        x.strokeStyle = col; x.lineCap = "round"; x.lineJoin = "round";
        const Rc = rng(77);
        for (let i = 0; i < 34; i++) {
          let px = Rc() * S, py = Rc() * S, a = Rc() * Math.PI * 2;
          x.lineWidth = unit * w * (0.6 + Rc());
          x.beginPath(); x.moveTo(px, py);
          for (let k = 0; k < 6; k++) { a += (Rc() - 0.5) * 1.6; px += Math.cos(a) * unit * 0.22; py += Math.sin(a) * unit * 0.22; x.lineTo(px, py); }
          x.stroke();
        }
      }
      x.restore();
      speckle(x, S, R, S * S / (unit * unit) * 40, unit * 0.02, 0.3, 0.05);
      break;
    }
    case "mud": mottle(x, S, R, base, 34, unit * 1.1, 0.1); for (let i = 0; i < 8; i++) { const px = R() * S, py = R() * S, r = unit * (0.2 + R() * 0.35); wrap(S, px, py, r, (cx, cy) => { const g = x.createRadialGradient(cx, cy, 0, cx, cy, r); g.addColorStop(0, "rgba(30,26,14,.28)"); g.addColorStop(0.8, "rgba(30,26,14,.18)"); g.addColorStop(1, "rgba(30,26,14,0)"); x.fillStyle = g; x.beginPath(); x.ellipse(cx, cy, r, r * 0.65, 0, 0, Math.PI * 2); x.fill(); }); } speckle(x, S, R, S * S / (unit * unit) * 50, unit * 0.02, 0.15, 0.06); break;
  }
  return c;
}

/* ---------- Las fotos ---------- */
/* Casillas que mide cada foto (su tamaño real, un poco agrandado), y si se
   puede girar sin que se note (la hierba sí; los tablones no) */
export const PHOTO = {
  planks: [1.6, false], deck: [1.8, false], flagstone: [1.7, true], tiles: [1.7, false], cobble: [1.5, false], cave: [1.6, true],
  dirt: [1.5, true], grass: [2, true], forest: [2, true], sand: [1.7, true], rock: [2.2, true], snow: [2.2, true], mud: [2.2, true],
  ash: [1.3, true], basalt: [2.4, true], wallstone: [1.6, false]
};
const photos = new Map();
let loading = null;
/* Carga todas las fotos una vez; se resuelve cuando estén (o fallen) */
export function loadMats() {
  if (loading) return loading;
  if (typeof Image === "undefined") return (loading = Promise.resolve());
  loading = Promise.all(Object.keys(PHOTO).map(k => new Promise(res => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => { photos.set(k, img); res(); };
    img.onerror = () => res();
    img.src = new URL(`../tex/${k}.webp`, import.meta.url).href;
  }))).then(() => { cache.clear(); big.clear(); });
  return loading;
}
export const photosReady = () => photos.size > 0;
export const photoOf = k => photos.get(k) || null;

function photoPattern(ctx, mat, ppc, { rot = 0, dx = 0, dy = 0, cells } = {}) {
  const img = photos.get(mat);
  if (!img) return null;
  const pat = ctx.createPattern(img, "repeat");
  const k = (cells || PHOTO[mat][0]) * ppc / img.width;
  if (pat.setTransform && typeof DOMMatrix !== "undefined") pat.setTransform(new DOMMatrix().translate(dx, dy).rotate(rot).scale(k));
  return pat;
}

/* Ruido suave a poca resolución, que al estirarse da manchas grandes */
function blotches(w, h, seed, contrast = 1) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const x = c.getContext("2d"), img = x.createImageData(w, h), R = rng(seed);
  for (let i = 0; i < w * h; i++) { const v = 128 + (R() - 0.5) * 255 * contrast; img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255; }
  x.putImageData(img, 0, 0);
  return c;
}
function alphaBlotches(w, h, seed) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const x = c.getContext("2d"), img = x.createImageData(w, h), R = rng(seed);
  for (let i = 0; i < w * h; i++) { img.data[i * 4 + 3] = Math.max(0, Math.min(255, (R() - 0.35) * 2.2 * 255)); }
  x.putImageData(img, 0, 0);
  return c;
}

/* Un lienzo del tamaño del plano, cubierto del material sin que se note la
   repetición. Se guarda (pocos, que pesan). */
const big = new Map();
function covered(mat, ppc, W, H, seed) {
  const key = [mat, ppc, W, H, seed].join("|");
  if (big.has(key)) return big.get(key);
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const x = c.getContext("2d");
  const [cells, iso] = PHOTO[mat];
  x.fillStyle = photoPattern(x, mat, ppc); x.fillRect(0, 0, W, H);
  /* Otra copia, girada y movida, que asoma a manchas */
  const l = document.createElement("canvas");
  l.width = W; l.height = H;
  const y = l.getContext("2d");
  y.fillStyle = photoPattern(y, mat, ppc, iso ? { rot: 90, dx: cells * ppc * 0.37, dy: cells * ppc * 0.61 } : { dx: Math.round(cells * 0.5) * ppc * 0, dy: cells * ppc * 0.5 });
  y.fillRect(0, 0, W, H);
  y.globalCompositeOperation = "destination-in";
  y.imageSmoothingEnabled = true; y.imageSmoothingQuality = "high";
  y.drawImage(alphaBlotches(Math.ceil(W / ppc / 2.2) + 2, Math.ceil(H / ppc / 2.2) + 2, seed + 3), 0, 0, W, H);
  x.globalAlpha = iso ? 1 : 0.5;
  x.drawImage(l, 0, 0);
  /* Tono: más claro y más oscuro a manchas grandes */
  x.globalAlpha = 0.32; x.globalCompositeOperation = "soft-light";
  x.imageSmoothingEnabled = true; x.imageSmoothingQuality = "high";
  x.drawImage(blotches(Math.ceil(W / ppc / 4) + 2, Math.ceil(H / ppc / 4) + 2, seed + 7, 0.8), 0, 0, W, H);
  x.globalAlpha = 0.18;
  x.drawImage(blotches(Math.ceil(W / ppc) + 2, Math.ceil(H / ppc) + 2, seed + 11, 0.6), 0, 0, W, H);
  if (big.size > 4) big.delete(big.keys().next().value);
  big.set(key, c);
  return c;
}

/* El relleno de un material: la foto sin repetición si hay, si no, el dibujo.
   W y H: el tamaño del plano en píxeles (para la versión sin repetición). */
export function matPattern(ctx, mat, ppc, W = 0, H = 0, seed = 1) {
  if (PHOTO[mat] && photos.has(mat)) {
    if (W && H && W * H <= 4e6) return ctx.createPattern(covered(mat, Math.round(ppc * 100) / 100, W, H, seed), "no-repeat");
    return photoPattern(ctx, mat, ppc);
  }
  if (!BASE[mat]) return null;
  const q = Math.max(8, Math.round(ppc));
  const key = mat + "|" + q;
  let c = cache.get(key);
  if (!c) {
    c = paint(mat, q);
    cache.set(key, c);
    if (cache.size > 24) cache.delete(cache.keys().next().value);
  }
  return ctx.createPattern(c, "repeat");
}
/* La foto de un material para rellenar un objeto (la madera de una mesa, la
   piedra de una columna), en las unidades del objeto: una casilla = 1 */
export function propPattern(ctx, mat, cells = 0.9) {
  const img = photos.get(mat);
  if (!img) return null;
  const pat = ctx.createPattern(img, "repeat");
  if (pat.setTransform && typeof DOMMatrix !== "undefined") pat.setTransform(new DOMMatrix().scale(cells / img.width));
  return pat;
}
export const hasMat = mat => !!BASE[mat] || !!PHOTO[mat];
export const matColor = mat => (BASE[mat] ? BASE[mat][0] : "");
