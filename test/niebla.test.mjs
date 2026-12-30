/* Máscara de la niebla: lo que no se ve queda entero a oscuras (nada se cuela
   tras un muro) y el borde se funde solo hacia dentro de lo visto. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { fogMask, MapView } from "../public/js/map.js";

const RES = 6;
const alphaAt = (data, W, x, y) => data[(y * W * RES + x) * 4 + 3];

/* 3x3: dos columnas vistas (0) y la derecha oscura (1). Se mira la fila
   del centro, que tiene casillas vistas arriba y abajo. */
function pair() {
  const W = 3, H = 3, alpha = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]);
  return { W, data: fogMask(alpha, W, H, RES, 0.3) };
}

test("lo que no se ve queda opaco hasta el mismo borde", () => {
  const { W, data } = pair();
  for (let y = RES; y < 2 * RES; y++) for (let x = 2 * RES; x < 3 * RES; x++) assert.equal(alphaAt(data, W, x, y), 255);
});

test("el difuminado entra solo un 30 % en lo visto", () => {
  const { W, data } = pair();
  /* Pegado al borde ya oscurece, más allá de 0,3 de casilla no toca nada */
  const y = RES + 2;
  assert.ok(alphaAt(data, W, 2 * RES - 1, y) > 0);
  for (let x = RES; x < 2 * RES - 2; x++) assert.equal(alphaAt(data, W, x, y), 0);
});

test("las casillas de un solo tono salen enteras de su tono", () => {
  const W = 3, H = 3, alpha = new Float32Array(9).fill(0.24);
  const data = fogMask(alpha, W, H, RES, 0.3);
  /* La del centro no tiene vecinos más oscuros */
  for (let y = RES; y < 2 * RES; y++) for (let x = RES; x < 2 * RES; x++) assert.equal(alphaAt(data, W, x, y), Math.round(0.24 * 255));
});

test("reutiliza el búfer que se le pasa", () => {
  const alpha = new Float32Array([0, 1]);
  const buf = new Uint8ClampedArray(2 * RES * RES * 4);
  assert.equal(fogMask(alpha, 2, 1, RES, 0.3, buf), buf);
});

test("la niebla se rehace si solo cambia la penumbra aunque coincidan extremos y tamaño", () => {
  const prevDoc = globalThis.document;
  let putCalls = 0;
  globalThis.document = {
    createElement: () => ({
      width: 0, height: 0,
      getContext: () => ({
        createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
        putImageData() { putCalls++; }
      })
    })
  };
  try {
    const noop = () => {};
    const ctx = { save: noop, restore: noop, beginPath: noop, rect: noop, clip: noop, drawImage: noop };
    const view = Object.create(MapView.prototype);
    const vis = ["5,5"], exp = ["5,5"], seen = new Set(vis), known = new Set(exp);
    const g = { cell: 20, W: 400, H: 400 }, X = x => x * 20, Y = y => y * 20;
    const base = { id: "m1", cols: 10, rows: 10, visible: vis, explored: exp, hints: [] };
    view.fogLayer(ctx, g, { ...base, fringe: ["4,5", "6,5", "5,4"] }, seen, known, X, Y);
    assert.equal(putCalls, 1);
    view.fogLayer(ctx, g, { ...base, fringe: ["4,5", "5,6", "5,4"] }, seen, known, X, Y);
    assert.equal(putCalls, 2, "cambiar una casilla intermedia de fringe invalida la máscara");
  } finally {
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
  }
});
