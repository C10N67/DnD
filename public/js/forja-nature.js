/* La forja de mapas: árboles, arbustos y rocas vistos desde arriba.

   No son dibujos: cada uno se calcula píxel a píxel como un relieve (la
   copa hecha de racimos de hojas, la roca con sus bultos y grietas), se
   ilumina con el sol desde arriba a la izquierda, se oscurece en los huecos
   y se le pone la sombra que proyecta en el suelo. Se hacen unas pocas
   variantes de cada uno y se guardan. */

import { rng, noise2 } from "./forja-core.js";

const SUN = (() => { const v = [-0.55, -0.6, 0.58], l = Math.hypot(...v); return v.map(x => x / l); })();
const cache = new Map();
const hexRGB = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = v => Math.max(0, Math.min(1, v));

function fbm(x, y, seed, oct = 4) {
  let v = 0, a = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { v += a * noise2(x * f, y * f, seed + i * 17); f *= 2.03; a *= 0.5; }
  return v;          // -1..1 aprox.
}

/* El relieve y el color de un objeto, en un lienzo de S×S */
function sprite(kind, seed, color, S) {
  const R = rng(seed * 7919 + kind.length);
  const H = new Float32Array(S * S), A = new Float32Array(S * S);
  const base = hexRGB(color);
  /* Racimos: puntos al azar dentro de la copa */
  const clumps = [];
  const nC = kind === "bush" ? 9 : kind === "rock" ? 5 : 22;
  for (let i = 0; i < nC; i++) {
    const a = R() * Math.PI * 2, d = Math.sqrt(R()) * (kind === "rock" ? 0.35 : 0.62);
    clumps.push([Math.cos(a) * d, Math.sin(a) * d, (kind === "bush" ? 0.28 : kind === "rock" ? 0.5 : 0.24) * (0.7 + R() * 0.6)]);
  }
  const lobes = 5 + Math.floor(R() * 4), ph = R() * 6;
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const x = (i + 0.5) / S * 2 - 1, y = (j + 0.5) / S * 2 - 1, r = Math.hypot(x, y), th = Math.atan2(y, x);
    let edge;
    if (kind === "rock") edge = 0.78 + 0.12 * Math.sin(th * 3 + ph) + 0.08 * fbm(Math.cos(th) * 2, Math.sin(th) * 2, seed);
    else edge = 0.8 + 0.08 * Math.sin(th * lobes + ph) + 0.1 * fbm(Math.cos(th) * 3, Math.sin(th) * 3, seed);
    /* Borde de hojas: deshilachado */
    const leafy = kind === "rock" ? 0 : 0.07 * noise2(x * 22, y * 22, seed + 5);
    const inside = edge + leafy - r;
    const a = clamp01(inside * S * 0.35);
    A[j * S + i] = a;
    if (a <= 0) continue;
    const dome = Math.sqrt(Math.max(0, 1 - (r / edge) ** 2));
    let h = dome * 0.55;
    if (kind === "rock") {
      h = dome * 0.75 + fbm(x * 3, y * 3, seed + 9) * 0.12 + Math.abs(noise2(x * 9, y * 9, seed + 2)) * -0.05;
    } else {
      /* Racimos de hojas: el más alto manda */
      let best = 0;
      for (const [cx, cy, cr] of clumps) { const d = Math.hypot(x - cx, y - cy) / cr; if (d < 1) best = Math.max(best, Math.sqrt(1 - d * d) * cr * 1.6); }
      h += best * 0.55 + noise2(x * 30, y * 30, seed + 3) * 0.05 + noise2(x * 60, y * 60, seed + 4) * 0.03;
    }
    H[j * S + i] = h;
  }
  const c = document.createElement("canvas");
  c.width = S; c.height = S;
  const x2 = c.getContext("2d"), img = x2.createImageData(S, S), d = img.data;
  const at = (i, j) => H[Math.max(0, Math.min(S - 1, j)) * S + Math.max(0, Math.min(S - 1, i))];
  const k = S / 6;
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const a = A[j * S + i];
    if (a <= 0) continue;
    const nx = (at(i - 1, j) - at(i + 1, j)) * k, ny = (at(i, j - 1) - at(i, j + 1)) * k, L = Math.hypot(nx, ny, 1);
    const lit = clamp01((nx * SUN[0] + ny * SUN[1] + SUN[2]) / L);
    const h = H[j * S + i];
    /* Oclusión: lo bajo y lo de los bordes, más oscuro */
    const ao = clamp01(0.45 + h * 1.1);
    const x = (i + 0.5) / S * 2 - 1, y = (j + 0.5) / S * 2 - 1;
    let col;
    if (kind === "rock") {
      const v = 0.85 + 0.25 * fbm(x * 6, y * 6, seed + 1), crack = Math.abs(noise2(x * 7, y * 7, seed + 8)) < 0.04 ? 0.55 : 1;
      const sh = (0.3 + 0.85 * lit) * ao * v * crack;
      col = base.map(cc => cc * sh);
    } else {
      /* Hojas: tono que cambia por racimo y por hoja, más claras al sol */
      const leaf = noise2(x * 26, y * 26, seed + 6) * 0.5 + 0.5, hue = fbm(x * 2.5, y * 2.5, seed + 7) * 0.5 + 0.5;
      const sh = (0.22 + 0.95 * lit) * ao;
      const dark = [base[0] * 0.45, base[1] * 0.55, base[2] * 0.4], light = [lerp(base[0], 230, 0.25), lerp(base[1], 240, 0.3), lerp(base[2], 120, 0.15)];
      const tone = clamp01(sh * 0.85 + leaf * 0.25 - 0.08 + (hue - 0.5) * 0.25);
      col = [lerp(dark[0], light[0], tone), lerp(dark[1], light[1], tone), lerp(dark[2], light[2], tone)];
      /* Algún hueco por donde se ve la sombra de dentro */
      if (leaf < 0.12 && h < 0.5) col = col.map(cc => cc * 0.55);
    }
    const o = (j * S + i) * 4;
    d[o] = col[0]; d[o + 1] = col[1]; d[o + 2] = col[2]; d[o + 3] = a * 255;
  }
  x2.putImageData(img, 0, 0);
  /* La sombra: la silueta, negra y difusa */
  const sh = document.createElement("canvas");
  sh.width = S; sh.height = S;
  const sx = sh.getContext("2d"), si = sx.createImageData(S, S);
  const soft = blurAlpha(A, S, Math.max(2, Math.round(S * 0.035)));
  for (let q = 0; q < S * S; q++) si.data[q * 4 + 3] = soft[q] * (kind === "rock" ? 150 : 135);
  sx.putImageData(si, 0, 0);
  return { img: c, shadow: sh };
}
function blurAlpha(A, S, r) {
  let a = Float32Array.from(A), b = new Float32Array(S * S);
  for (let pass = 0; pass < 2; pass++) {
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { let s = 0, n = 0; for (let k = -r; k <= r; k++) { const ii = i + k; if (ii >= 0 && ii < S) { s += a[j * S + ii]; n++; } } b[j * S + i] = s / n; }
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { let s = 0, n = 0; for (let k = -r; k <= r; k++) { const jj = j + k; if (jj >= 0 && jj < S) { s += b[jj * S + i]; n++; } } a[j * S + i] = s / n; }
  }
  return a;
}

export const NATURE = { tree: "#4f7a3a", bush: "#5f8a45", rock: "#8a847a" };

/* Dibuja el objeto en la casilla de -0.5 a 0.5 (ya escalada). Cuatro
   variantes por tipo y color, elegidas por la semilla del objeto. */
export function drawNature(ctx, kind, color, seed, ppcScale) {
  if (typeof document === "undefined") return false;
  const S = ppcScale > 120 ? 256 : ppcScale > 50 ? 160 : 96;
  const variant = seed % 4;
  const key = [kind, color, variant, S].join("|");
  let sp = cache.get(key);
  if (!sp) {
    sp = sprite(kind, variant + 1, color || NATURE[kind], S);
    cache.set(key, sp);
    if (cache.size > 60) cache.delete(cache.keys().next().value);
  }
  const big = kind === "tree" ? 1.08 : 1;
  ctx.save();
  /* La sombra cae hacia abajo a la derecha, lejos del sol */
  ctx.drawImage(sp.shadow, -0.5 * big + 0.1, -0.5 * big + 0.13, big, big);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
  ctx.drawImage(sp.img, -0.5 * big, -0.5 * big, big, big);
  ctx.restore();
  return true;
}
