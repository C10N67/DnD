/* Mesa: ¿caben los datos de esta mesa en esta versión?

   Lo ejecuta el actualizador con el código NUEVO, aún sin instalar, sobre una
   copia de las campañas reales: node servidor/comprobar.js a.json b.json
   Escribe un JSON con lo que se convertiría y lo que se perdería. No toca
   ningún archivo. */

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { migrate } from "../public/js/schema.js";
import "../public/js/spells.js";
import "../public/js/engine.js";
import "../public/js/campanas.js";
import { compareDocs } from "../public/js/paquete.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const version = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")).version;
const games = [];
let dataVersion = 0;
for (const file of process.argv.slice(2)) {
  const game = { file, title: "", chars: 0, maps: 0, from: 0, lost: [], error: "" };
  try {
    const saved = JSON.parse(readFileSync(file, "utf8")), src = saved.doc || saved;
    const copy = JSON.parse(JSON.stringify(src));
    const doc = migrate(src);
    dataVersion = doc.version;
    Object.assign(game, { title: doc.session.title, chars: doc.chars.length, maps: doc.maps.length, from: Number(copy.version) || 0, lost: compareDocs(copy, doc) });
  } catch (e) { game.error = e.message; }
  games.push(game);
}
process.stdout.write(JSON.stringify({ version, dataVersion, games }));
