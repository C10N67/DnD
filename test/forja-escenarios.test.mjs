/* La forja de mapas: escenarios, materiales y efectos animados.

   Cada escenario da a Mesa los muros, puertas y luces de su foto, el terreno
   no levanta paredes, y lo que se mueve (agua, marea, ríos, fuego, niebla)
   llega a Mesa en forma y sin la orilla falsa del borde del plano.

   npm test (desde la raíz del repositorio) */

import test from "node:test";
import assert from "node:assert/strict";
import * as F from "../public/js/forja-core.js";
import { sceneDesign } from "../public/js/forja-scenes.js";
import { normalizeFx, splitFx } from "../public/js/mapfx.js";
import { movingBox, nextMotionKey } from "../public/js/mapmotion.js";
import { normalizeMap } from "../public/js/schema.js";

const strip = d => JSON.stringify(d, (k, v) => (k === "id" ? undefined : v));
const all = d => d.layers.flatMap(l => l.items);
const kinds = fx => fx.reduce((o, f) => ({ ...o, [f.k]: (o[f.k] || 0) + 1 }), {});

/* Un escenario en miniatura, como los que hornea tools/forja/escenas.py */
const MINI = { id: "taberna", cols: 20, rows: 12, sun: [0.5, 0.8, 0.6],
  walls: [[2, 2, 10, 2], [2, 2, 2, 8, 10, 8]], windows: [[4, 2, 6, 2]], doors: [[10, 4, 10, 5], [10, 6, 10, 7, "portcullis"]],
  lights: [[5, 5, 3, "#ffca94", "flicker"], [8, 5, 2, "#8fb8ff", "pulse"], [3, 3, 2, "#ffffff"]] };

test("un escenario llega a Mesa con sus muros, puertas y luces, y nada de eso se pinta dos veces", () => {
  const d = sceneDesign(MINI), walls = F.toMesa(d).walls, n = walls.reduce((o, w) => ({ ...o, [w.type]: (o[w.type] || 0) + 1 }), {});
  assert.equal(n.door, 2);
  assert.equal(n.window, 1);
  assert.ok(n.wall >= 2);
  assert.ok(all(d).every(i => i.ghost), "lo que ya está en la foto no se vuelve a pintar");
  assert.deepEqual(kinds(F.fxOf(d)), { fire: 1, pulse: 1, lamp: 1 });
  assert.ok(d.layers[0].locked && !d.layers[0].items.some(i => i.type === "prop"));
  /* Guardado y vuelto a abrir, sigue igual */
  assert.equal(strip(F.normalizeDesign(JSON.parse(JSON.stringify(d)))), strip(d));
});

test("en espejo, los muros, las luces y las sombras giran con la foto", () => {
  const d = sceneDesign(MINI, { flipX: true }), door = all(d).find(i => i.type === "door"), light = all(d).find(i => i.type === "light");
  assert.deepEqual([door.x1, door.y1], [10, 4]);
  assert.equal(all(d).find(i => i.type === "wall").points[0][0], 18);
  assert.equal(light.x, 15);
  assert.deepEqual(d.base.sun, [-0.5, 0.8, 0.6]);
  assert.ok(d.base.flipX && !d.base.flipY);
});

test("una pieza oculta no cuenta ni en los muros ni en los efectos", () => {
  const d = sceneDesign(MINI);
  d.layers[0].items = d.layers[0].items.map(i => F.normalizeItem({ ...i, hidden: true }));
  assert.equal(F.toMesa(d).walls.length, 0);
  assert.equal(F.fxOf(d).length, 0);
  assert.equal(F.hitTest({ ...d, layers: d.layers.map(l => ({ ...l, locked: false })) }, 5, 5), null);
});

test("un fondo sin escenario ni imagen, o con datos raros, no llega al plano", () => {
  assert.equal(F.normalizeDesign({ base: { x: 1 } }).base, null);
  assert.equal(F.normalizeDesign({ base: { scene: "../../data/estado" } }).base, null);
  assert.equal(F.normalizeDesign({ base: { img: "https://otro.sitio/x.webp" } }).base, null);
  assert.equal(F.normalizeItem({ type: "prop", kind: "img", img: "//otro.sitio/x.png" }).img, "");
  assert.equal(F.normalizeDesign({ base: { img: "0123456789abcdef.webp" } }).base.img, "0123456789abcdef.webp");
  const b = F.normalizeDesign({ cols: 30, rows: 20, base: { scene: "costa", bri: 99, w: "x" } }).base;
  assert.deepEqual([b.w, b.h, b.bri, b.alpha], [30, 20, 2, 1]);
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
  const scene = (items, custom) => { const d = F.newDesign({ preset: "pradera", cols: 28, rows: 18 }); d.style.custom = custom || {}; d.layers[0].items = items.map(F.normalizeItem); return d; };
  const lake = { type: "water", shape: "ellipse", x: 4, y: 4, w: 8, h: 6 };
  const mar = kinds(F.fxOf(scene([{ type: "area", shape: "ellipse", x: 8, y: 5, w: 10, h: 7, mat: "sand" }], { ground: "water", waterMotion: "sea" })));
  assert.ok(mar.water >= 1 && mar.tide >= 1, JSON.stringify(mar));
  const rio = kinds(F.fxOf(scene([{ type: "path", points: [[0, 9], [28, 9]], mat: "river", width: 2 }, { type: "prop", kind: "campfire", x: 4, y: 4 }, { type: "fx", kind: "mist", x: 1, y: 1, w: 5, h: 5 }])));
  assert.deepEqual([rio.river, rio.fire, rio.mist], [1, 1, 1]);
  const pantano = F.fxOf(scene([lake], { waterMotion: "swamp" }));
  assert.ok(pantano.some(f => f.k === "water" && f.mode === "swamp"));
  assert.ok(!pantano.some(f => f.k === "tide"), "un pantano no tiene marea");
});

