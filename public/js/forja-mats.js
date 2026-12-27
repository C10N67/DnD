/* La forja de mapas: los materiales.

   Cada material es un azulejo horneado (tools/forja/texturas.py) a partir de
   fotos CC0 de Poly Haven: losas talladas una a una, tablas barajadas, roca y
   tierra cosidas sin costuras, con el relieve y la suciedad de las juntas ya
   dentro. Empalman por los cuatro lados y miden de 2 a 8 casillas. Encima va
   otra copia movida que asoma a manchas y una variación de tono a gran
   escala: lo que hace que un suelo grande no parezca papel pintado.

   Solo se cargan los que el plano usa. Mientras llegan, o si no llegan, se
   pinta su color liso. */

import { rng } from "./forja-core.js";

/* Color liso, casillas que mide el azulejo, y si admite la copia movida
   (lo que tiene hileras o losas a escuadra, no) */
const MATS = {
  planks: ["#5c4a38", 8], deck: ["#5a5246", 8], flagstone: ["#5a5a58", 8], tiles: ["#807b72", 8], cobble: ["#625d54", 3.4],
  carpet: ["#5e1214", 2], cave: ["#575653", 8, true], dirt: ["#645644", 8, true], grass: ["#4c5a2c", 4, true], forest: ["#444a28", 8, true],
  sand: ["#a5917a", 8, true], rock: ["#484642", 8, true], snow: ["#d0d2d6", 8, true], mud: ["#403a2c", 8, true],
  ash: ["#3c3836", 8, true], basalt: ["#31302f", 8, true], lava: ["#7a2408", 6],
  wallstone: ["#5c5b58", 5.33], wallwood: ["#4c4030", 5.33], wallrock: ["#545049", 5.33, true], capstone: ["#767470", 8], capwood: ["#5c4c38", 8],
  oleaje: ["#808000", 6]          // no es un color: R y G, la pendiente de las olas; B, la espuma
};
/* Los que se eligen para un suelo, un terreno o un camino; el resto son piezas
   de los muros y del agua */
const PIECES = new Set(["wallstone", "wallwood", "wallrock", "capstone", "capwood", "oleaje"]);
export const hasMat = mat => !!MATS[mat] && !PIECES.has(mat);
export const photoOf = mat => photos.get(mat) || null;
export const matColor = mat => (MATS[mat] ? MATS[mat][0] : "#5a5a58");

const photos = new Map(), pending = new Map();
/* Carga los materiales que falten; se resuelve con true si llegó alguno nuevo */
export function loadMats(names) {
  if (typeof Image === "undefined") return Promise.resolve(false);
  const want = [...new Set(names)].filter(k => MATS[k] && !photos.has(k));
  return Promise.all(want.map(k => {
    if (!pending.has(k)) pending.set(k, new Promise(res => {
      const img = new Image();
      img.decoding = "async";
      img.onload = () => { photos.set(k, img); res(true); };
      /* Un fallo de red no es para siempre: a la próxima se vuelve a pedir */
      img.onerror = () => { pending.delete(k); res(false); };
      img.src = new URL(`../tex/${k}.webp`, import.meta.url).href;
    }));
    return pending.get(k);
  })).then(r => r.some(Boolean));
}

/* El azulejo como relleno. En coordenadas de quien pinta: unit son las
   unidades que mide una casilla; sy estira solo a lo alto (para tender una
   tira a lo largo de un muro). */
export function matPattern(ctx, mat, unit, { x = 0, y = 0, sy = 0 } = {}) {
  const img = photos.get(mat);
  if (!img) return matColor(mat);
  const pat = ctx.createPattern(img, "repeat"), k = MATS[mat][1] * unit / img.width;
  pat.setTransform(new DOMMatrix().translate(x, y).scale(k, sy ? sy / img.height : k));
  return pat;
}

/* Ruido de pocos píxeles que, estirado, da manchas grandes y suaves */
function blotches(w, h, seed, px) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const x = c.getContext("2d"), img = x.createImageData(w, h), R = rng(seed);
  for (let i = 0; i < w * h; i++) img.data.set(px(R()), i * 4);
  x.putImageData(img, 0, 0);
  return c;
}

/* Un lienzo del tamaño del plano cubierto del material. Se guardan pocos,
   que pesan: los que caben en un plano normal. */
const big = new Map();
const MAX_BIG = 6, MAX_AREA = 9e6;
function covered(mat, ppc, W, H) {
  const key = [mat, ppc, W, H].join("|");
  const hit = big.get(key);
  if (hit) return hit;
  const make = () => { const c = document.createElement("canvas"); c.width = W; c.height = H; return c; };
  const c = make(), x = c.getContext("2d"), seed = mat.length * 31 + mat.charCodeAt(0);
  x.fillStyle = matPattern(x, mat, ppc); x.fillRect(0, 0, W, H);
  x.imageSmoothingQuality = "high";
  const cloud = (cells, s, f) => blotches(Math.ceil(W / ppc / cells) + 2, Math.ceil(H / ppc / cells) + 2, seed + s, f);
  if (MATS[mat][2]) {
    const l = make(), y = l.getContext("2d"), half = MATS[mat][1] * ppc / 2;
    y.fillStyle = matPattern(y, mat, ppc, { x: half * 0.83, y: half * 1.21 }); y.fillRect(0, 0, W, H);
    y.globalCompositeOperation = "destination-in"; y.imageSmoothingQuality = "high";
    y.drawImage(cloud(2.4, 3, r => [0, 0, 0, (r - 0.35) * 560]), 0, 0, W, H);
    x.drawImage(l, 0, 0);
  }
  const grey = k => r => { const v = 128 + (r - 0.5) * 255 * k; return [v, v, v, 255]; };
  x.globalCompositeOperation = "soft-light";
  x.globalAlpha = 0.5; x.drawImage(cloud(5, 7, grey(0.9)), 0, 0, W, H);
  x.globalAlpha = 0.25; x.drawImage(cloud(1.3, 11, grey(0.7)), 0, 0, W, H);
  if (big.size >= MAX_BIG) big.delete(big.keys().next().value);
  big.set(key, c);
  return c;
}
/* El material para rellenar el plano entero (W × H píxeles) */
export function planPattern(ctx, mat, ppc, W, H) {
  if (!photos.has(mat) || W * H > MAX_AREA) return matPattern(ctx, mat, ppc);
  return ctx.createPattern(covered(mat, ppc, Math.ceil(W), Math.ceil(H)), "no-repeat");
}
