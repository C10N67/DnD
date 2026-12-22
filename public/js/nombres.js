/* Reconocer una criatura por el nombre de un archivo: «Goblin.jpg»,
   «owlbear.png», «Dragón rojo adulto (1).webp».

   Lo usan la carga de fotos en bloque (retratos.js) y el servidor, que lee
   la carpeta de fotos de serie. Primero cuenta el nombre de cada criatura y
   solo después los demás (el que tenía antes en Mesa, el inglés, el id): así
   «Araña.png» es la araña y no la araña gigante, que antes se llamaba así. */

import { CATALOG_BY_ID } from "./catalog.js";

export const plainName = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
  .replace(/\.[a-z0-9]{2,5}$/, "").replace(/[^a-z0-9]+/g, " ").trim();

export function nameIndex(list) {
  const index = new Map();
  const add = (k, b) => { const key = plainName(k); if (key && !index.has(key)) index.set(key, b); };
  for (const b of list) add(b.name, b);
  for (const b of list) {
    const base = CATALOG_BY_ID.get(b.id);
    for (const k of [b.aka, b.srd, base && base.en && base.en.name, b.id.replace(/^(cat|hb)-/, "")]) add(k, b);
  }
  return index;
}

/* El nombre entero, o seguido de un número o de «foto», «token»… */
export function matchName(file, index) {
  const key = plainName(file);
  if (index.has(key)) return index.get(key);
  const trimmed = key.replace(/\s+\d+$/, "").replace(/\s+(foto|photo|art|portrait|token|retrato)$/, "");
  return index.get(trimmed) || null;
}
