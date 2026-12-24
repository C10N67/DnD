/* El conjunto de imágenes opcional: no cambia nada si no se elige */
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { OLEO, useArtSet, altImage } from "../public/js/conjuntos.js";
import { createCampaigns } from "../public/js/campanas.js";
import { migrate } from "../public/js/schema.js";

const hay = f => existsSync(new URL("../public/" + f, import.meta.url));

test("cada imagen alternativa existe, y la original sigue en su sitio", () => {
  const creditos = readFileSync(new URL("../public/art/conjuntos/oleo/caras/CREDITOS-WESNOTH.txt", import.meta.url), "utf8");
  for (const [kind, ids] of Object.entries(OLEO)) for (const id of ids) {
    assert.ok(hay(`art/conjuntos/oleo/${kind}/${id}.webp`), id);
    assert.ok(hay(kind === "caras" ? `caras/${id}.webp` : `art/creador/fotos/${kind}/${id}.webp`), "original de " + id);
    if (kind === "caras") assert.ok(creditos.includes(id + ".webp"), "crédito de " + id);
  }
});

test("por defecto, las de siempre; elegido, solo cambia lo que trae", () => {
  const una = [...OLEO.caras][0];
  useArtSet("");
  assert.equal(altImage(`caras/${una}.webp`), `caras/${una}.webp`);
  useArtSet("oleo");
  assert.equal(altImage(`caras/${una}.webp`), `art/conjuntos/oleo/caras/${una}.webp`);
  assert.equal(altImage("art/creador/fotos/clase/mago.webp"), "art/conjuntos/oleo/clase/mago.webp");
  for (const igual of ["caras/no-esta.webp", "art/creador/fotos/especie/elfo.webp", "bestiario/lobo.svg", "fotos/Lobo.webp", ""]) assert.equal(altImage(igual), igual);
  useArtSet("../otro");
  assert.equal(altImage(`caras/${una}.webp`), `caras/${una}.webp`);
  assert.equal(migrate({ session: { artSet: "../otro" } }).session.artSet, "");
});

test("se elige al crear la campaña o antes de empezarla, no con la partida en marcha", async () => {
  let n = 0;
  const t = createCampaigns({ rid: (len = 8) => (++n).toString(36).padStart(len * 2, "0"), pin: "1234", storage: {
    readIndex: async () => null, writeIndex: async () => {}, readGame: async () => null, writeGame: async () => {}, dropGame: async () => {}, undropGame: async () => true, readLegacy: async () => null } });
  await t.boot();
  const key = t.loginDM(t.pin), de = id => t.lobby(key).campaigns.find(c => c.id === id).artSet;
  const a = t.create({ title: "Una" }).id, b = t.create({ title: "Otra", artSet: "oleo" }).id;
  assert.deepEqual([de(a), de(b)], ["", "oleo"]);
  t.patch(a, { artSet: "oleo" }); assert.equal(de(a), "oleo");
  t.start(a); t.patch(a, { artSet: "" }); assert.equal(de(a), "oleo");
});

test("ni deshacer ni cargar una copia cambian el arte elegido para la campaña", async () => {
  let n = 0;
  const t = createCampaigns({ rid: (len = 8) => (++n).toString(36).padStart(len * 2, "0"), pin: "1234", storage: {
    readIndex: async () => null, writeIndex: async () => {}, readGame: async () => null, writeGame: async () => {}, dropGame: async () => {}, undropGame: async () => true, readLegacy: async () => null } });
  await t.boot();
  const id = t.create({ title: "Una" }).id, { engine } = t.games.get(id), dm = { id: "dm1", role: "dm", name: "DM" };
  t.start(id);
  const copia = structuredClone(engine.doc);
  await engine.run(dm, [{ type: "session.patch", fields: { title: "Otra" } }]);
  t.stop(id); t.patch(id, { artSet: "oleo" }); t.start(id);
  await engine.run(dm, [{ type: "undo" }]);
  assert.deepEqual([engine.doc.session.title, engine.doc.session.artSet], ["Una", "oleo"]);
  await engine.run(dm, [{ type: "doc.replace", doc: copia }]);
  assert.equal(engine.doc.session.artSet, "oleo");
});
