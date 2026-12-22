/* Auto-apuntado en combate: el que tiene el turno apunta al rival vivo más
   cercano, se recalcula en cada difusión, un PJ solo apunta a lo que la
   party ve y lo que se marca a mano manda sobre lo automático. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine } from "../public/js/engine.js";
import { mergeSync } from "../public/js/sync.js";
import { emptyDoc, normalizeChar } from "../public/js/schema.js";

let n = 0;
const rid = () => "aa" + (n++);
const dm = { id: "c-dm", name: "DM", role: "dm", charId: null };
const player = { id: "c-p", name: "Ana", role: "player", charId: "pc1" };

/* Mapa sin muros de 30x20 con radio de visión 5 desde (5,10):
   g-cerca a 3 casillas, g-lejos a 6 (en la penumbra, fuera de la vista). */
function fight({ order = ["pc1", "g-cerca", "g-lejos"], index = 0 } = {}) {
  const doc = emptyDoc();
  const map = doc.maps[0];
  Object.assign(map, { cols: 30, rows: 20, radius: 5, explored: [] });
  doc.session.showMapToParty = true;
  const pc = (id, name, x, y) => normalizeChar({ id, kind: "pc", name, hp: 10, maxHp: 10, vision: 0, light: 0, mapId: map.id, mx: x, my: y });
  const mon = (id, name, x, y) => normalizeChar({ id, kind: "monster", name, hp: 7, maxHp: 7, hidden: false, mapId: map.id, mx: x, my: y });
  doc.chars = [
    pc("pc1", "Ana", 5, 10),
    pc("pc2", "Bru", 5, 13),
    mon("g-cerca", "Goblin cerca", 8, 10),
    mon("g-lejos", "Goblin lejos", 11, 10)
  ];
  doc.session.combat = { on: true, round: 1, index, order };
  const eng = createEngine({ rid });
  eng.doc = doc;
  return eng;
}
const autoOf = eng => (eng.doc.session.aims || []).filter(a => a.src === "auto");

test("el que tiene el turno apunta al rival más cercano", () => {
  const eng = fight();
  eng.advance();
  assert.deepEqual(autoOf(eng).map(a => [a.from, a.to]), [["pc1", "g-cerca"]]);
});

test("al mover las fichas cambia el objetivo", async () => {
  const eng = fight();
  eng.advance();
  /* El lejano se pone pegado y el cercano se aleja */
  await eng.run(dm, [{ type: "token.move", id: "g-lejos", x: 6, y: 10 }, { type: "token.move", id: "g-cerca", x: 9, y: 12 }]);
  eng.advance();
  assert.deepEqual(autoOf(eng).map(a => a.to), ["g-lejos"]);
});

test("no apunta a caídos ni a ocultos", async () => {
  const eng = fight();
  eng.doc.chars.find(c => c.id === "g-cerca").hp = 0;
  eng.advance();
  assert.equal(autoOf(eng).length, 0, "el único vivo está fuera de la vista");
  eng.doc.chars.find(c => c.id === "g-lejos").mx = 7;
  eng.doc.chars.find(c => c.id === "g-lejos").hidden = true;
  eng.advance();
  assert.equal(autoOf(eng).length, 0, "un monstruo oculto no se señala");
});

test("un PJ no apunta a lo que la party no ve, un monstruo sí", async () => {
  const eng = fight({ order: ["pc1", "g-lejos"] });
  eng.doc.chars = eng.doc.chars.filter(c => c.id !== "g-cerca");
  eng.advance();
  assert.equal(autoOf(eng).length, 0, "g-lejos queda fuera del radio de la party");

  await eng.run(dm, [{ type: "combat.step", dir: 1 }]);
  eng.advance();
  assert.deepEqual(autoOf(eng).map(a => [a.from, a.to]), [["g-lejos", "pc1"]], "el monstruo no depende de la vista de la party");

  /* Lo que viaja a la party no destapa una flecha hacia algo que no ve */
  const { doc } = mergeSync(null, eng.syncFor(player, {}));
  assert.ok(!(doc.session.aims || []).some(a => a.from === "g-lejos"), "la party no ve al que apunta");
});

test("con revealAll el PJ apunta aunque la party no lo vea", () => {
  const eng = fight({ order: ["pc1", "g-lejos"] });
  eng.doc.chars = eng.doc.chars.filter(c => c.id !== "g-cerca");
  eng.doc.session.revealAll = true;
  eng.advance();
  assert.deepEqual(autoOf(eng).map(a => a.to), ["g-lejos"]);
});

test("lo marcado a mano manda y no pasa al siguiente turno", async () => {
  const eng = fight();
  eng.advance();
  await eng.run(dm, [{ type: "aim.set", from: "pc1", to: "g-lejos", src: "pick" }]);
  eng.advance();
  const aims = eng.doc.session.aims;
  assert.equal(autoOf(eng).length, 0, "sin flecha automática mientras haya una marcada");
  assert.deepEqual(aims.map(a => [a.from, a.to, a.src]), [["pc1", "g-lejos", "pick"]]);

  await eng.run(dm, [{ type: "combat.step", dir: 1 }]);
  eng.advance();
  const next = eng.doc.session.aims;
  assert.ok(!next.some(a => a.src === "pick"), "la marca del DM se queda en su turno");
  assert.deepEqual(autoOf(eng).map(a => [a.from, a.to]), [["g-cerca", "pc1"]], "el goblin apunta al PJ más cercano");
});

test("la ventana de ataque del jugador también manda", async () => {
  const eng = fight();
  eng.advance();
  await eng.run(player, [{ type: "aim.set", from: "pc1", to: "g-lejos" }]);
  eng.advance();
  assert.equal(autoOf(eng).length, 0);
  await eng.run(player, [{ type: "aim.set", from: "pc1", to: [] }]);
  eng.advance();
  assert.deepEqual(autoOf(eng).map(a => a.to), ["g-cerca"], "al cerrar la ventana vuelve la automática");
});

test("fuera de combate no hay flecha automática", async () => {
  const eng = fight();
  eng.advance();
  assert.equal(autoOf(eng).length, 1);
  eng.doc.session.combat = { ...eng.doc.session.combat, on: false };
  eng.advance();
  assert.equal(autoOf(eng).length, 0);
});
