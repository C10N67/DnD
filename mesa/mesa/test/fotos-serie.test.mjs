/* Fotos de serie: reconocer la criatura por el archivo y usarla de cara */
import test from "node:test";
import assert from "node:assert/strict";
import { CATALOG } from "../public/js/catalog.js";
import { nameIndex, matchName } from "../public/js/nombres.js";
import { setBaseFaces, bestiaryOf } from "../public/js/schema.js";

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

test("la cara de serie tapa el icono, y la foto de la partida a la cara", () => {
  setBaseFaces({ "cat-lobo": "Lobo.webp", "cat-goblin": "../fuera.png" });
  const list = bestiaryOf({ portraits: { "cat-oso": "abc.webp" } });
  const by = id => list.find(b => b.id === id);
  assert.equal(by("cat-lobo").avatarId, "fotos/Lobo.webp");
  assert.ok(by("cat-goblin").avatarId.startsWith("bestiario/"));   // nombre raro: se ignora
  assert.equal(by("cat-oso").avatarId, "abc.webp");
  const edited = bestiaryOf({ bestiary: [{ ...by("cat-lobo"), avatarId: "propia.webp" }] });
  assert.equal(edited.find(b => b.id === "cat-lobo").avatarId, "propia.webp");
  setBaseFaces({});
  assert.ok(bestiaryOf({}).find(b => b.id === "cat-lobo").avatarId.startsWith("bestiario/"));
});
