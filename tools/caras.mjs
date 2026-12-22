/* Rehace public/js/caras.js a partir de las fotos de public/caras.

   Cada foto se llama como el id de su criatura («cat-lobo.webp», «hb-kappa.webp»;
   los ids están en el listado del bestiario). También vale soltar la foto con
   el nombre de la criatura («Dragón rojo adulto.png»): se renombra sola.
   Uso: node tools/caras.mjs */

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { CATALOG_BY_ID, CATALOG } from "../public/js/catalog.js";
import { nameIndex, matchName } from "../public/js/nombres.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DIR = path.join(HERE, "..", "public", "caras");
const OUT = path.join(HERE, "..", "public", "js", "caras.js");
const index = nameIndex(CATALOG);
const ids = [], unknown = [];
for (const f of fs.readdirSync(DIR).filter(f => /\.(webp|png|jpe?g)$/i.test(f))) {
  const ext = path.extname(f).toLowerCase();
  let id = path.basename(f, path.extname(f));
  if (!CATALOG_BY_ID.has(id)) {
    const b = matchName(f, index);
    if (!b) { unknown.push(f); continue; }
    id = b.id;
    fs.renameSync(path.join(DIR, f), path.join(DIR, id + ext));
  }
  if (ext !== ".webp") { console.warn(`${f}: Mesa espera .webp; conviértela (512×512) y vuelve a lanzar esto`); continue; }
  ids.push(id);
}
ids.sort();
fs.writeFileSync(OUT, `/* Criaturas con cara de serie: su foto está en public/caras/<id>.webp.
   Lo escribe tools/caras.mjs; las que no estén aquí llevan su icono. */
export const CARAS = new Set([
${ids.map(i => JSON.stringify(i)).join(",\n")}
]);
`);
console.log(`${ids.length} caras de serie${unknown.length ? `; sin criatura: ${unknown.join(", ")}` : ""}`);
