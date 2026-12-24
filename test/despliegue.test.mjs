import test from "node:test";
import assert from "node:assert/strict";
import { undeployed, dropCell } from "../public/js/despliegue.js";

test("sin desplegar: los personajes que no están en este mapa y las criaturas que no están en ninguno", () => {
  const chars = [
    { id: "lobo", kind: "monster", mx: null, hp: 5 }, { id: "caido", kind: "monster", mx: null, hp: 0 },
    { id: "preparado", kind: "monster", mapId: "b", mx: 1, hp: 5 }, { id: "puesta", kind: "pc", mapId: "a", mx: 0, hp: 5 },
    { id: "lejos", kind: "pc", mapId: "b", mx: 2, hp: 5 }, { id: "nueva", kind: "pc", mx: null, hp: 0 }
  ];
  assert.deepEqual(undeployed(chars, "a").map(c => c.id), ["lejos", "nueva", "lobo"]);
  assert.deepEqual(undeployed(undefined, "a"), []);
});

test("al soltar, la ficha queda centrada en el puntero y nunca se sale del mapa", () => {
  assert.deepEqual(dropCell(3.9, 2.1, 1, 10, 8), { x: 3, y: 2 });
  assert.deepEqual(dropCell(3.9, 2.1, 2, 10, 8), { x: 3, y: 1 });
  assert.equal(dropCell(-0.1, 2, 1, 10, 8), null);
  assert.equal(dropCell(9.9, 2, 2, 10, 8), null);
});
