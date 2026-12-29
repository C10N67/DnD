/* Creador de personajes: de las elecciones a una ficha correcta */

import test from "node:test";
import assert from "node:assert/strict";
import { CLASSES, SPECIES, POINT_COST, POINTS, STANDARD_ARRAY, buildCharacter, finalScores } from "../public/js/creador-datos.js";
import { SPELL_LIBRARY } from "../public/js/spells.js";
import { SKILLS, normalizeChar } from "../public/js/schema.js";

const base = { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 };
const make = (classId, speciesId, extra = {}) => buildCharacter({ name: "X", classId, speciesId, bgId: "soldado", base, ...extra });

test("vida y CA de nivel 1 según clase, especie y equipo", () => {
  /* El soldado da +2 y +1 a lo que más usa la clase entre FUE, DES y CON */
  const casos = [
    ["guerrero", "enano", 12, 17],     // d10 + CON 1 + enano 1 · malla 16 + Defensa 1
    ["picaro", "elfo", 10, 14],        // d8 + CON 2 · cuero 11 + DES 3
    ["mago", "gnomo", 8, 12],          // d6 + CON 2 · 10 + DES 2
    ["monje", "humano", 10, 13],       // d8 + CON 2 · 10 + DES 3 + SAB 0
    ["barbaro", "semiorco", 14, 14],   // d12 + CON 2 · 10 + DES 2 + CON 2
    ["hechicero", "draconido", 8, 12], // d6 + CON 2 · 10 + DES 2: el linaje dracónico llega a nivel 3
    ["clerigo", "mediano", 10, 17]     // d8 + CON 2 · camisa de malla 13 + DES (máx. 2) + escudo 2
  ];
  for (const [c, s, hp, ac] of casos) {
    const ch = make(c, s);
    assert.equal(ch.hp, hp, `${c} ${s}: vida`);
    assert.equal(ch.ac, ac, `${c} ${s}: CA`);
  }
});

test("los ataques usan FUE, DES o la mejor de las dos si el arma es sutil", () => {
  const ch = make("picaro", "elfo");          // FUE 15 (+2), DES 16 (+3)
  const by = Object.fromEntries(ch.attacks.map(a => [a.name, a]));
  assert.equal(by["Espada corta"].atk, 5);
  assert.equal(by["Espada corta"].damage, "1d6+3");
  assert.equal(by["Arco corto"].atk, 5);
  const g = make("guerrero", "humano", { kit: "ligero", opts: { estilo: ["tiro"] } });      // FUE 17 (+3), DES 15 (+2)
  assert.equal(g.attacks.find(a => a.name === "Cimitarra").damage, "1d6+3");
  assert.equal(g.attacks.find(a => a.name === "Arco largo").atk, 2 + 2 + 2, "DES, competencia y Tiro con arco");
});

test("el trasfondo sube las características: las que convienen a la clase o las que se elijan", () => {
  const auto = finalScores({ classId: "picaro", speciesId: "humano", bgId: "soldado", base });
  assert.deepEqual([auto.str, auto.dex, auto.con], [15, 16, 14]);
  const own = finalScores({ classId: "picaro", speciesId: "humano", bgId: "soldado", base, boost: ["str", "dex", "con"] });
  assert.deepEqual([own.str, own.dex, own.con, own.cha], [16, 15, 14, 8]);
});

test("la ficha sale completa: competencias, equipo, rasgos, recursos y conjuros", () => {
  const ch = normalizeChar(make("bardo", "tiefling", { skills: ["interpretacion", "persuasion", "enganio"], spells: ["burla-danina", "dormir"] }));
  assert.deepEqual(ch.saves, ["dex", "cha"]);
  assert.ok(ch.skills.includes("interpretacion") && ch.skills.includes("atletismo"));   // atletismo: soldado
  assert.ok(ch.items.some(i => i.name === "Armadura de cuero" && i.equipped));
  assert.deepEqual(ch.features.map(f => f.source).filter((v, i, a) => a.indexOf(v) === i), ["Clase", "Especie", "Trasfondo", "Dote"]);
  assert.equal(ch.resources[0].name, "Inspiración bárdica");
  assert.equal(ch.resources[0].max, 1);                  // CAR 8, pero al menos 1
  assert.deepEqual(ch.spellbook.map(s => s.name), ["Burla dañina", "Dormir", "Taumaturgia", "Descarga de fuego"]);
  assert.equal(ch.castAbility, "cha");
  assert.equal(ch.slots[0], 2);
  assert.equal(ch.vision, 12);
});

