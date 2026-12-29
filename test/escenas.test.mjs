/* Los fondos vivos del launcher: que cada uno tenga lo que su programa lee */
import test from "node:test";
import assert from "node:assert/strict";
import { ESCENAS } from "../public/js/escenas-tinta.js";
import { fitScale, HOLGURA } from "../public/js/escenas.js";
import { DATOS } from "../public/js/escenas-datos.js";
import { SCENE_IDS, normalizeMeta } from "../public/js/campanas.js";

test("cada escena viva encuentra en sus datos las luces y las marcas que usa", () => {
  for (const [id, e] of Object.entries(ESCENAS)) {
    assert.ok(SCENE_IDS.includes(id), id);
    const own = DATOS[id], other = e.otra ? DATOS[e.otra] : { luz: [], marcas: {} };
    assert.ok(own && other, id);
    for (const n of e.puntos) assert.ok(own.marcas[n] || other.marcas[n], `${id}: falta la marca ${n}`);
    /* El programa tiene sitio para dieciséis: de más, se perderían en silencio */
    assert.ok(e.puntos.flatMap(n => own.marcas[n] || other.marcas[n]).length <= 16, id);
    /* Cada foto con su luz: si se añade un grupo y no se vuelve a empaquetar, sale a cero */
    const plates = Object.entries(e.fotos).filter(([k, f]) => k.startsWith("uL") && f.startsWith(id + "-") && !(e.otra && f.startsWith(e.otra + "-")));
    assert.equal(own.luz.length, plates.length, id);
  }
});

test("una campaña antigua sin escena conserva la que le tocaba por su número", () => {
  assert.deepEqual([0, 5, 6, 16].map(i => normalizeMeta({}, i).scene), ["castillo", "portal", "desierto", "puerto"]);
});

test("la resolución de una escena sale de lo que tarda la gráfica, y si no llega se queda la foto", () => {
  /* Una gráfica con tarjeta propia, una integrada y una que no puede */
  assert.equal(fitScale(1, 1.3), 1);
  const k = fitScale(25, 1.3);
  assert.ok(k > .42 && k < 1 && Math.abs(25 * 1.3 * k * k - HOLGURA) < .01, String(k));
  assert.equal(fitScale(600, 1.3), 0);
  /* Entre medias aguanta la mínima antes de rendirse */
  assert.ok(fitScale(80, 1.3) > 0);
});
