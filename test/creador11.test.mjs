/* Ronda 11: la portada del creador (Crear personaje con lo elegido) y las
   imágenes de clase, especie y trasfondo que guarda la sesión */

import test from "node:test";
import assert from "node:assert/strict";
/* El idioma se lee al cargar i18n.js: se fija antes de importar nada */
globalThis.localStorage = { getItem: () => "en", setItem() {} };
globalThis.document = { documentElement: {}, body: null };
globalThis.location = { href: "http://localhost/", hostname: "localhost", search: "" };
globalThis.addEventListener = () => {};
const { CLASSES, SPECIES, BACKGROUNDS, randomChoice, buildCharacter, spellPicks } = await import("../public/js/creador-datos.js");
const { migrate } = await import("../public/js/schema.js");
const { frameOf } = await import("../public/js/creador-arte.js");
const { translateLine: tr } = await import("../public/js/i18n.js");

/* Un azar fijo para que la prueba repita siempre lo mismo */
const seeded = seed => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

test("Crear personaje respeta la clase, la especie y el trasfondo elegidos en la portada", () => {
  let n = 0;
  for (const c of CLASSES) for (const s of SPECIES) {
    const b = BACKGROUNDS[n++ % BACKGROUNDS.length];
    const level = 1 + n % 20;
    const { choice, state } = randomChoice(seeded(n), { classId: c.id, speciesId: s.id, bgId: b.id, level });
    assert.equal(state.classId, c.id); assert.equal(state.speciesId, s.id); assert.equal(state.bgId, b.id);
    const ch = buildCharacter(choice);
    assert.equal(ch.level, level);
    assert.ok(ch.name && ch.maxHp > 0, `${c.id}/${s.id}/${b.id} sin vida`);
    assert.equal(new Set(choice.skills).size, choice.skills.length, `${c.id}/${s.id}/${b.id} repite habilidades`);
    assert.equal(choice.spells.length, spellPicks(c, level, choice.opts), `${c.id} ${level}: conjuros`);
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

/* Una carta de 100 × 50: dos líneas de marco y, a la izquierda, un hacha que
   se sale entre las filas 20 y 34 */
const card = (left, right) => {
  const w = 100, h = 50, a = new Uint8Array(w * h);
  for (let y = 5; y < h; y++) for (const x of [left, right]) a[y * w + x] = 255;
  for (let y = 20; y < 34; y++) for (let x = 2; x < 60; x++) a[y * w + x] = 255;
  return frameOf(a, w, h);
};

test("El marco de la carta se encuentra aunque la figura se salga, y sin marco no se inventa", () => {
  assert.deepEqual(card(15, 94), [0.15, 0.8]);
  const w = 100, h = 50, figure = new Uint8Array(w * h);   /* recortada sin marco: solo el cuerpo es macizo */
  for (let y = 0; y < h; y++) for (let x = 40; x < 60; x++) figure[y * w + x] = 255;
  assert.equal(frameOf(figure, w, h), null);
});

test("si la lista de imágenes no llega a la primera, se vuelve a pedir", async () => {
  const { loadCreatorArt, artSrc } = await import("../public/js/creador-arte.js");
  const real = globalThis.fetch, answers = [() => Promise.reject(new Error("red")), async () => ({ ok: false, status: 502 }),
    async () => ({ ok: true, json: async () => ({ "clase/mago": "art/mago.webp" }) })];
  globalThis.fetch = () => answers.shift()();
  try {
    await loadCreatorArt();
    await loadCreatorArt();
    assert.equal(artSrc("clase", "mago"), "");
    await loadCreatorArt();
    assert.match(artSrc("clase", "mago"), /mago\.webp$/);
  } finally { globalThis.fetch = real; }
});
