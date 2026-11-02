/* Las imágenes del creador: una por clase, especie y trasfondo. Salen de dos
   sitios, por este orden: las que el DM sube desde la app (en la sesión, para
   toda la mesa) y las que haya en public/art/creador/fotos/ (el servidor da
   la lista en /api/creator-art). Sin ninguna, la tarjeta lleva su ilustración
   de serie. */

import { store } from "./net.js";
import { imgURL } from "./util.js";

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
  return (files && files[key]) || "";
}
export const uploadedArt = (kind, id) => !!(store.doc && store.doc.session && (store.doc.session.creatorArt || {})[`${kind}/${id}`]);
