/* Las salas encuadran la cámara sin revelar nada, y las ventanas dejan ver sin dejar pasar */

import test from "node:test";
import assert from "node:assert/strict";
import { emptyDoc, normalizeMap, normalizeChar, normalizePin, cellKey, edgeKey } from "../public/js/schema.js";
import { partyRoomFrame, roomsOf, visibleCells, reachableCells, hasSight, fits } from "../public/js/los.js";
import { doorAt } from "../public/js/freewalls.js";
import { createEngine } from "../public/js/engine.js";

const rooms = {};
for (let x = 2; x < 6; x++) for (let y = 1; y < 4; y++) rooms[cellKey(x, y)] = 1;     // sala 1: 4×3
for (let x = 10; x < 12; x++) for (let y = 5; y < 10; y++) rooms[cellKey(x, y)] = 2;  // sala 2: 2×5
const map = normalizeMap({ id: "m", cols: 20, rows: 12, rooms });
const pc = (id, mx, my, extra = {}) => normalizeChar({ id, kind: "pc", mapId: "m", mx, my, hp: 10, maxHp: 10, ...extra });

test("la mayoría de la party decide la sala", () => {
  const doc = { chars: [pc("a", 3, 2), pc("b", 4, 2), pc("c", 10, 6)] };
  assert.deepEqual(partyRoomFrame(doc, map), { x: 2, y: 1, w: 4, h: 3 });
});

test("si la cámara sigue a alguien, manda su sala", () => {
  const doc = { chars: [pc("a", 3, 2), pc("b", 4, 2), pc("c", 10, 6)] };
  assert.deepEqual(partyRoomFrame(doc, map, "c"), { x: 10, y: 5, w: 2, h: 5 });
});

test("repartidos o fuera de las salas, no se encuadra nada", () => {
  assert.equal(partyRoomFrame({ chars: [pc("a", 3, 2), pc("b", 10, 6)] }, map), null);
  assert.equal(partyRoomFrame({ chars: [pc("a", 15, 2)] }, map), null);
  assert.equal(partyRoomFrame({ chars: [pc("a", 3, 2)] }, normalizeMap({ id: "m" })), null);
});

test("los caídos no cuentan para la mayoría", () => {
  const doc = { chars: [pc("a", 3, 2, { hp: 0 }), pc("b", 10, 6)] };
  assert.deepEqual(partyRoomFrame(doc, map), { x: 10, y: 5, w: 2, h: 5 });
});

/* Dos habitaciones de 4×4 pegadas, con un muro de arriba abajo entre x=5 y x=6 */
const dos = (idB, extra = {}) => {
  const r = {}, edges = {};
  for (let y = 1; y < 5; y++) {
    for (let x = 2; x < 6; x++) r[cellKey(x, y)] = 1;
    for (let x = 6; x < 10; x++) r[cellKey(x, y)] = idB;
  }
  for (let y = 0; y < 12; y++) edges[edgeKey(6, y, "v")] = "wall";
  return normalizeMap({ id: "m", cols: 20, rows: 12, dark: true, rooms: r, edges, ...extra });
};
const enA = { chars: [pc("a", 3, 2, { vision: 0, light: 1 })] };


test("un muro parte la sala aunque se pinte con el mismo número", () => {
  const m = dos(1);
  assert.equal(roomsOf(m).list.length, 2);
  assert.ok(!visibleCells(enA, m).has(cellKey(9, 4)));
});

test("la cámara encuadra todo lo pintado como una sala, a los dos lados de un muro", () => {
  const m = dos(1);
  m.edges[edgeKey(6, 2, "v")] = "door";
  assert.deepEqual(partyRoomFrame(enA, m), { x: 2, y: 1, w: 8, h: 4 });
});

test("entrar en una sala no enseña más de lo que se ve: ni la esquina de una en L", () => {
  const r = {}, edges = {};
  for (let x = 1; x < 9; x++) r[cellKey(x, 1)] = 1;      // brazo de arriba
  for (let y = 2; y < 7; y++) r[cellKey(1, y)] = 1;      // brazo que baja
  for (let x = 1; x < 9; x++) edges[edgeKey(x, 2, "h")] = x === 1 ? undefined : "wall";
  for (let y = 2; y < 7; y++) edges[edgeKey(2, y, "v")] = "wall";
  const m = normalizeMap({ id: "m", cols: 20, rows: 12, dark: true, rooms: r, edges });
  const doc = { chars: [pc("a", 7, 1, { vision: 0, light: 2 })] };
  assert.deepEqual(partyRoomFrame(doc, m), { x: 1, y: 1, w: 8, h: 6 });
  const seen = visibleCells(doc, m);
  assert.deepEqual([...seen].sort(), [...visibleCells(doc, { ...m, rooms: {} })].sort(), "pintar la sala no cambia lo que se ve");
  assert.ok(!seen.has(cellKey(1, 6)), "la otra punta de la L sigue a oscuras");
});

