/* Los estilos de personaje: cada clase el suyo, la especie y la subclase lo
   matizan, y cualquier combinación sale con estilo */

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { styleOf, styleLabel, classIdOf, speciesIdOf, subclassOf, styleSheet, fxHTML, sigilHTML,
  CLASS_STYLES, SPECIES_STYLES, SUBCLASS_STYLES, CLASS_IDS, SPECIES_IDS } from "../public/js/estilos.js";
import { CLASSES, SPECIES } from "../public/js/creador-datos.js";
import { CLASS_PROGRESSION } from "../public/js/libros/jugador.js";

test("las doce clases tienen su estilo, distinto, con motivo y dos efectos o más", () => {
  assert.equal(CLASS_IDS.length, 12);
  for (const c of CLASSES) assert.ok(CLASS_STYLES[c.id], `falta el estilo de ${c.name}`);
  const sig = new Set(CLASS_IDS.map(id => { const s = CLASS_STYLES[id]; return [s.a, s.motif, s.fx.join()].join("|"); }));
  assert.equal(sig.size, 12, "dos clases comparten color, motivo y efectos");
  for (const id of CLASS_IDS) assert.ok(CLASS_STYLES[id].fx.length >= 2 && CLASS_STYLES[id].name.length === 2 && CLASS_STYLES[id].mood.length === 2, id);
  /* Puros y luminosos, y oscuros */
  for (const id of ["paladin", "clerigo"]) assert.ok(CLASS_STYLES[id].light, `${id} debería ser claro`);
  for (const id of ["picaro", "guerrero", "brujo"]) assert.ok(!CLASS_STYLES[id].light, `${id} debería ser oscuro`);
});

test("la clase se reconoce con género, en inglés y en un multiclase", () => {
  for (const c of CLASSES) assert.equal(classIdOf(c.name), c.id, c.name);
  const cases = { "Clériga": "clerigo", "Pícara": "picaro", "Guerrera": "guerrero", "Bárbara": "barbaro", "Barda": "bardo", "Bruja": "brujo",
    "Exploradora": "explorador", "Hechicera": "hechicero", "Maga": "mago", "Monja": "monje", "Paladina": "paladin",
    "Rogue": "picaro", "Fighter": "guerrero", "Warlock": "brujo", "Sorcerer": "hechicero", "Wizard": "mago", "Ranger": "explorador", "Monk": "monje",
    "Guerrero 3 / Mago 2": "guerrero", "Mago 5 / Guerrero 1": "mago", "": null, "Comerciante": null };
  for (const [t, id] of Object.entries(cases)) assert.equal(classIdOf(t), id, t);
});

test("la especie se reconoce, también semielfo antes que elfo", () => {
  for (const s of SPECIES) assert.equal(speciesIdOf(s.name), s.id, s.name);
  const cases = { "Semielfa": "semielfo", "Half-Elf": "semielfo", "Elfa": "elfo", "Drow": "elfo", "Enana": "enano", "Dwarf": "enano", "Mediana": "mediano",
    "Halfling": "mediano", "Dracónida": "draconido", "Dragonborn": "draconido", "Gnoma": "gnomo", "Semiorca": "semiorco", "Half-orc": "semiorco",
    "Orca": "orco", "Orc": "orco", "Humana": "humano", "Tiefling": "tiefling", "Aasimar": "aasimar", "Goliat": "goliat", "Goliath": "goliat", "Kenku": null };
  for (const [t, id] of Object.entries(cases)) assert.equal(speciesIdOf(t), id, t);
  for (const id of SPECIES_IDS) assert.ok(SPECIES_STYLES[id].sp && SPECIES_STYLES[id].tex, id);
});