test("la marea no corre por el borde del plano", () => {
  const d = F.newDesign({ cols: 28, rows: 18 });
  d.style.custom = { waterMotion: "sea" };
  d.layers[0].items = [F.normalizeItem({ type: "water", shape: "rect", x: 16, y: -2, w: 16, h: 24 })];
  const tide = F.fxOf(d).filter(f => f.k === "tide").flatMap(f => f.loops);
  assert.ok(tide.length);
  const edge = (a, b) => (a[0] < 0.2 && b[0] < 0.2) || (a[1] < 0.2 && b[1] < 0.2) || (a[0] > d.cols - 0.2 && b[0] > d.cols - 0.2) || (a[1] > d.rows - 0.2 && b[1] > d.rows - 0.2);
  for (const line of tide) for (let i = 1; i < line.length; i++) assert.ok(!edge(line[i - 1], line[i]), `tramo por el borde: ${line[i - 1]} → ${line[i]}`);
  /* El mar llega a las esquinas: al suavizar la orilla no se redondean */
  const [sea] = F.solve(d).waterLoops;
  for (const y of [0, d.rows]) assert.ok(sea.some(p => p[0] >= d.cols && Math.abs(p[1] - y) < 1.5), "el mar no llega a la esquina");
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
  assert.deepEqual(kinds(fx), { fire: 2, pulse: 1, lamp: 1, smoke: 1 });
  /* La llama de la antorcha girada queda a un lado, no en el centro */
  const torch = fx.find(f => f.k === "fire" && f.s > 0);
  assert.ok(Math.abs(torch.x - 4.64) < 0.02 && Math.abs(torch.y - 4.5) < 0.02, `${torch.x},${torch.y}`);
  assert.deepEqual(Object.keys(F.fxCells(d)).sort(), ["1,1", "1,2", "1,3", "2,1", "2,2", "2,3"]);
});

test("la máscara de lo que se mueve en la foto solo entra si es una imagen incrustada", () => {
  const ok = "data:image/webp;base64,UklGRg==";
  assert.deepEqual(normalizeFx([{ k: "motion", m: ok, extra: 1 }]), [{ k: "motion", m: ok }]);
  for (const m of ["https://otro.sitio/x.webp", "data:text/html;base64,AAAA", "data:image/svg+xml;base64,AAAA", ok + '"><b', "data:image/png;base64," + "A".repeat(2e5), null]) assert.deepEqual(normalizeFx([{ k: "motion", m }]), []);
  /* Va aparte del resto, y la misma lista da siempre el mismo reparto */
  const list = [{ k: "motion", m: ok }, { k: "lamp", x: 1, y: 1, r: 2 }];
  assert.equal(splitFx(list).motion.m, ok);
  assert.deepEqual(splitFx(list).fx.map(f => f.k), ["lamp"]);
  assert.equal(splitFx(list), splitFx(list));
});

test("solo se anima el trozo de la foto donde algo se mueve, y nada si no lo hay", () => {
  const w = 10, h = 5, px = new Uint8ClampedArray(w * h * 4);
  for (let i = 3; i < px.length; i += 4) px[i] = 255;   // negro opaco: quieto
  assert.equal(movingBox(px, w, h), null);
  px[(2 * w + 4) * 4] = 200; px[(3 * w + 5) * 4 + 1] = 200;   // agua en (4, 2) y follaje en (5, 3)
  assert.deepEqual(movingBox(px, w, h), [0.3, 0.2, 0.7, 1]);
  px[0] = 200;   // en la esquina el margen no se sale
  assert.deepEqual(movingBox(px, w, h), [0, 0, 0.7, 1]);
});

test("las claves de la forja no se repiten al reabrirla", () => {
  /* El Motion de la forja se guarda entre aperturas: si el plano y la
     máscara volvieran a la clave 1, daría por puestas las texturas del
     diseño anterior y se animaría ese en vez del nuevo */
  const first = [nextMotionKey(), nextMotionKey()];
  const second = [nextMotionKey(), nextMotionKey()];
  assert.equal(new Set([...first, ...second]).size, 4);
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
  assert.deepEqual([...new Set(F.fxOf(d).map(f => f.k))], ["lamp", "mask"]);
  assert.equal(F.styleOf(d).floorMat, "");
});
