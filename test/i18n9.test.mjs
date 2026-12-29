/* La versión en inglés: los patrones del registro, los rasgos del creador y
   los textos de los conjuros (que se cargan aparte) */

import test from "node:test";
import assert from "node:assert/strict";

globalThis.localStorage = { getItem: () => "en", setItem() {} };
globalThis.document = { documentElement: {}, body: null };
const { translateLine: tr, t, loadSpellTexts } = await import("../public/js/i18n.js");
await loadSpellTexts();
const { CONJUROS_EN } = await import("../public/js/libros/conjuros-en.js");
const { JUGADOR_EN } = await import("../public/js/libros/jugador-en.js");
const { SPELL_LIBRARY } = await import("../public/js/spells.js");

test("los patrones del registro y del creador traducen en inglés", () => {
  assert.equal(tr("Orco: salvación 12 · falla · 7 de daño trueno · queda derribado"), "Orc: save 12 · fails · 7 thunder damage · now prone");
  assert.equal(tr("Orco: 9 de daño radiante · queda cegado"), "Orc: 9 radiant damage · now blinded");
  assert.equal(tr("Aria gana 9 de vida temporal"), "Aria gains 9 temporary hit points");
  assert.equal(tr("Nv 3"), "Lv 3");
  assert.equal(tr("52 conjuros"), "52 spells");
  assert.equal(tr("CD 13 SAB"), "DC 13 WIS");
  assert.equal(tr("Furia, Defensa sin armadura"), "Rage, Unarmored Defense");
  assert.equal(tr("Destruir muertos vivientes (VD 1/2)"), "Destroy Undead (CR 1/2)");
  assert.equal(tr("Rasgo de monje de nivel 4."), "Monk feature at level 4.");
  /* Una frase normal con comas que no se traduce entera se queda como está */
  assert.equal(tr("Hola, mundo raro"), "Hola, mundo raro");
});

test("cada conjuro de la biblioteca tiene nombre y descripción en inglés", () => {
  const dict = { ...CONJUROS_EN };
  /* Estos se llaman igual en los dos idiomas */
  const en = s => t(s) !== s || dict[s] || ["Geas", "Tsunami", "Shillelagh"].includes(s);
  /* El alcance «60 pies» lo resuelve un patrón («60 ft.»), no el diccionario */
  const missing = SPELL_LIBRARY.filter(sp => !en(sp.name) || !en(sp.desc) || !en(sp.duration) || (tr(sp.range) === sp.range && !en(sp.range))).map(sp => sp.name);
  assert.deepEqual(missing, []);
  assert.equal(dict["Castigo atronador"] || t("Castigo atronador"), "Thunderous Smite");
  assert.ok(Object.keys(JUGADOR_EN).length > 250);
});

test("las criaturas del bestiario puestas en el mapa, con su número, y el globo", () => {
  assert.equal(tr("Hongo chillón"), t("Hongo chillón"));
  assert.notEqual(t("Hongo chillón"), "Hongo chillón");
  assert.equal(tr("Hongo chillón 2"), `${t("Hongo chillón")} 2`);
  assert.equal(tr("Dejar de apuntarle"), "Stop targeting");
  assert.equal(tr("Atacar con Hongo chillón 2"), `Attack with ${t("Hongo chillón")} 2`);
  /* Un personaje con número que no es del bestiario se queda igual */
  assert.equal(tr("Aria 2"), "Aria 2");
});

test("el registro traduce también el nombre de la criatura", () => {
  const shr = t("Hongo chillón");
  assert.equal(tr("Hongo chillón 2: salvación 12 · falla · 7 de daño trueno"), `${shr} 2: save 12 · fails · 7 thunder damage`);
  assert.equal(tr("Turno de Hongo chillón 2"), `${shr} 2's turn`);
});

test("alcance y efectos se leen en inglés, y no estropean lo de antes", () => {
  const cases = {
    "Bastón no llega a Goblin 2: está a 25 pies y alcanza 5": /can't reach Goblin 2: it is 25 feet away and the range is 5/,
    "Orco 1: queda envenenado (1 turno) y derribado": /^Orc 1: now poisoned \(1 turn\) and prone$/,
    "Orco: es inmune a envenenado · es demasiado grande para quedar derribado": /^Orc: is immune to poisoned · is too big to be prone$/,
    "Orco: salvación 5 (falla) · recibe 12 de daño · queda paralizado (10 turnos)": /^Orc: save 5 \(fails\) · takes 12 damage · now paralysed \(10 turns\)$/,
    "Orco: salvación de Sabiduría 15 · la supera y deja de estar encantado, incapacitado": /^Orc: Wisdom save 15 · succeeds and is no longer charmed, incapacitated$/,
    "Orco: salvación de Constitución 3 · falla y sigue en llamas": /^Orc: Constitution save 3 · fails and is still burning$/,
    "Orco recibe daño y deja de estar encantado": /^Orc takes damage and is no longer charmed$/,
    "Orco deja de estar apresado": /^Orc is no longer restrained$/,
    "Cael deja de concentrarse en Dormir": /^Cael stops concentrating on Sleep$/,
    "Orco sufre 7 de veneno por estar envenenado y cae": /^Orc takes 7 poison damage from being poisoned and goes down$/,
    "Orco: se le pasa envenenado, cegado": /wears? off/,
    "Goblin 2: salvación 5 · falla · queda incapacitado (1 turno)": /^Goblin 2: save 5 · fails · now incapacitated \(1 turn\)$/,
    "Mordisco: salvación de Constitución CD 13 para Cael": /Constitution save DC 13 for Cael$/,
    "Le queda: 9 turnos.": /^Time left: 9 turns\.$/
  };
  for (const [es, en] of Object.entries(cases)) assert.match(tr(es), en, es);
});

test("los avisos con nombre van antes que los patrones genéricos que los pisaban", () => {
  assert.equal(tr("Ficha de Aria guardada en tus descargas"), "Aria's sheet saved to your downloads");
  assert.equal(tr("Prueba de Fuerza"), "Strength check");
  assert.equal(tr("Prueba de Aria"), "Aria's ability check");
  assert.equal(tr("Aria recupera 5 de vida (dado de golpe)"), "Aria regains 5 hit points (Hit Die)");
  /* Acaba en número, como «Goblin 2», pero es una lista de efectos */
  assert.equal(tr("Guía, Agotamiento 6"), "Guidance, Exhaustion 6");
});