test("todas las subclases del manual tienen su variante, en español y en inglés", () => {
  const src = readFileSync(new URL("../public/js/libros/jugador.js", import.meta.url), "utf8");
  /* Cada bloque «sub: { name: … }» va seguido de sus «others: [[…]]» */
  const blocks = [...src.matchAll(/sub: \{ name: "([^"]+)"[\s\S]*?others: \[(.*?)\]\],/g)]
    .map(m => ({ sub: m[1], others: [...m[2].matchAll(/\["([^"]+)"/g)].map(x => x[1]) }));
  const ids = Object.keys(CLASS_PROGRESSION);
  assert.equal(blocks.length, ids.length);
  ids.forEach(id => {
    const block = blocks.find(b => b.sub === CLASS_PROGRESSION[id].sub.name);
    assert.ok(block, id);
    for (const name of [block.sub, ...block.others]) {
      const v = subclassOf(id, name);
      assert.ok(v && !v.spare, `${id}: «${name}» no tiene variante`);
    }
    for (const v of SUBCLASS_STYLES[id]) {
      for (const n of v.name) assert.equal((subclassOf(id, n) || {}).key, v.key, `${id}: «${n}» no lleva a su variante`);
      assert.ok(/^#[0-9a-f]{6}$/i.test(v.b), `${id}/${v.key}: color`);
    }
  });
});

test("una subclase inventada siempre recibe la misma variante", () => {
  const a = subclassOf("brujo", "Pacto del Reloj de Arena"), b = subclassOf("brujo", "pacto del reloj de arena");
  assert.ok(a.spare && a.key === b.key);
  assert.equal(subclassOf("brujo", ""), null);
});

test("el estilo de una ficha: clases, ánimo, efectos y rótulo", () => {
  const venganza = styleOf({ kind: "pc", className: "Paladín", race: "Elfo", subclass: "Juramento de venganza" });
  assert.match(venganza.classes, /st-c-paladin/);
  assert.match(venganza.classes, /st-s-elfo/);
  assert.match(venganza.classes, /st-v-paladin-venganza/);
  assert.match(venganza.classes, /st-dark/, "la venganza oscurece al paladín");
  assert.equal(styleLabel(venganza, "es"), "Juramento de luz · Venganza · Elfo");
  assert.equal(styleLabel(venganza, "en"), "Oath of light · Vengeance · Elf");
  const devocion = styleOf({ kind: "pc", className: "Paladín", subclass: "Juramento de devoción" });
  assert.match(devocion.classes, /st-light/);
  assert.equal(styleOf({ kind: "monster", className: "Paladín" }), null, "los monstruos no llevan estilo");
  const nadie = styleOf({ kind: "pc", className: "", race: "" });
  assert.match(nadie.classes, /st-c-neutral/);
  assert.match(fxHTML(venganza), /sfx-smoke.*sfx-embers/);
  assert.match(sigilHTML(venganza, 'Un "título"'), /&quot;/);
});

test("el CSS cubre todas las clases, especies y variantes, y los motivos son SVG válidos", () => {
  const css = styleSheet();
  for (const id of [...CLASS_IDS, "neutral"]) assert.ok(css.includes(`.st-c-${id} {`), id);
  for (const id of SPECIES_IDS) assert.ok(css.includes(`.st-s-${id} {`), id);
  for (const [cls, list] of Object.entries(SUBCLASS_STYLES)) for (const v of list) assert.ok(css.includes(`.st-v-${cls}-${v.key} {`), `${cls}/${v.key}`);
  /* Cada SVG incrustado: sin atributos repetidos en una etiqueta (lo
     invalidaría y el motivo no se vería) */
  for (const m of css.matchAll(/data:image\/svg\+xml,([^")]+)/g)) {
    const svg = decodeURIComponent(m[1]);
    for (const tag of svg.matchAll(/<[a-z]+([^>]*)>/g)) {
      const names = [...tag[1].matchAll(/\s([a-z-]+)="/g)].map(x => x[1]);
      assert.equal(new Set(names).size, names.length, `atributo repetido en ${tag[0].slice(0, 80)}`);
    }
  }
});

test("cualquier combinación de clase, especie y subclase sale con estilo", () => {
  const seen = new Set();
  for (const c of CLASSES) for (const s of [...SPECIES, { name: "" }]) for (const v of [...(SUBCLASS_STYLES[c.id] || []), { name: ["", ""] }, { name: ["Inventada", "Homebrew"] }]) {
    const st = styleOf({ kind: "pc", className: c.name, race: s.name, subclass: v.name[0] });
    assert.ok(st && st.fx.length && st.classes.startsWith("st "), `${c.name}/${s.name}/${v.name[0]}`);
    seen.add(st.classes);
  }
  assert.ok(seen.size > 800, `solo ${seen.size} combinaciones distintas`);
});
