/* Ronda 11: la portada del creador (Crear personaje con lo elegido) y las
   imágenes de clase, especie y trasfondo que guarda la sesión */

import test from "node:test";
import assert from "node:assert/strict";
/* El idioma se lee al cargar i18n.js: se fija antes de importar nada */
globalThis.localStorage = { getItem: () => "en", setItem() {} };
globalThis.document = { documentElement: {}, body: null };
const { CLASSES, SPECIES, BACKGROUNDS, randomChoice, buildCharacter } = await import("../public/js/creador-datos.js");
const { migrate } = await import("../public/js/schema.js");
const { translateLine: tr } = await import("../public/js/i18n.js");

/* Un azar fijo para que la prueba repita siempre lo mismo */
const seeded = seed => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

test("Crear personaje respeta la clase, la especie y el trasfondo elegidos en la portada", () => {
  let n = 0;
  for (const c of CLASSES) for (const s of SPECIES) {
    const b = BACKGROUNDS[n++ % BACKGROUNDS.length];
    const { choice, state } = randomChoice(seeded(n), { classId: c.id, speciesId: s.id, bgId: b.id });
    assert.equal(state.classId, c.id); assert.equal(state.speciesId, s.id); assert.equal(state.bgId, b.id);
    const ch = buildCharacter({ ...choice, level: 1 });
    assert.ok(ch.name && ch.maxHp > 0, `${c.id}/${s.id}/${b.id} sin vida`);
    assert.equal(new Set(choice.skills).size, choice.skills.length, `${c.id}/${s.id}/${b.id} repite habilidades`);
    if (c.spells) assert.equal(choice.spells.length, c.pick);
  }
});

test("Lo que no se eligió sigue saliendo al azar", () => {
  const seen = new Set();
  for (let i = 1; i < 60; i++) seen.add(randomChoice(seeded(i * 1000003), { classId: "mago" }).state.speciesId);
  assert.ok(seen.size > 3);
  assert.ok([...Array(20)].every((_, i) => randomChoice(seeded(i + 1), { classId: "mago" }).state.classId === "mago"));
  /* Un id que no existe no rompe nada: se ignora */
  assert.ok(CLASSES.some(c => c.id === randomChoice(seeded(7), { classId: "nigromante" }).state.classId));
});

test("La sesión solo guarda imágenes del creador con claves y valores válidos", () => {
  const doc = migrate({ session: { creatorArt: {
    "clase/mago": "abc123", "especie/elfo": "def", "trasfondo/sabio": "x",
    "monstruo/goblin": "no", "clase/../../etc": "no", "clase/bardo": 42, "clase/druida": "z".repeat(300)
  } } });
  assert.deepEqual(doc.session.creatorArt, { "clase/mago": "abc123", "especie/elfo": "def", "trasfondo/sabio": "x" });
  assert.deepEqual(migrate({}).session.creatorArt, {});
  assert.deepEqual(migrate({ session: { creatorArt: "basura" } }).session.creatorArt, {});
});

test("En inglés, la ficha de detalle dice «Choose Wizard» y la fuente sale traducida", () => {
  assert.equal(tr("Elegir Mago"), "Choose Wizard");
  assert.equal(tr("Elegir Elfo"), "Choose Elf");
  assert.equal(tr("Manual del Jugador"), "Player's Handbook");
  assert.equal(tr("Personalizar paso a paso"), "Customize step by step");
  assert.equal(tr("Buscar clase"), "Search classes");
});