test("los datos son coherentes con el resto de la aplicación", () => {
  const skills = new Set(SKILLS.map(s => s[0])), spells = new Set(SPELL_LIBRARY.map(s => s.id));
  for (const c of CLASSES) {
    for (const k of c.from) assert.ok(skills.has(k), `${c.id}: habilidad ${k}`);
    for (const s of c.spells || []) assert.ok(spells.has(s), `${c.id}: conjuro ${s}`);
    assert.ok(c.from.length >= c.choose, `${c.id}: hay donde elegir`);
  }
  for (const s of SPECIES) for (const k of s.skills || []) assert.ok(skills.has(k), `${s.id}: habilidad ${k}`);
  assert.deepEqual(STANDARD_ARRAY, [15, 14, 13, 12, 10, 8]);
  assert.equal(POINT_COST[15] * 3 + POINT_COST[8] * 3, POINTS);      // tres 15 y tres 8 gastan justo los 27
});

/* ---------- Personajes de nivel alto ---------- */
import { slotsFor, spellPicks, spellOptions, spellFits, fillSpells, relevelSpells, fixedSpells, asiLevels, subclassOf, classFeaturesUpTo, maxSpellLevel } from "../public/js/creador-datos.js";
const base15 = { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 };

test("nivel alto: vida media por nivel, competencia, dados de golpe y espacios", () => {
  const ch = buildCharacter({ classId: "guerrero", speciesId: "humano", bgId: "soldado", level: 9, base: base15, boost: ["str", "str", "con"], asi: [["str", "con"], ["con", "dex"], ["str", "con"]] });
  assert.equal(ch.level, 9);
  assert.equal(ch.proficiency, 4);
  assert.equal(ch.hitDice, "9d10");
  /* FUE 15 +2 del trasfondo +1 +1; CON 13 +1 +1 +1 +1 = 17 (+3) */
  assert.equal(ch.str, 19);
  assert.equal(ch.con, 17);
  assert.equal(ch.maxHp, 10 + 3 + 8 * (6 + 3));
  assert.deepEqual(asiLevels(CLASSES.find(c => c.id === "guerrero"), 9), [4, 6, 8], "el guerrero tiene mejoras de más");
  assert.equal(ch.subclass, "Campeón");
  assert.ok(ch.features.some(f => f.name === "Crítico mejorado"));
  assert.equal(ch.attacks.find(a => a.name === "Espadón").atk, 4 + 4, "FUE +4 y la competencia de su nivel, +4");
});

