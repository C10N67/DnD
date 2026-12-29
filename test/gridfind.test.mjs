/* Pruebas de la cuadrícula de un plano, con el modelo de verdad y planos
   dibujados aquí: suelo de color, muros en las líneas y, según el caso,
   cuadrícula pintada.

   npm test (desde la raíz del repositorio) */

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readModel } from "../public/js/mapnet.js";
import { findGrid, gridFromBox, fitCount, namedSize } from "../public/js/gridfind.js";

const file = readFileSync(new URL("../public/modelos/muros.bin", import.meta.url));
const model = readModel(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));

/* Salas y pasillos de una casilla en un tablero de cols × rows; ox, oy: dónde
   cae la primera línea en la imagen */
function plan({ W, H, cell, ox = 0, oy = 0, grid = true, seed = 7 }) {
  let r = seed;
  const rand = () => (r = (r * 16807) % 2147483647) / 2147483647, data = new Uint8ClampedArray(W * H * 3);
  const floor = (x, y) => (x >= 2 && x < 9 && y >= 2 && y < 7) || (x >= 14 && x < 21 && y >= 3 && y < 12) || (x >= 3 && x < 8 && y >= 10 && y < 15)
    || (y === 4 && x >= 9 && x < 14) || (x === 5 && y >= 7 && y < 10) || (y === 11 && x >= 8 && x < 14);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = (x + 0.5 - ox) / cell, v = (y + 0.5 - oy) / cell, cx = Math.floor(u), cy = Math.floor(v), fu = (u - cx) * cell, fv = (v - cy) * cell, on = floor(cx, cy);
    const wall = [[-3, 0], [3, 0], [0, -3], [0, 3]].some(([a, b]) => floor(Math.floor(u + a / cell), Math.floor(v + b / cell)) !== on);
    const c = wall ? 20 : on ? (grid && (fu < 1 || fv < 1) ? 170 : 225) : 95, i = (y * W + x) * 3, n = (rand() - 0.5) * 14;
    data[i] = c + n; data[i + 1] = c * 0.97 + n; data[i + 2] = c * 0.88 + n;
  }
  return data;
}
const off = (a, b, cell) => Math.abs((((a - b) % cell) + cell * 1.5) % cell - cell / 2);

test("con la cuadrícula pintada y márgenes cortados, clava tamaño y posición", () => {
  const cell = 41.3, ox = 17, oy = 9, data = plan({ W: 980, H: 700, cell, ox, oy });
  const { options: [g], sure } = findGrid(model, data, 980, 700, 3);
  assert.equal(sure, "lines");
  assert.ok(Math.abs(g.w / cell - 1) < 0.005 && Math.abs(g.h / cell - 1) < 0.005, `casilla de ${g.w} × ${g.h}`);
  assert.ok(off(g.x, ox, cell) < 2 && off(g.y, oy, cell) < 2, `empieza en ${g.x}, ${g.y}`);
});

test("sin cuadrícula pintada, los pasillos de una casilla salen de una casilla", () => {
  const { options } = findGrid(model, plan({ W: 1200, H: 850, cell: 50, grid: false }), 1200, 850, 3);
  assert.ok(options[0].w > 35 && options[0].w < 70, `casilla de ${options[0].w}`);
});

test("la casilla que marca el DM se ajusta a las líneas que tenga cerca", () => {
  const g = gridFromBox(plan({ W: 980, H: 700, cell: 41.3, ox: 17, oy: 9 }), 980, 700, { x: 17 + 41.3 * 5 - 2, y: 9 + 41.3 * 3 + 2, size: 43 }, 3);
  assert.ok(Math.abs(g.w / 41.3 - 1) < 0.005 && off(g.x, 17, 41.3) < 2 && off(g.y, 9, 41.3) < 2);
});

test("un trozo de casilla en el borde cuenta si es al menos media", () => {
  assert.deepEqual(fitCount(1000, 100, 60), { origin: -40, count: 10 });
  assert.deepEqual(fitCount(1000, 100, 30), { origin: 30, count: 10 });
});

test("el tamaño que dice el nombre manda si cuadra con la imagen, y si no se ignora", () => {
  assert.deepEqual(namedSize("Taberna_30x22 (sin rejilla).jpg", 1100, 1500), { cols: 22, rows: 30 });
  assert.equal(namedSize("mapa 1920x1080.png", 1920, 1080), null);
  assert.equal(namedSize("cueva 20x20.png", 1500, 1000), null);
  const blank = new Uint8ClampedArray(900 * 600 * 3).fill(120), { options: [g], sure } = findGrid(model, blank, 900, 600, 3, { name: "claro 18x12.png", w: 900, h: 600 });
  assert.deepEqual([g.cols, g.rows, sure], [18, 12, "name"]);
});
