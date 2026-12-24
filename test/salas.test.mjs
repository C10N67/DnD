/* La cámara de la party encuadra la sala donde está la party */

import test from "node:test";
import assert from "node:assert/strict";
import { normalizeMap, normalizeChar, cellKey, edgeKey } from "../public/js/schema.js";
import { partyRoomFrame, roomsOf, visibleCells, nextRoomId, foesInSight } from "../public/js/los.js";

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

test("la cámara encuadra todo lo pintado como una sala sin revelar lo que tapan los muros", () => {
  const m = dos(1);
  m.edges[edgeKey(6, 2, "v")] = "door";
  assert.deepEqual(partyRoomFrame(enA, m), { x: 2, y: 1, w: 8, h: 4 });
  const seen = visibleCells(enA, m);
  assert.ok(seen.has(cellKey(2, 4)), "su lado se ve entero");
  assert.ok(![...seen].some(k => Number(k.split(",")[0]) >= 6), "del otro, ni una casilla");
});

test("lo que hay tras una puerta cerrada no se ve hasta que el DM une la sala", () => {
  const m = dos(1);
  m.edges[edgeKey(6, 2, "v")] = "door";
  const foe = normalizeChar({ id: "z", kind: "monster", mapId: "m", mx: 8, my: 2, hp: 5, maxHp: 5 });
  const doc = { chars: [...enA.chars, foe], maps: [m], session: { activeMapId: "m", showMapToParty: true, revealAll: false } };
  assert.equal(foesInSight(doc).size, 0);
  m.joined = [1];
  assert.deepEqual([...foesInSight(doc)], ["z"]);
});

test("una sala unida es una sola, aunque la crucen muros", () => {
  const m = dos(1, { joined: [1] });
  assert.equal(roomsOf(m).list.length, 1);
  assert.deepEqual(partyRoomFrame(enA, m), { x: 2, y: 1, w: 8, h: 4 });
  const seen = visibleCells(enA, m);
  assert.ok(seen.has(cellKey(9, 4)), "desde una se ve la otra");
  assert.ok(!seen.has(cellKey(12, 2)), "fuera de la sala, el muro sigue tapando");
});

test("unir una sala no une las demás", () => {
  const m = dos(2, { joined: [1] });
  assert.equal(roomsOf(m).list.length, 2);
  assert.ok(!visibleCells(enA, m).has(cellKey(9, 4)));
});

test("unir y separar rehace la sala sin tocar lo pintado", () => {
  const m = dos(1);
  assert.equal(roomsOf(m).list.length, 2);
  m.joined = [1];
  assert.equal(roomsOf(m).list.length, 1);
  m.joined = [];
  assert.equal(roomsOf(m).list.length, 2);
});

test("los números de salas unidas se limpian, y una sala nueva no hereda la unión", () => {
  assert.deepEqual(normalizeMap({ id: "m" }).joined, []);
  assert.deepEqual(normalizeMap({ id: "m", joined: [3, 3, "x", -1, 2.5, 7] }).joined, [3, 7]);
  assert.equal(nextRoomId(normalizeMap({ id: "m", rooms: { "1,1": 2 }, joined: [5] })), 6);
});
