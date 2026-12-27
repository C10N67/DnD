/* La forja de mapas: los objetos realistas.

   Cada objeto es una imagen de un modelo 3D visto desde arriba
   (public/forja/, horneadas con tools/forja/objetos.py). La imagen no lleva
   sombra: la echa el plano, siempre hacia el mismo lado aunque el objeto se
   gire. Solo se cargan los que hacen falta. */

import { DECOR } from "./forja-props.js";
import { imgURL } from "./util.js";

/* Cuántas versiones tiene cada uno (dos árboles seguidos no son el mismo) y
   lo que levanta del suelo, en casillas a tamaño 1: de ahí sale su sombra */
export const SPRITES = {
  barrel: [1, 0.55], crate: [2, 0.5], chest: [1, 0.4], table: [1, 0.4], roundTable: [1, 0.4], chair: [1, 0.35], stool: [1, 0.25], bench: [1, 0.35],
  bed: [1, 0.35], bookshelf: [2, 0.6], cabinet: [1, 0.6], throne: [1, 0.6], counter: [1, 0.5], fireplace: [1, 0.5], weaponRack: [1, 0.4],
  anvil: [1, 0.4], cauldron: [1, 0.4], banner: [1, 0.15], cage: [1, 0.6], rug: [1, 0], spinningWheel: [1, 0.35], bucket: [1, 0.25], basket: [1, 0.2],
  pot: [1, 0.15], shield: [1, 0.05], books: [1, 0.12], sacks: [2, 0.3], hayBale: [1, 0.4], cart: [1, 0.4],
  altar: [1, 0.45], statue: [1, 0.8], bust: [1, 0.4], pillar: [1, 1], squarePillar: [1, 1], coffin: [1, 0.25], sarcophagus: [1, 0.35],
  grave: [2, 0.3], bones: [3, 0.06], fountain: [1, 0.35], well: [1, 0.5],
  stairsDown: [1, 0], stairsUp: [1, 0.3], spiralStairs: [1, 0], ladder: [1, 0.15], trapdoor: [1, 0.03], pit: [1, 0],
  brazier: [1, 0.45], campfire: [1, 0.12], torch: [1, 0.2], lantern: [1, 0.3], chandelier: [1, 0.7], candelabra: [1, 0.35],
  tree: [4, 0.75], palm: [3, 0.9], deadTree: [3, 0.6], bush: [4, 0.3], fern: [3, 0.12], flowers: [3, 0.05], grassTuft: [3, 0.06], reeds: [2, 0.25],
  mushrooms: [2, 0.12], log: [2, 0.16], rock: [5, 0.35], stalagmite: [2, 0.6], rubble: [3, 0.1], web: [1, 0],
  mast: [1, 1.1], helm: [1, 0.4], cannon: [1, 0.3], boat: [1, 0.18], ropeCoil: [1, 0.08],
  ...Object.fromEntries(Object.values(DECOR).flatMap(g => Object.entries(g).map(([k, [, n, , h]]) => [k, [n, h]])))
};
export const SPRITE_SPAN = 1.2;          // casillas que abarca la imagen a tamaño 1

const images = new Map(), pending = new Map();
const fileOf = (kind, v) => (SPRITES[kind][0] > 1 ? `${kind}-${v}` : kind);
export const hashId = id => [...String(id)].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);
/* La primera imagen de cada uno, para la biblioteca */
export const spriteURL = kind => new URL(`../forja/${fileOf(kind, 0)}.webp`, import.meta.url).href;
const variantOf = it => hashId(it.id) % SPRITES[it.kind][0];

const load = (key, src) => {
  if (images.has(key)) return Promise.resolve(false);
  if (!pending.has(key)) pending.set(key, new Promise(res => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => { images.set(key, img); res(true); };
    img.onerror = () => { pending.delete(key); res(false); };
    img.src = src;
  }));
  return pending.get(key);
};
/* Carga los objetos que falten; se resuelve con true si llegó alguno nuevo */
export function loadSprites(kinds) {
  if (typeof Image === "undefined") return Promise.resolve(false);
  const files = [...new Set(kinds)].filter(k => SPRITES[k]).flatMap(k => Array.from({ length: SPRITES[k][0] }, (_, v) => fileOf(k, v)));
  return Promise.all(files.map(f => load(f, new URL(`../forja/${f}.webp`, import.meta.url).href))).then(r => r.some(Boolean));
}
/* Las imágenes que sube el DM (un fondo o un objeto suyo) y las fotos de los
   escenarios, por su dirección */
