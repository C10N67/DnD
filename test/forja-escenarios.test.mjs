/* La forja de mapas: escenarios, materiales y efectos animados.

   Cada escenario sale entero y repetible con su semilla, el terreno no
   levanta paredes, y lo que se mueve (agua, marea, ríos, fuego, niebla)
   llega a Mesa en forma y sin la orilla falsa del borde del plano.

   npm test (desde la raíz del repositorio) */

import test from "node:test";
import assert from "node:assert/strict";
import * as F from "../public/js/forja-core.js";
import { SCENES, makeScene } from "../public/js/forja-scenes.js";
import { normalizeFx } from "../public/js/mapfx.js";
import { normalizeMap } from "../public/js/schema.js";

const strip = d => JSON.stringify(d, (k, v) => (k === "id" ? undefined : v));
const all = d => d.layers.flatMap(l => l.items);
const kinds = fx => fx.reduce((o, f) => ({ ...o, [f.k]: (o[f.k] || 0) + 1 }), {});

test("cada escenario sale con contenido, su estilo y deprisa", () => {
  for (const sc of SCENES) {
    const t0 = performance.now();
    const d = makeScene(sc.id, { seed: 5 });
    const ms = performance.now() - t0;
    assert.equal(d.scene, sc.id);
    assert.equal(d.style.preset, sc.preset, sc.id);
    assert.ok(all(d).length >= 10, `${sc.id}: ${all(d).length} piezas`);
    assert.ok(ms < 1500, `${sc.id}: ${Math.round(ms)} ms`);
    /* Lo que sale se puede volver a cargar igual */
    assert.equal(strip(F.normalizeDesign(JSON.parse(JSON.stringify(d)))), strip(d), sc.id);
    const m = F.toMesa(d);
    assert.ok(Array.isArray(m.walls));
  }
});

test("la misma semilla da el mismo plano; otra semilla, otro", () => {
  for (const id of ["casa", "cueva", "costa", "pradera"]) {
    assert.equal(strip(makeScene(id, { seed: 42 })), strip(makeScene(id, { seed: 42 })), id);
    assert.notEqual(strip(makeScene(id, { seed: 42 })), strip(makeScene(id, { seed: 43 })), id);
  }
});

test("un escenario vacío trae solo el estilo y el terreno", () => {
  for (const sc of SCENES) {
    const d = makeScene(sc.id, { content: false, cols: 20, rows: 14 });
    assert.equal(all(d).length, 0, sc.id);
    assert.equal(d.cols, 20);
    assert.equal(d.style.preset, sc.preset);
  }
});

test("los edificios tienen estancias con puertas; el exterior, ninguna pared", () => {
  const casa = makeScene("casa", { seed: 3 });
  const doors = all(casa).filter(i => i.type === "door");
  assert.ok(doors.some(d => d.kind === "window"), "sin ventanas");
  assert.ok(doors.filter(d => d.kind !== "window").length >= 2, "sin puertas");
  assert.ok(F.toMesa(casa).walls.some(w => w.type === "door"));
  for (const id of ["pradera", "bosque", "mar"]) {
    const d = makeScene(id, { seed: 3 });
    assert.equal(F.solve(d).floorLoops.length, 0, id);
    assert.equal(F.toMesa(d).walls.length, 0, id);
  }
});

test("el terreno no levanta paredes y cada pieza puede tener su material", () => {
  const d = F.newDesign({ preset: "pradera" });
  d.layers[0].items = [
    { type: "area", shape: "ellipse", x: 2, y: 2, w: 8, h: 6, mat: "sand" },
    { type: "floor", shape: "rect", x: 12, y: 3, w: 5, h: 4, mat: "tiles" },
    { type: "path", points: [[0, 9], [20, 9]], mat: "river", width: 2 }
  ].map(F.normalizeItem);
  assert.equal(F.solve(d).floorLoops.length, 1);
  assert.equal(all(d)[0].mat, "sand");
  assert.equal(all(d)[1].mat, "tiles");
  assert.equal(F.normalizeItem({ type: "floor", shape: "rect", mat: "plasma" }).mat, "");
  assert.equal(F.normalizeItem({ type: "area", shape: "rect", mat: "plasma" }).mat, "grass");
  assert.equal(F.normalizeItem({ type: "path", points: [[0, 0], [1, 1]], mat: "deck" }).mat, "");
  assert.equal(F.itemLoops(all(d)[0], d.cols, d.rows).length, 1);
});

