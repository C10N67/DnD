/* Objetos mágicos y dotes del SRD 5.2.1 */
import test from "node:test";
import assert from "node:assert/strict";
import { OBJETOS, DOTES_EN } from "../public/js/libros/objetos-datos.js";
import { SRD_FEATS, featsAtLevel, finalScores, buildCharacter, randomChoice } from "../public/js/creador-datos.js";

test("los 322 objetos del SRD, cada uno con su resumen y su texto", () => {
  assert.equal(OBJETOS.length, 322);
  assert.equal(new Set(OBJETOS.map(o => o.id)).size, 322);
  for (const o of OBJETOS) {
    assert.ok(o.name && o.es && o.en && o.html.startsWith("<"), o.id);
    assert.ok(["common", "uncommon", "rare", "very-rare", "legendary", "artifact"].includes(o.rarity), o.id);
    assert.ok(!/\{base\}/.test(o.en), o.id);
  }
  const bag = OBJETOS.find(o => o.id === "bag-of-holding");
  assert.equal(bag.name, "Bolsa de contención");
  assert.equal(bag.kind, "maravilloso");
});

test("las 17 dotes, con su texto en inglés para el libro", () => {
  assert.equal(SRD_FEATS.length, 17);
  for (const f of SRD_FEATS) assert.ok(DOTES_EN[f.en], f.en);
  assert.deepEqual(featsAtLevel(4).map(f => f.id), ["agarrador"]);
  assert.equal(featsAtLevel(19).length, 8);
});

test("una dote en lugar de la mejora de característica: su +1 y su rasgo", () => {
  const base = { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 };
  const s = finalScores({ base, asi: [["feat:agarrador", "str"], ["feat:agarrador", "wis"]] });
  assert.equal(s.str, 16);       // +1 a Fuerza
  assert.equal(s.wis, 10);       // Agarrador no sube Sabiduría
  const capped = finalScores({ base: { ...base, str: 20 }, asi: [["feat:agarrador", "str"], ["feat:don-destino", "str"]] });
  assert.equal(capped.str, 21);  // el don llega hasta 30
  const { choice } = randomChoice(() => 0.42, { classId: "guerrero" });
  const pc = buildCharacter({ ...choice, level: 4, asi: [["feat:agarrador", "dex"]] });
  assert.ok(pc.features.some(f => /^Agarrador \(nivel 4\)/.test(f.name) && /Destreza/.test(f.text)));
});
