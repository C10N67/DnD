/* Los fondos vivos del launcher: que cada uno tenga lo que su programa lee */
import test from "node:test";
import assert from "node:assert/strict";
import { ESCENAS } from "../public/js/escenas-tinta.js";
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