test("lo que se mueve: mar con marea, ríos, fuego y niebla", () => {
  const mar = kinds(F.fxOf(makeScene("mar", { seed: 2 })));
  assert.ok(mar.water >= 1 && mar.tide >= 1, JSON.stringify(mar));
  const pradera = kinds(F.fxOf(makeScene("pradera", { seed: 2 })));
  assert.equal(pradera.river, 1);
  const mazmorra = kinds(F.fxOf(makeScene("mazmorra", { seed: 2 })));
  assert.ok(mazmorra.fire >= 2 && mazmorra.mist >= 1 && mazmorra.water >= 1, JSON.stringify(mazmorra));
  const pantano = F.fxOf(makeScene("pantano", { seed: 2 }));
  assert.ok(pantano.some(f => f.k === "water" && f.mode === "swamp"));
  assert.ok(!pantano.some(f => f.k === "tide"), "un pantano no tiene marea");
});

test("la marea no corre por el borde del plano", () => {
  const d = makeScene("costa", { seed: 4 });
  const tide = F.fxOf(d).filter(f => f.k === "tide").flatMap(f => f.loops);
  assert.ok(tide.length);
  const edge = (a, b) => (a[0] < 0.2 && b[0] < 0.2) || (a[1] < 0.2 && b[1] < 0.2) || (a[0] > d.cols - 0.2 && b[0] > d.cols - 0.2) || (a[1] > d.rows - 0.2 && b[1] > d.rows - 0.2);
  for (const line of tide) for (let i = 1; i < line.length; i++) assert.ok(!edge(line[i - 1], line[i]), `tramo por el borde: ${line[i - 1]} → ${line[i]}`);
  /* Un lago en medio sí cierra su orilla entera */
  const [loop] = F.shoreLines([[[3, 3], [6, 3], [6, 6], [3, 6]]], 20, 20);
  assert.equal(loop.length, 5);
});

test("los objetos que arden y las luces de fuego titilan; la niebla puede estorbar", () => {
  const d = F.newDesign();
  d.layers[0].items = [
    { type: "prop", kind: "torch", x: 4.5, y: 4.5, rot: 90 }, { type: "prop", kind: "barrel", x: 6.5, y: 4.5 },
    { type: "light", x: 2, y: 2, anim: "fire" }, { type: "light", x: 8, y: 8 }, { type: "light", x: 9, y: 9, anim: "pulse" },
    { type: "fx", kind: "smoke", shape: "rect", x: 1, y: 1, w: 2, h: 3 }
  ].map(F.normalizeItem);
  const fx = F.fxOf(d);
  assert.deepEqual(kinds(fx), { fire: 2, pulse: 1, smoke: 1 });
  /* La llama de la antorcha girada queda a un lado, no en el centro */
  const torch = fx.find(f => f.k === "fire" && f.s > 0);
  assert.ok(Math.abs(torch.x - 4.64) < 0.02 && Math.abs(torch.y - 4.5) < 0.02, `${torch.x},${torch.y}`);
  assert.deepEqual(Object.keys(F.fxCells(d)).sort(), ["1,1", "1,2", "1,3", "2,1", "2,2", "2,3"]);
});

test("los efectos se dejan en forma antes de guardarlos en el mapa", () => {
  const raw = [
    { k: "water", loops: [[[0, 0], [5, 0], [5, 5]], [[1, 1], [2, 2]]], mode: "lava" },
    { k: "fire", x: "3", y: 4, r: 999, s: -2 },
    { k: "nope", x: 1 },
    { k: "fog", x: 1, y: 1, w: 0, h: 3, d: 9, color: "red" },
    { k: "tide", loops: [[[0, 0], [1, 1]]] },
    { k: "river", points: [[0, 0]] }
  ];
  const fx = normalizeFx(raw);
  assert.deepEqual(fx.map(f => f.k), ["water", "fire", "fog", "tide"]);
  assert.equal(fx[0].loops.length, 1);
  assert.equal(fx[0].mode, "still");
  assert.deepEqual([fx[1].x, fx[1].r, fx[1].s], [3, 30, 0]);
  assert.deepEqual([fx[2].w, fx[2].d, fx[2].color], [0.5, 1, "#dfe4ea"]);
  assert.equal(normalizeFx(Array(500).fill({ k: "fire", x: 1, y: 1 })).length, 300);
  const m = normalizeMap({ fx: raw });
  assert.equal(m.fx.length, 4);
  assert.equal(m.animate, true);
  assert.equal(normalizeMap({ animate: false }).animate, false);
  assert.deepEqual(normalizeMap({}).fx, []);
});

test("un plano viejo, sin materiales ni escenario, se sigue leyendo igual", () => {
  const d = F.normalizeDesign({ cols: 10, rows: 8, style: { preset: "pergamino" }, layers: [{ name: "Suelo", items: [{ type: "floor", shape: "rect", x: 1, y: 1, w: 3, h: 3 }, { type: "light", x: 2, y: 2 }] }] });
  assert.equal(d.scene, "");
  assert.equal(all(d)[0].mat, "");
  assert.equal(all(d)[1].anim, "steady");
  assert.deepEqual(F.fxOf(d), []);
  assert.equal(F.styleOf(d).floorMat, "");
});
