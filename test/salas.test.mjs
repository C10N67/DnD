/* La cámara de la party encuadra la sala donde está la party */

import test from "node:test";
import assert from "node:assert/strict";
import { normalizeMap, normalizeChar, cellKey, edgeKey } from "../public/js/schema.js";
import { partyRoomFrame, roomsOf, visibleCells } from "../public/js/los.js";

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

test("dos habitaciones pintadas como la misma sala son una, aunque haya un muro", () => {
  const m = dos(1);
  assert.equal(roomsOf(m).list.length, 1);
  assert.deepEqual(partyRoomFrame(enA, m), { x: 2, y: 1, w: 8, h: 4 });
  const seen = visibleCells(enA, m);
  assert.ok(seen.has(cellKey(9, 4)), "desde una se ve la otra");
  assert.ok(!seen.has(cellKey(12, 2)), "fuera de la sala, el muro sigue tapando");
});

test("pintadas como salas distintas, se descubren por separado", () => {
  const m = dos(2);
  assert.equal(roomsOf(m).list.length, 2);
  assert.deepEqual(partyRoomFrame(enA, m), { x: 2, y: 1, w: 4, h: 4 });
  assert.ok(!visibleCells(enA, m).has(cellKey(9, 4)));
});

test("un hueco entre dos trozos de la misma sala tampoco la parte", () => {
  const m = normalizeMap({ id: "m", cols: 20, rows: 12, dark: true, rooms: { "2,2": 1, "3,2": 1, "8,2": 1 } });
  const seen = visibleCells(enA, m);
  assert.ok(seen.has("8,2"));
  assert.ok(!seen.has("6,2"), "lo que no se pinta no se enseña");
  assert.deepEqual(partyRoomFrame(enA, m), { x: 2, y: 2, w: 7, h: 1 });
});

test("borrar o repintar casillas rehace la sala", () => {
  const m = dos(1);
  roomsOf(m);
  m.rooms = { ...m.rooms, "9,4": 2 };
  assert.equal(roomsOf(m).list.length, 2);
});
