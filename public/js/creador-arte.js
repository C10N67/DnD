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
  return loading || (loading = fetch("api/creator-art").then(r => r.ok ? r.json() : {}).catch(() => ({}))
    .then(list => (files = list && typeof list === "object" ? list : {})));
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
   transparente en buena parte. Esas se enseñan enteras sobre un escenario,
   sin recortarlas en rectángulo. El resultado se recuerda por dirección para
   que al repintar no parpadee. */
const cutouts = new Map();
export const isCutout = src => cutouts.get(src) === true;
export function probeCutout(img) {
  const src = img.getAttribute("src");
  if (cutouts.has(src)) return cutouts.get(src);
  let cut = false;
  try {
    const n = 24, c = document.createElement("canvas");
    c.width = c.height = n;
    const g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(img, 0, 0, n, n);
    const d = g.getImageData(0, 0, n, n).data;
    let edge = 0, clear = 0;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      if (x && y && x < n - 1 && y < n - 1) continue;
      edge++; if (d[(y * n + x) * 4 + 3] < 24) clear++;
    }
    cut = clear / edge > 0.12;
  } catch { cut = false; }
  cutouts.set(src, cut);
  return cut;
}