test("las tablas de espacios: completo, medio lanzador y pacto del brujo", () => {
  const C = id => CLASSES.find(c => c.id === id);
  assert.deepEqual(slotsFor(C("mago"), 20), [4, 3, 3, 3, 3, 2, 2, 1, 1]);
  assert.deepEqual(slotsFor(C("paladin"), 1), [2, 0, 0, 0, 0, 0, 0, 0, 0], "en 2024 el paladín lanza desde nivel 1");
  assert.deepEqual(slotsFor(C("paladin"), 9), [4, 3, 2, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(slotsFor(C("brujo"), 11), [0, 0, 0, 0, 3, 0, 0, 0, 0]);
  assert.deepEqual(slotsFor(C("picaro"), 20), [0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.equal(maxSpellLevel(C("mago"), 5), 3);
  assert.equal(spellPicks(C("mago"), 1), 3 + 4);
  assert.equal(spellPicks(C("mago"), 10), 5 + 15);
  assert.ok(spellOptions(C("mago"), 9).some(s => s.level === 5), "a nivel 9 ya elige de nivel 5");
  assert.ok(spellOptions(C("mago"), 1).every(s => s.level <= 1));
});

test("la mejora no pasa de 20 y los rasgos no se repiten", () => {
  const ch = buildCharacter({ classId: "mago", speciesId: "elfo", bgId: "sabio", level: 20, base: { str: 8, dex: 14, con: 13, int: 15, wis: 12, cha: 10 },
    asi: Array.from({ length: 5 }, () => ["int", "int"]) });
  assert.equal(ch.int, 20);
  const names = ch.features.filter(f => f.source === "Clase").map(f => f.name);
  assert.equal(new Set(names).size, names.length);
  const mago = CLASSES.find(c => c.id === "mago");
  const last = subclassOf(mago).features.at(-1)[1];
  assert.ok(classFeaturesUpTo(mago, 20).some(f => f.name === last), "trae los rasgos de la subclase hasta su nivel");
  assert.ok(!classFeaturesUpTo(mago, 20, { subclass: "Adivino" }).some(f => f.name === last), "una subclase escrita a mano va sin ellos");
});

test("nivel 1 sigue igual que antes", () => {
  const ch = buildCharacter({ classId: "mago", speciesId: "humano", bgId: "sabio", base: base15 });
  assert.equal(ch.level, 1);
  assert.equal(ch.proficiency, 2);
  assert.equal(ch.subclass, "");
  assert.deepEqual(ch.slots, [2, 0, 0, 0, 0, 0, 0, 0, 0]);
});

test("las elecciones de clase cambian la ficha y salen con su nombre", () => {
  const cle = opts => make("clerigo", "humano", { opts });
  const pro = cle({ orden: ["protector"] }), tau = cle({ orden: ["taumaturgo"] });
  assert.ok(pro.armorTraining.includes("heavy") && !tau.armorTraining.includes("heavy"));
  assert.ok(tau.features.some(f => f.name === "Orden divina: Taumaturgo"));
  const C = CLASSES.find(c => c.id === "clerigo");
  assert.equal(spellPicks(C, 1, { orden: ["taumaturgo"] }), spellPicks(C, 1, { orden: ["protector"] }) + 1);
  /* Algo que no está en la lista no cuela: vuelve la recomendada */
  assert.deepEqual(cle({ orden: ["nada"] }).features, cle({}).features);
});

test("lo que llega al subir de nivel llega a la ficha", () => {
  const at = (c, s, level, extra) => make(c, s, { level, ...extra });
  assert.equal(at("monje", "elfo", 6, { opts: { "linaje-elfico": ["bosques"] } }).speed, 35 + 15);
  assert.equal(at("monje", "humano", 14).saves.length, 6);
  assert.equal(at("barbaro", "humano", 20).str, 17 + 4);
  assert.equal(at("hechicero", "humano", 3).maxHp - at("hechicero", "humano", 3, { subclass: "Magia salvaje" }).maxHp, 3);
  assert.equal(at("hechicero", "humano", 6, { opts: { afinidad: ["frio"] } }).resistances, "frío");
  assert.ok(!at("mago", "draconido", 4).features.some(f => f.name === "Vuelo dracónico"));
  assert.ok(at("mago", "draconido", 5).features.some(f => f.name === "Vuelo dracónico"));
  assert.equal(at("picaro", "humano", 6, { skills: ["sigilo", "acrobacias", "enganio", "percepcion"] }).expertise.length, 4);
});

test("Iniciado en la magia da sus dos trucos y su conjuro, también a quien no lanza", () => {
  const feat = "Iniciado en la magia (mago)";
  const of = magic => buildCharacter({ name: "X", classId: "guerrero", speciesId: "orco", bgId: "sabio", level: 1, base: { int: 14 }, skills: [], magic });
  const names = c => c.spellbook.map(s => s.name);
  assert.equal(names(of()).length, 3);
  const c = of({ [feat]: ["luz", "luz", "curar-heridas"] });       // repetido y de otra lista: se cambian
  assert.equal(new Set(names(c)).size, 3);
  assert.ok(names(c).includes("Luz") && !names(c).includes("Curar heridas"));
  assert.equal(c.castAbility, "int");
  assert.ok(c.resources.some(r => r.name === feat && r.max === 1));
});

test("los conjuros siempre preparados van aparte del cupo, y cada cupo se respeta", () => {
  const C = id => CLASSES.find(c => c.id === id);
  const fixed = fixedSpells(C("clerigo"), SPECIES.find(s => s.id === "tiefling"), 5);
  assert.ok(fixed.includes("taumaturgia") && fixed.length > 5);
  const list = fillSpells(C("clerigo"), 5, { fixed });
  assert.equal(list.length, spellPicks(C("clerigo"), 5));
  assert.ok(!list.some(id => fixed.includes(id)));
  /* El brujo de nivel 17: un arcanum de cada nivel del 6 al 9 y ninguno más */
  const levels = fillSpells(C("brujo"), 17).map(id => SPELL_LIBRARY.find(s => s.id === id).level).filter(l => l > 5);
  assert.deepEqual(levels.sort(), [6, 7, 8, 9]);
  const lv6 = spellOptions(C("brujo"), 17).filter(s => s.level === 6);
  assert.ok(!spellFits(C("brujo"), 17, [lv6[0].id], lv6[1]));
});

test("al subir de nivel, los conjuros que estaban completos siguen completos y se conserva lo elegido", () => {
  for (const c of CLASSES.filter(x => x.caster)) {
    const mine = fillSpells(c, 1, { rest: l => [...l].reverse() });
    const up = relevelSpells(c, mine, 1, 5);
    assert.equal(up.length, spellPicks(c, 5), c.id);
    assert.ok(mine.every(id => up.includes(id)), c.id);
    assert.equal(relevelSpells(c, up, 5, 1).length, spellPicks(c, 1), c.id);
  }
  /* A medio elegir no se añade nada */
  const mago = CLASSES.find(c => c.id === "mago"), one = fillSpells(mago, 1).slice(0, 1);
  assert.deepEqual(relevelSpells(mago, one, 1, 5), one);
});
