/* Las imágenes del creador: una por clase, especie y trasfondo. Salen de dos
   sitios, por este orden: las que el DM sube desde la app (en la sesión, para
   toda la mesa) y las que haya en public/art/creador/fotos/ (el servidor da
   la lista en /api/creator-art). Sin ninguna, la tarjeta lleva su ilustración
   de serie. */

import { store } from "./net.js";
import { imgURL } from "./util.js";
import { altImage } from "./conjuntos.js";

let files = null, loading = null;
export function loadCreatorArt() {
  if (files) return Promise.resolve(files);
  /* Si no ha llegado, no se da por buena una lista vacía: se vuelve a pedir la próxima vez */
  return loading || (loading = fetch("api/creator-art").then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(list => (files = list && typeof list === "object" ? list : {}), () => { loading = null; return {}; }));
}
/* kind: clase, especie o trasfondo */
export function artSrc(kind, id) {
  const key = `${kind}/${id}`;
  const up = store.doc && store.doc.session && store.doc.session.creatorArt && store.doc.session.creatorArt[key];
  if (up) return imgURL(up);
  return altImage((files && files[key]) || "");
}
export const uploadedArt = (kind, id) => !!(store.doc && store.doc.session && (store.doc.session.creatorArt || {})[`${kind}/${id}`]);

/* Imágenes recortadas (PNG o WebP con el fondo transparente, como las cartas
   de clase con la figura saliéndose del marco): se notan porque el borde es
   transparente en buena parte. El resultado se recuerda por dirección para
   que al repintar no parpadee. */
const looks = new Map();
export const isCutout = src => !!(looks.get(src) || {}).cut;
export const cardFrame = src => (looks.get(src) || {}).frame || null;

/* Dónde está el marco de la carta: [izquierda, ancho], en partes de la imagen.
   Sus dos líneas verticales son las únicas columnas opacas de arriba abajo; lo
   que queda fuera de ellas es la figura, que se sale. Se mira de media altura
   hacia abajo: arriba la pintura se deshace y el marco falta. */
export function frameOf(alpha, w, h) {
  const top = Math.round(h * 0.35), end = Math.round(h * 0.92);
  const solid = x => {
    let n = 0;
    for (let y = top; y < end; y++) if (alpha[y * w + x] > 110) n++;
    return n >= (end - top) * 0.9;
  };
  let l = 0, r = w - 1;
  while (l < w && !solid(l)) l++;
  while (r > l && !solid(r)) r--;
  const width = (r + 1 - l) / w;
  return width >= 0.6 ? [l / w, width] : null;
}
export function probeCutout(img) {
  const src = img.getAttribute("src");
  if (looks.has(src)) return isCutout(src);
  const look = { cut: false, frame: null };
  try {
    const w = Math.min(420, img.naturalWidth), h = 100, c = document.createElement("canvas");
    c.width = w; c.height = h;
    const g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(img, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data, alpha = new Uint8Array(w * h);
    for (let i = 0; i < alpha.length; i++) alpha[i] = d[i * 4 + 3];
    let edge = 0, clear = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (x && y && x < w - 1 && y < h - 1) continue;
      edge++; if (alpha[y * w + x] < 24) clear++;
    }
    look.cut = clear / edge > 0.12;
    if (look.cut) look.frame = frameOf(alpha, w, h);
  } catch { /* sin lienzo no se sabe: se enseña como una foto normal */ }
  looks.set(src, look);
  return look.cut;
}
