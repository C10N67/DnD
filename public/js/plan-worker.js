/* Mirar un plano sin parar la página: medir su cuadrícula y buscar sus muros
   lleva un par de segundos de cuentas. Cada trabajador atiende a un plano. */

import { readModel } from "./mapnet.js";
import { findGrid, gridFromBox } from "./gridfind.js";
import { readWalls } from "./wallfind.js";

let loading = null;
const model = () => loading || (loading = fetch(new URL("../modelos/muros.bin", import.meta.url))
  .then(r => { if (!r.ok) throw new Error("falta modelos/muros.bin"); return r.arrayBuffer(); }).then(readModel)
  .catch(err => { loading = null; throw err; }));

let plan = null;       // { data, W, H }
export async function answer(msg) {
  if (msg.plan) plan = msg.plan;
  const { data, W, H } = plan;
  if (msg.ask === "grid") return findGrid(await model(), data, W, H, 4, msg.file);
  if (msg.ask === "box") return gridFromBox(data, W, H, msg.box);
  return readWalls(await model(), data, W, H, msg.grid);
}

if (typeof WorkerGlobalScope !== "undefined" && self instanceof WorkerGlobalScope) self.onmessage = async e => {
  const { id, ...msg } = e.data;
  try { self.postMessage({ id, out: await answer(msg) }); } catch (err) { self.postMessage({ id, error: String((err && err.message) || err) }); }
};