test("una ventana deja ver pero no deja pasar, también en diagonal y en muro libre", () => {
  const m = dos(1);
  for (let y = 0; y < 12; y++) m.edges[edgeKey(6, y, "v")] = "window";
  const doc = { chars: [pc("a", 5, 2, { vision: 0, light: 3 })] };
  assert.ok(visibleCells(doc, m).has(cellKey(6, 2)), "se ve a través");
  assert.ok(!reachableCells(m, { x: 5, y: 2 }, 30).has(cellKey(6, 2)), "no se cruza andando");
  const libre = normalizeMap({ cols: 10, rows: 10, walls: [{ type: "window", points: [[0, 5], [10, 5]] }] });
  assert.equal(hasSight(libre, 3, 3, 3, 7), true);
  assert.ok(!reachableCells(libre, { x: 3, y: 4 }, 30).has(cellKey(3, 5)));
  const diagonal = normalizeMap({ cols: 10, rows: 10, edges: { [edgeKey(3, 3, "d")]: "window" } });
  assert.equal(hasSight(diagonal, 4, 2, 2, 4), true);
  assert.ok(fits(diagonal, [], pc("a", 0, 0), 3, 3), "la casilla de la ventana en diagonal no se pisa");
});

test("la herramienta Ventana recorta una casilla de un muro libre y se puede repetir sin cambiarla", () => {
  const walls = doorAt([{ id: "a", type: "wall", points: [[2, 5], [12, 5]] }], 7, 5, 0.3, 1, "window");
  assert.equal(walls.filter(w => w.type === "window").length, 1);
  assert.equal(walls.filter(w => w.type === "wall").length, 2);
  assert.equal(doorAt(walls, 7, 5, 0.3, 1, "window"), null);
});

test("olvidar criaturas borra el recuerdo y deja las que la party tiene delante", async () => {
  const doc = emptyDoc(), m = doc.maps[0];
  Object.assign(m, { cols: 30, rows: 20, radius: 5, explored: [], remember: true });
  Object.assign(doc.session, { activeMapId: m.id, showMapToParty: true });
  const foe = (id, mx, extra = {}) => normalizeChar({ id, kind: "monster", name: id, hp: 5, maxHp: 5, mapId: m.id, mx, my: 10, ...extra });
  doc.chars = [pc("a", 10, 10, { mapId: m.id }), foe("cerca", 12),
    foe("lejos", 25, { discovered: true, lastSeen: { mapId: m.id, x: 24, y: 10, ts: 1 } })];
  const eng = createEngine({ rid: () => "v" });
  eng.doc = doc;
  await eng.run({ id: "d", name: "DM", role: "dm" }, [{ type: "foes.forget" }]);
  eng.advance();
  const [cerca, lejos] = ["cerca", "lejos"].map(id => eng.doc.chars.find(c => c.id === id));
  assert.equal(cerca.discovered, true);
  assert.deepEqual([lejos.discovered, lejos.lastSeen], [false, null]);
  await assert.rejects(async () => { const r = await eng.run({ id: "p", name: "Ana", role: "player", charId: "a" }, [{ type: "foes.forget" }]); if (r && r.error) throw new Error(r.error); }, /Solo el DM/);
});

test("restablecer la niebla olvida lo explorado, las notas y las criaturas, y se puede deshacer", async () => {
  const doc = emptyDoc(), m = doc.maps[0], seen = { mapId: m.id, x: 24, y: 10, ts: 1 };
  Object.assign(m, { cols: 30, rows: 20, radius: 5, explored: ["24,10"], remember: true, pins: [normalizePin({ id: "n1", x: 24, y: 10, discovered: true })] });
  Object.assign(doc.session, { activeMapId: m.id, showMapToParty: true });
  const foe = id => normalizeChar({ id, kind: "monster", name: id, hp: 5, maxHp: 5, mapId: m.id, mx: 25, my: 10, discovered: true, lastSeen: { ...seen } });
  doc.chars = [pc("a", 10, 10, { mapId: m.id }), foe("lejos"), foe("luchando")];
  doc.session.combat = { ...doc.session.combat, on: true, order: ["a", "luchando"], index: 0, round: 1 };
  const eng = createEngine({ rid: () => "v" }), dm = { id: "d", name: "DM", role: "dm" };
  eng.doc = doc;
  const now = () => { const mp = eng.doc.maps[0], c = id => eng.doc.chars.find(x => x.id === id); return [mp.explored.includes("24,10"), mp.pins[0].discovered, c("lejos").discovered, c("luchando").discovered]; };
  await eng.run({ id: "p", name: "Ana", role: "player", charId: "a" }, [{ type: "fog.set", mapId: m.id }]).catch(() => {});
  assert.deepEqual(now(), [true, true, true, true], "un jugador no puede");
  await eng.run(dm, [{ type: "fog.set", mapId: m.id }]);
  assert.deepEqual(now(), [false, false, false, true], "quien está en combate no se olvida");
  await eng.run(dm, [{ type: "fog.set", mapId: m.id, explored: ["24,10", "malo"], pins: ["n1"], foes: [{ id: "lejos", lastSeen: seen }] }]);
  assert.deepEqual(now(), [true, true, true, true]);
  assert.ok(!eng.doc.maps[0].explored.includes("malo"));
});
