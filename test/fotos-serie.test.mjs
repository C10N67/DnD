/* Fotos de serie: reconocer la criatura por el archivo y usarla de cara */
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { CARAS } from "../public/js/caras.js";
/* Dos criaturas con foto, haya o no retratos de serie: antes de cargar el catálogo */
const DE_SERIE = new Set(CARAS);
CARAS.add("cat-lobo").add("cat-goblin");
const { CATALOG } = await import("../public/js/catalog.js");
const { nameIndex, matchName } = await import("../public/js/nombres.js");
const { setBaseFaces, bestiaryOf } = await import("../public/js/schema.js");

test("el archivo se reconoce por el nombre de la criatura antes que por su alias", () => {
  const idx = nameIndex(CATALOG);
  assert.equal(matchName("Araña.png", idx).name, "Araña");
  assert.equal(matchName("Araña gigante.png", idx).name, "Araña gigante");
  assert.equal(matchName("Espectro.webp", idx).name, "Espectro");
  assert.equal(matchName("owlbear.jpg", idx).name, "Oso lechuza");
  assert.equal(matchName("Dragon rojo adulto (2).png", idx).name, "Dragón rojo adulto");
  assert.equal(matchName("Cosa rara.png", idx), null);
  assert.equal(matchName("Dragón rojo adulto 2.png", idx).name, "Dragón rojo adulto");
  assert.equal(matchName("Wendigo token.png", idx).name, "Wendigo");
});

test("cada criatura trae su foto de serie o, si no tiene, su icono", () => {
  const hay = f => existsSync(new URL("../public/" + f, import.meta.url));
  for (const b of CATALOG) {
    assert.equal(b.avatarId, CARAS.has(b.id) ? "caras/" + b.id + ".webp" : b.iconId);
    assert.ok(hay(b.iconId), "falta el icono de " + b.id);
  }
  for (const id of DE_SERIE) assert.ok(hay("caras/" + id + ".webp"), "falta la foto de " + id);
});

test("la carpeta local tapa la foto de serie, y la foto de la partida a las dos", () => {
  setBaseFaces({ "cat-lobo": "Lobo.webp", "cat-goblin": "../fuera.png" });
  const list = bestiaryOf({ portraits: { "cat-oso": "abc.webp" } });
  const by = id => list.find(b => b.id === id);
  assert.equal(by("cat-lobo").avatarId, "fotos/Lobo.webp");
  assert.equal(by("cat-goblin").avatarId, "caras/cat-goblin.webp");   // nombre raro: se ignora
  assert.equal(by("cat-oso").avatarId, "abc.webp");
  const edited = bestiaryOf({ bestiary: [{ ...by("cat-lobo"), avatarId: "propia.webp" }] });
  assert.equal(edited.find(b => b.id === "cat-lobo").avatarId, "propia.webp");
  setBaseFaces({});
  assert.equal(bestiaryOf({}).find(b => b.id === "cat-lobo").avatarId, "caras/cat-lobo.webp");
});

test("foto o icono: para todo el bestiario, para una criatura y en la mesa", async () => {
  const { createEngine } = await import("../public/js/engine.js");
  const { normalizeChar } = await import("../public/js/schema.js");
  let n = 0;
  const eng = createEngine({ rid: () => "id" + n++ });
  const dm = { id: "dm1", name: "DM", role: "dm", charId: null };
  eng.doc = { ...eng.doc, chars: [
    normalizeChar({ id: "w1", name: "Lobo 1", kind: "monster", monsterKey: "cat-lobo", avatarId: "caras/cat-lobo.webp" }),
    normalizeChar({ id: "w2", name: "Lobo 2", kind: "monster", monsterKey: "cat-lobo", avatarId: "img/propia.webp" })
  ] };
  await eng.run(dm, [{ type: "face.set", mode: "icon" }]);
  const lobo = () => bestiaryOf(eng.doc).find(b => b.id === "cat-lobo");
  assert.ok(lobo().avatarId.startsWith("bestiario/"));
  assert.equal(lobo().hasPhoto, true);
  assert.ok(eng.doc.chars[0].avatarId.startsWith("bestiario/"));   // el de serie cambia
  assert.equal(eng.doc.chars[1].avatarId, "img/propia.webp");       // el retocado a mano, no
  await eng.run(dm, [{ type: "face.set", set: { "cat-lobo": "photo" } }]);
  assert.equal(lobo().avatarId, "caras/cat-lobo.webp");
  assert.equal(eng.doc.chars[0].avatarId, "caras/cat-lobo.webp");
  assert.ok(bestiaryOf(eng.doc).find(b => b.id === "cat-goblin").avatarId.startsWith("bestiario/"));
  await eng.run(dm, [{ type: "face.set", mode: "photo", set: { "cat-lobo": "" } }]);
  assert.deepEqual(eng.doc.faceChoice, {});
  assert.equal(bestiaryOf(eng.doc).find(b => b.id === "cat-goblin").avatarId, "caras/cat-goblin.webp");
  const pl = { id: "p1", name: "Lu", role: "player", charId: null };
  assert.ok(await eng.run(pl, [{ type: "face.set", mode: "icon" }]).then(r => JSON.stringify(r)).catch(e => e.message));
  assert.equal(eng.doc.faceMode, "photo");
});

test("al abrir una partida, los monstruos de la mesa conservan foto o icono", async () => {
  const { migrate } = await import("../public/js/schema.js");
  const mon = (id, key, av) => ({ id, name: id, kind: "monster", monsterKey: key, avatarId: av });
  const d = migrate({ faceMode: "icon", faceChoice: { "cat-lobo": "photo" }, chars: [
    mon("a", "cat-goblin", "bestiario/goblin-head.svg"), mon("b", "cat-lobo", "bestiario/wolf-head.svg"), mon("c", "cat-ogro", "img/mio.webp")
  ] });
  const av = id => d.chars.find(c => c.id === id).avatarId;
  assert.ok(av("a").startsWith("bestiario/"));
  assert.equal(av("b"), "caras/cat-lobo.webp");
  assert.equal(av("c"), "img/mio.webp");
});
