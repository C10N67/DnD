/* La mesa del DM saca de la pantalla justo a los enemigos que ven los jugadores */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine } from "../public/js/engine.js";
import { mergeSync } from "../public/js/sync.js";
import { emptyDoc, normalizeChar, edgeKey } from "../public/js/schema.js";
import { foesInSight } from "../public/js/los.js";

let n = 0;
const player = { id: "c-p", name: "Ana", role: "player", charId: "pc1" };
const dm = { id: "c-dm", name: "DM", role: "dm", charId: null };

function table(x, extra = {}) {
  const doc = emptyDoc(), map = doc.maps[0];
  Object.assign(map, { cols: 30, rows: 20, radius: 5, explored: [], remember: true });
  doc.session.activeMapId = map.id;
  doc.session.showMapToParty = true;
  doc.chars = [
    normalizeChar({ id: "pc1", kind: "pc", name: "Ana", hp: 10, maxHp: 10, vision: 0, light: 0, mapId: map.id, mx: 10, my: 10 }),
    normalizeChar({ id: "mon1", kind: "monster", name: "Goblin", hp: 7, maxHp: 7, hidden: false, mapId: map.id, mx: x, my: 10, ...extra })
  ];
  const eng = createEngine({ rid: () => "v" + (n++) });
  eng.doc = doc;
  return eng;
}
/* Lo que ve de verdad el jugador: los recordados no cuentan */
const shown = eng => mergeSync(null, eng.syncFor(player, {})).doc.chars.filter(c => c.kind === "monster" && c.mx !== null && !c.memory).map(c => c.id);
const same = (eng, want) => {
  assert.deepEqual([...foesInSight(eng.doc)], want);
  assert.deepEqual(shown(eng), want, "coincide con lo que recibe el jugador");
};

test("cerca se ve; lejos, en penumbra u oculto, no", () => {
  same(table(12), ["mon1"]);
  same(table(16), []);
  same(table(25), []);
  same(table(12, { hidden: true }), []);
  same(table(12, { mx: null, my: null }), []);
});

test("un muro lo tapa", () => {
  const eng = table(13);
  for (let y = 0; y < 20; y++) eng.doc.maps[0].edges[edgeKey(12, y, "v")] = "wall";
  same(eng, []);
});

test("sin mapa para la party no sale nadie, y revelado salen todos", () => {
  const off = table(12); off.doc.session.showMapToParty = false; same(off, []);
  const all = table(25); all.doc.session.revealAll = true; same(all, ["mon1"]);
});

test("al moverse sale y vuelve", async () => {
  const eng = table(25);
  const go = async x => { await eng.run(dm, [{ type: "token.move", id: "mon1", x, y: 10 }]); eng.advance(); };
  same(eng, []);
  await go(12); same(eng, ["mon1"]);
  await go(25); same(eng, []);
});
