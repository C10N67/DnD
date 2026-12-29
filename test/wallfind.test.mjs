/* Pruebas de la propuesta de muros. traceWalls se prueba con manchas hechas a
   mano (lo que diría una red perfecta); la red de verdad, con un plano
   sencillo dibujado aquí.

   npm test (desde la raíz del repositorio) */

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readModel } from "../public/js/mapnet.js";
import { readWalls, traceWalls } from "../public/js/wallfind.js";

/* Un tablero de cols × rows con segmentos [x1, y1, x2, y2, clase] en casillas */
function field(cols, rows, segments) {
  const w = (cols + 2) * 8, h = (rows + 2) * 8, n = w * h, p = new Float32Array(4 * n);
  p.fill(0.97, 0, n);
  for (const [x1, y1, x2, y2, kind = 1] of segments) {
    const steps = Math.ceil(Math.hypot(x2 - x1, y2 - y1) * 16);
    for (let s = 0; s <= steps; s++) {
      const X = Math.floor((x1 + (x2 - x1) * s / steps + 1) * 8), Y = Math.floor((y1 + (y2 - y1) * s / steps + 1) * 8);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const i = (Y + dy) * w + X + dx;
        for (let c = 0; c < 4; c++) p[c * n + i] = c === kind ? 0.94 : 0.02;
      }
    }
  }
  return { p, w, h, cols, rows };
}
const room = [[2, 2, 10, 2], [10, 2, 10, 8], [2, 8, 10, 8], [2, 2, 2, 8]];

test("una sala sobre la cuadrícula sale entera en bordes de casilla, con su tabique y su puerta", () => {
  const { edges, walls } = traceWalls(field(14, 10, [...room, [6, 2, 6, 4], [6, 4, 6, 5, 2], [6, 5, 6, 8]]));
  const want = {};
  for (let x = 2; x < 10; x++) want[`${x},2,h`] = want[`${x},8,h`] = "wall";
  for (let y = 2; y < 8; y++) { want[`2,${y},v`] = want[`10,${y},v`] = "wall"; want[`6,${y},v`] = y === 4 ? "door" : "wall"; }
  assert.deepEqual(edges, want);
  assert.deepEqual(walls, []);
});

test("una torre redonda queda como muro libre cerrado, no como un cuadrado", () => {
  const pts = Array.from({ length: 49 }, (_, i) => [7 + 4 * Math.cos(i * Math.PI / 24), 5 + 4 * Math.sin(i * Math.PI / 24)]);
  const { edges, walls } = traceWalls(field(14, 10, pts.slice(1).map((q, i) => [...pts[i], ...q])));
  assert.deepEqual(edges, {});
  assert.equal(walls.length, 1);
  assert.deepEqual(walls[0].points[0], walls[0].points.at(-1));
  for (const [x, y] of walls[0].points) assert.ok(Math.abs(Math.hypot(x - 7, y - 5) - 4) < 0.25);
});

test("una rendija se cierra; el hueco de una puerta sin hoja, no", () => {
  const top = gap => traceWalls(field(14, 10, [[2, 2, 5, 2], [5 + gap, 2, 10, 2], ...room.slice(1)])).edges;
  assert.equal(top(0.4)["5,2,h"], "wall");
  assert.equal(top(1)["5,2,h"], undefined);
});

test("de principio a fin: un plano dibujado, con la red de verdad", () => {
  const file = readFileSync(new URL("../public/modelos/muros.bin", import.meta.url));
  const model = readModel(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
  const cols = 14, rows = 10, cell = 40, W = cols * cell, H = rows * cell, data = new Uint8ClampedArray(W * H * 3).fill(40);
  const paint = (x1, y1, x2, y2, c) => { for (let y = y1 * cell | 0; y < y2 * cell; y++) for (let x = x1 * cell | 0; x < x2 * cell; x++) data.fill(c, (y * W + x) * 3, (y * W + x) * 3 + 3); };
  paint(2, 2, 12, 8, 215);
  const t = 0.1, truth = new Set();
  for (const y of [2, 8]) { paint(2 - t, y - t, 12 + t, y + t, 10); for (let x = 2; x < 12; x++) truth.add(`${x},${y},h`); }
  for (const x of [2, 7, 12]) { paint(x - t, 2 - t, x + t, 8 + t, 10); for (let y = 2; y < 8; y++) truth.add(`${x},${y},v`); }
  const got = traceWalls(readWalls(model, data, W, H, { x: 0, y: 0, w: cell, h: cell, cols, rows }, 3)).edges;
  const hits = Object.keys(got).filter(k => truth.has(k)).length;
  assert.ok(hits >= truth.size * 0.95, `${hits} de ${truth.size}`);
  assert.ok(Object.keys(got).length - hits <= 2, `sobran ${Object.keys(got).length - hits}`);
});
