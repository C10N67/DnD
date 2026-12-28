/* Trazos: del pulso de la mano a la línea o la forma que se quería.

   npm test (desde la raíz del repositorio) */

import { test } from "node:test";
import assert from "node:assert/strict";
import { gridPath, pathEdges, recognize, FreeStroke } from "../public/js/trazos.js";

/* Una mano que tiembla mientras sigue unas esquinas: se va «amp» casillas a
   los lados, siempre igual para que la prueba no baile */
function hand(corners, amp) {
  const out = [];
  let s = 0;
  for (let i = 1; i < corners.length; i++) {
    const [a, b] = [corners[i - 1], corners[i]], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (let t = 0; t < L; t += 0.17, s += 0.17) out.push([
      a[0] + (b[0] - a[0]) * t / L + amp * Math.sin(s * 2.1), a[1] + (b[1] - a[1]) * t / L + amp * Math.sin(s * 2.7 + 1)
    ]);
  }
  return [...out, corners[corners.length - 1]];
}
const edges = (corners, amp) => pathEdges(gridPath(hand(corners, amp)), 30, 30).sort();
const column = (x, y0, y1) => Array.from({ length: y1 - y0 }, (_, i) => `${x},${y0 + i},v`).sort();

test("una línea con mal pulso no deja muros a los lados", () => {
  assert.deepEqual(edges([[5, 2.1], [5, 13.9]], 0.4), column(5, 2, 14));
});

test("irse torciendo poco a poco no es doblar", () => {
  assert.deepEqual(edges([[5, 2.1], [7.4, 13.9]], 0.15), column(5, 2, 14));
});

test("doblar con decisión hace esquina, y una sala sale de un trazo", () => {
  assert.deepEqual(gridPath(hand([[5, 2.1], [5, 10], [12.9, 10]], 0.3)), [[5, 2], [5, 10], [13, 10]]);
  assert.equal(edges([[3, 3], [12, 3], [12, 9], [3, 9], [3, 3.1]], 0.2).length, 30);
});

test("volver sobre lo andado acorta el muro en vez de doblarlo", () => {
  assert.deepEqual(gridPath([[5, 2], [5, 10], [8, 10], [5, 10], [5, 6]]), [[5, 2], [5, 6]]);
});

test("en diagonal sale a 45° y no se sale del mapa", () => {
  assert.deepEqual(edges([[5.1, 5.1], [8.9, 8.9]], 0.1), ["5,5,d", "6,6,d", "7,7,d", "8,8,d"]);
  assert.deepEqual(pathEdges([[28, 30], [33, 30]], 30, 30), ["28,30,h", "29,30,h"]);
});

test("reconoce la forma aunque esté mal dibujada y mal cerrada", () => {
  const round = Array.from({ length: 60 }, (_, i) => [10 + Math.cos(i * 0.104) * 4, 10 + Math.sin(i * 0.104) * 4]);
  const turned = [[-4, -2], [4, -2], [4, 2], [-4, 2], [-4, -1.7]].map(([x, y]) => [10 + x * 0.88 - y * 0.48, 10 + x * 0.48 + y * 0.88]);
  const kind = (corners, amp = 0.12) => (recognize(hand(corners, amp)) || {}).kind;
  assert.equal(kind([[3, 3], [12, 6]]), "line");
  assert.equal(kind(round), "circle");
  assert.equal(kind([[3, 3], [9, 3], [9, 9], [3, 9], [3, 3.4]]), "rect");
  assert.equal(kind(turned), "rect");
  assert.equal(kind([[10, 4], [14, 11], [6, 11], [10, 4.3]]), "triangle");
  assert.equal(kind(round.slice(0, 32)), "arc");
});

test("un rectángulo casi derecho sale a escuadra", () => {
  const { points } = recognize(hand([[3, 3], [11, 3.4], [10.8, 7.3], [3.1, 7], [3, 3.2]], 0.08));
  assert.equal(points.length, 5);
  for (let i = 1; i < 5; i++) assert.ok(Math.min(Math.abs(points[i][0] - points[i - 1][0]), Math.abs(points[i][1] - points[i - 1][1])) < 1e-6);
});

test("una pared de cueva se queda como se dibujó", () => {
  const cave = Array.from({ length: 90 }, (_, i) => [2 + i * 0.13, 8 + Math.sin(i * 0.31) * 1.1 + Math.sin(i * 0.83) * 0.7]);
  assert.equal(recognize(cave), null);
});

test("quieto se convierte en la forma; mover después la agranda y soltar la guarda", t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const px = p => p.map(v => v * 40), pts = hand([[3, 3], [9, 3], [9, 9], [3, 9], [3, 3]], 0.05);
  const s = new FreeStroke(pts[0], px(pts[0]));
  for (const p of pts) s.move(p, px(p));
  t.mock.timers.tick(300);
  assert.equal(s.shape, null, "una pausa corta no cambia nada");
  t.mock.timers.tick(1000);
  const width = () => Math.max(...s.path.map(p => p[0])) - Math.min(...s.path.map(p => p[0])), before = width();
  s.move([3.01, 3.01], px([3.01, 3.01]));
  assert.equal(width(), before, "el temblor al soltar no la cambia");
  s.move([0, 0], px([0, 0]));
  assert.ok(width() > before * 1.8);
  assert.equal(s.end().length, 5);
});
