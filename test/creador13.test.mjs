/* Ronda 13: los trasfondos de 2024 (habilidades, dote de origen y
   herramienta) y las especies nuevas, goliat y orco */

import test from "node:test";
import assert from "node:assert/strict";
globalThis.localStorage = { getItem: () => "en", setItem() {} };
globalThis.document = { documentElement: {}, body: null };
const { BACKGROUNDS, SPECIES, ORIGIN_FEATS, buildCharacter, randomChoice, randomName } = await import("../public/js/creador-datos.js");
const { SKILLS } = await import("../public/js/schema.js");
const { translateLine: tr, loadSpellTexts } = await import("../public/js/i18n.js");
await loadSpellTexts();
const SKILL_IDS = new Set(SKILLS.map(s => s[0]));
const base = { str: 15, dex: 14, con: 14, int: 12, wis: 10, cha: 8 };

test("Los 16 trasfondos de 2024 traen dos habilidades válidas, su dote y su herramienta", () => {
  const real = BACKGROUNDS.filter(b => b.id !== "propio");
  assert.equal(real.length, 16);
  assert.equal(new Set(BACKGROUNDS.map(b => b.id)).size, BACKGROUNDS.length);
  for (const b of real) {
    assert.equal(b.skills.length, 2, b.id);
    assert.ok(b.skills.every(k => SKILL_IDS.has(k)), `${b.id}: habilidad desconocida`);
    assert.ok(ORIGIN_FEATS[b.feat], `${b.id}: dote sin texto`);
    assert.ok(b.tool && b.pitch, b.id);
  }
});

test("El trasfondo deja en la ficha su dote, su herramienta y, el granjero, la vida de Duro", () => {
  const sabio = buildCharacter({ name: "X", classId: "mago", speciesId: "humano", bgId: "sabio", base });
  assert.ok(sabio.features.some(f => f.source === "Dote" && f.name === "Iniciado en la magia (mago)"));
  assert.equal(sabio.toolProf, "Útiles de calígrafo");
  const a = buildCharacter({ name: "X", classId: "guerrero", speciesId: "humano", bgId: "soldado", base, level: 4 });
  const b = buildCharacter({ name: "X", classId: "guerrero", speciesId: "humano", bgId: "granjero", base, level: 4 });
  assert.equal(b.maxHp - a.maxHp, 8);
});

test("Goliat y orco: velocidad, visión, rasgos y nombres propios", () => {
  const g = buildCharacter({ name: "X", classId: "barbaro", speciesId: "goliat", bgId: "guardia", base });
  assert.equal(g.speed, 35); assert.equal(g.race, "Goliat");
  const o = buildCharacter({ name: "X", classId: "barbaro", speciesId: "orco", bgId: "guardia", base });
  assert.equal(o.vision, 24);   /* 120 pies */
  assert.ok(o.features.some(f => f.name === "Descarga de adrenalina"));
  let seed = 7; const R = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  assert.ok(randomName("goliat", R).length > 2 && randomName("orco", R).length > 2);
  for (const sp of SPECIES) for (const bg of BACKGROUNDS) {
    const { choice } = randomChoice(R, { speciesId: sp.id, bgId: bg.id });
    assert.equal(new Set(choice.skills).size, choice.skills.length, `${sp.id}/${bg.id} repite habilidades`);
  }
});

test("En inglés: nombres, dotes, herramientas y el rasgo del trasfondo en la ficha", () => {
  const same = new Set(["Noble", "Criminal"]);   /* se escriben igual en inglés */
  for (const b of BACKGROUNDS) { if (!same.has(b.name)) assert.notEqual(tr(b.name), b.name, b.id); assert.notEqual(tr(b.pitch), b.pitch, b.id); }
  for (const f of Object.keys(ORIGIN_FEATS)) { assert.notEqual(tr(f), f); assert.notEqual(tr(ORIGIN_FEATS[f]), ORIGIN_FEATS[f]); }
  for (const b of BACKGROUNDS.filter(b => b.tool)) assert.notEqual(tr(b.tool), b.tool, b.tool);
  assert.equal(tr("Guía de caminos"), "Guide");
  assert.equal(tr("Creciste entre surcos, animales y cosechas. Herramienta: Herramientas de carpintero."), "You grew up among furrows, animals and harvests. Tool: Carpenter's Tools.");
  for (const s of SPECIES.filter(s => ["goliat", "orco"].includes(s.id))) for (const [n, t] of s.traits) { assert.notEqual(tr(n), n); assert.notEqual(tr(t), t); }
});