export const picture = src => images.get(src) || null;
export function loadPictures(list) {
  if (typeof Image === "undefined") return Promise.resolve(false);
  return Promise.all(list.map(src => load(src, src))).then(r => r.some(Boolean));
}

/* Tono, saturación, brillo y contraste de una imagen, píxel a píxel (Safari no
   tiene filtros en el lienzo) */
export const plainTint = t => !t.hue && t.sat === 1 && t.bri === 1 && t.con === 1;
export function recolor(src, w, h, { hue, sat, bri, con }) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const x = c.getContext("2d", { willReadFrequently: true });
  x.drawImage(src, 0, 0, w, h);
  const a = hue * Math.PI / 180, cs = Math.cos(a), sn = Math.sin(a), R = 0.213, G = 0.715, B = 0.072;
  const H = [R + cs * (1 - R) - sn * R, G - cs * G - sn * G, B - cs * B + sn * (1 - B), R - cs * R + sn * 0.143, G + cs * (1 - G) + sn * 0.14, B - cs * B - sn * 0.283, R - cs * R - sn * (1 - R), G - cs * G + sn * G, B + cs * (1 - B) + sn * B];
  const S = [R + (1 - R) * sat, G - G * sat, B - B * sat, R - R * sat, G + (1 - G) * sat, B - B * sat, R - R * sat, G - G * sat, B + (1 - B) * sat];
  const k = bri * con, o = 128 * (1 - con), M = Array.from({ length: 9 }, (_, i) => { const r = Math.floor(i / 3) * 3, q = i % 3; return k * (S[r] * H[q] + S[r + 1] * H[q + 3] + S[r + 2] * H[q + 6]); });
  const im = x.getImageData(0, 0, w, h), d = im.data;
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    const r = d[i], g = d[i + 1], b = d[i + 2];
    d[i] = M[0] * r + M[1] * g + M[2] * b + o; d[i + 1] = M[3] * r + M[4] * g + M[5] * b + o; d[i + 2] = M[6] * r + M[7] * g + M[8] * b + o;
  }
  x.putImageData(im, 0, 0);
  return c;
}

/* Teñido y aclarado a mano: el color cambia el tono y respeta las luces */
const tinted = new Map();
function dressed(file, img, it) {
  const { color, tone = 0 } = it, t = { hue: it.hue || 0, sat: it.sat ?? 1, bri: it.bri ?? 1, con: it.con ?? 1 }, plain = plainTint(t);
  if (!color && !tone && plain) return img;
  const key = [file, color, tone, t.hue, t.sat, t.bri, t.con].join("|");
  let c = tinted.get(key);
  if (c) return c;
  c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
  const x = c.getContext("2d");
  x.drawImage(plain ? img : recolor(img, img.width, img.height, t), 0, 0);
  const cover = (op, fill) => { x.globalCompositeOperation = op; x.fillStyle = fill; x.fillRect(0, 0, c.width, c.height); };
  if (color) cover("color", color);
  if (tone) cover(tone > 0 ? "soft-light" : "multiply", tone > 0 ? `rgba(255,255,255,${tone})` : `rgba(0,0,0,${-tone * 0.8})`);
  x.globalCompositeOperation = "destination-in"; x.drawImage(img, 0, 0);
  if (tinted.size > 80) tinted.delete(tinted.keys().next().value);
  tinted.set(key, c);
  return c;
}

/* ctx ya está en el sitio del objeto, girado y a escala (1 = una casilla).
   Devuelve false si la imagen todavía no ha llegado. */
export function drawSprite(ctx, it) {
  if (it.kind === "img") {
    const src = imgURL(it.img), own = picture(src);
    if (own) ctx.drawImage(dressed(src, own, it), -0.5, -0.5 / it.ar, 1, 1 / it.ar);
    return !!own;
  }
  if (!SPRITES[it.kind]) return false;
  const file = fileOf(it.kind, variantOf(it)), img = images.get(file);
  if (!img) return false;
  ctx.drawImage(dressed(file, img, it), -SPRITE_SPAN / 2, -SPRITE_SPAN / 2, SPRITE_SPAN, SPRITE_SPAN);
  return true;
}
