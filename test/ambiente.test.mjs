/* El ambiente de la escena: la hora, el tiempo y el mar.

   Se deja en forma venga de donde venga, se traduce a números coherentes
   (la noche más oscura que el día, la tormenta con lluvia y relámpagos, bajo
   tierra sin lluvia) y pasa de uno a otro sin saltos.

   npm test (desde la raíz del repositorio) */

import test from "node:test";
import assert from "node:assert/strict";
import { normalizeAtmos, atmosParams, lerpParams, isPlain, TIMES, WEATHERS } from "../public/js/atmos-core.js";
import { flashAt, sceneLists, buildMasks } from "../public/js/atmos.js";
import { normalizeMap } from "../public/js/schema.js";
import * as F from "../public/js/forja-core.js";

const lum = p => p.amb.reduce((a, b) => a + b, 0);

test("un ambiente raro se deja en forma", () => {
  assert.deepEqual(normalizeAtmos(null), { time: "day", weather: "clear", sea: "auto", intensity: 0.7, wind: 30 });
  assert.deepEqual(normalizeAtmos({ time: "medianoche", weather: "granizo", sea: "x", intensity: 9, wind: -90 }), { time: "day", weather: "clear", sea: "auto", intensity: 1, wind: 270 });
  assert.equal(isPlain({}), true);
  assert.equal(isPlain({ time: "night" }), false);
  assert.equal(normalizeMap({}).atmos.time, "day");
  assert.equal(normalizeMap({ atmos: { weather: "storm" } }).atmos.weather, "storm");
});

test("cada hora y cada tiempo dan números con sentido", () => {
  for (const time of Object.keys(TIMES)) for (const weather of Object.keys(WEATHERS)) {
    const p = atmosParams({ time, weather });
    for (const [k, v] of Object.entries(p)) {
      if (Array.isArray(v)) v.forEach(x => assert.ok(Number.isFinite(x), `${time}/${weather} ${k}`));
      else assert.ok(Number.isFinite(v), `${time}/${weather} ${k}`);
    }
  }
  assert.ok(lum(atmosParams({ time: "night" })) < lum(atmosParams({ time: "dusk" })));
  assert.ok(lum(atmosParams({ time: "dusk" })) < lum(atmosParams({ time: "day" })));
  assert.ok(lum(atmosParams({ weather: "storm" })) < lum(atmosParams({ weather: "rain" })));
  const storm = atmosParams({ weather: "storm" });
  assert.ok(storm.rain > 0.6 && storm.lightning > 0 && storm.wet === 1);
  assert.ok(atmosParams({ weather: "fogThick" }).fog > atmosParams({ weather: "fog" }).fog);
  assert.ok(atmosParams({ weather: "wildfire" }).fire > 0 && atmosParams({ weather: "volcano" }).ash > 0);
  /* Bajo tierra no llueve ni nieva, aunque se pida */
  const under = atmosParams({ time: "underground", weather: "storm" });
  assert.equal(under.rain, 0); assert.equal(under.lightning, 0);
  /* El mar: lo dice el tiempo si no se elige */
  assert.equal(atmosParams({ weather: "storm" }).sea, 1);
  assert.equal(atmosParams({ weather: "clear" }).sea, 0.15);
  assert.equal(atmosParams({ weather: "storm", sea: "calm" }).sea, 0.15);
  /* Más intensidad, más lluvia */
  assert.ok(atmosParams({ weather: "rain", intensity: 1 }).rain > atmosParams({ weather: "rain", intensity: 0 }).rain);
});

test("el cambio de ambiente pasa poco a poco", () => {
  const a = atmosParams({ time: "day" }), b = atmosParams({ time: "night", weather: "rain" });
  const m = lerpParams(a, b, 0.5);
  assert.ok(lum(m) < lum(a) && lum(m) > lum(b));
  assert.deepEqual(lerpParams(a, b, 1).amb, b.amb);
  assert.equal(lerpParams(a, b, 0).rain, a.rain);
});

test("los relámpagos: a ratos, y nunca sin tormenta", () => {
  let lit = 0;
  for (let t = 0; t < 120; t += 0.05) { const f = flashAt(t, 1); assert.ok(f >= 0 && f <= 1.6); if (f > 0.2) lit++; }
  assert.ok(lit > 10 && lit < 800, `fogonazos: ${lit}`);
  for (let t = 0; t < 60; t += 0.1) assert.equal(flashAt(t, 0), 0);
});

test("los fuegos y las zonas de niebla del plano llegan al motor", () => {
  const { lights, zones } = sceneLists([
    { k: "fire", x: 2, y: 3, r: 4, color: "#ffb057", s: 1, m: 1 }, { k: "pulse", x: 5, y: 5, r: 2, color: "#8fb8ff" },
    { k: "fog", shape: "ellipse", x: 1, y: 1, w: 4, h: 3, d: 0.5, v: 1 }, { k: "water", loops: [] }
  ], [{ x: 0, y: 0, r: 3, kind: 1, c: [1, 1, 1] }]);
  assert.equal(lights.length, 3);
  assert.equal(lights[0].m, true);
  assert.deepEqual(lights[0].c.map(v => Math.round(v * 255)), [255, 176, 87]);
  assert.deepEqual(zones, [{ x: 1, y: 1, w: 4, h: 3, kind: 0, d: 0.5, v: 1, ell: true }]);
});

test("la lava dibujada brilla y el ambiente se guarda con el plano", () => {
  const v = F.newDesign();
  v.layers[0].items = [{ type: "area", shape: "ellipse", x: 3, y: 3, w: 6, h: 5, mat: "lava" }, { type: "path", points: [[0, 9], [20, 9]], mat: "lava", width: 2 }].map(F.normalizeItem);
  assert.ok(F.fxOf(v).some(f => f.k === "lava" && f.loops.length >= 2));
  const d = F.normalizeDesign({ atmos: { time: "night", weather: "snow" } });
  assert.equal(d.atmos.weather, "snow");
});

test("un plano enorme no pierde fuegos ni niebla, y la costa larga no se corta", async () => {
  const { normalizeFx } = await import("../public/js/mapfx.js");
  const ring = [...Array(9000)].map((_, i) => [50 + Math.cos(i / 9000 * Math.PI * 2) * 40, 50 + Math.sin(i / 9000 * Math.PI * 2) * 40]);
  const fx = normalizeFx([{ k: "water", loops: [ring] }, { k: "tide", loops: [ring, ring, ring] }, { k: "mask", loops: [ring, ring] },
    { k: "fire", x: 1, y: 1 }, { k: "fog", x: 1, y: 1, w: 3, h: 3 }]);
  assert.ok(fx.some(f => f.k === "fire") && fx.some(f => f.k === "fog"), fx.map(f => f.k).join(","));
  /* Aclarado, no cortado: el último punto sigue junto al primero */
  const w = fx.find(f => f.k === "water").loops[0];
  assert.ok(w.length <= 4000);
  assert.ok(Math.hypot(w[0][0] - w[w.length - 1][0], w[0][1] - w[w.length - 1][1]) < 1);
});

test("las pasadas del ambiente se copian de donde se pintan y sin tocarse", async () => {
  const { Atmos } = await import("../public/js/atmos.js");
  for (const vh of [300, 5000]) {
    const painted = [], copied = [], noop = () => {};
    const gl = new Proxy({ viewport: (x, y, w, h) => painted.push([y, y + h]) }, { get: (o, k) => o[k] || noop });
    const a = Object.assign(Object.create(Atmos.prototype), {
      ok: true, gl, u: {}, tex: [], canvas: { width: 0, height: 0 }, maxPixels: 1.4e6, nl: 4, nz: 4, _sceneRev: 0,
      _L: new Float32Array(16), _LC: new Float32Array(16), _Z: new Float32Array(16), _ZP: new Float32Array(16),
      cur: atmosParams({ time: "night", weather: "rain" }),
      scene: { lights: [{ x: 1, y: 1, r: 3, kind: 1, c: [1, 1, 1], s: 1 }], zones: [], hasFlames: true, water: [0, 0, 0] }
    });
    const ctx = { save: noop, restore: noop, drawImage: (cv, x, y, w, h) => copied.push([cv.height - y - h, cv.height - y]) };
    a.render(ctx, { x: 0, y: 0, cell: vh / 10, cols: 10, rows: 10, vw: vh, vh }, 1);
    assert.equal(copied.length, 3);
    assert.deepEqual(copied, painted.slice(1));
    assert.ok(copied[2][1] <= a.canvas.height && a.canvas.height <= 4096);
    for (let i = 1; i < 3; i++) assert.ok(copied[i][0] - copied[i - 1][1] >= 2);
  }
});

test("el motor cabe en los móviles con pocos uniformes", async () => {
  const { capacity } = await import("../public/js/atmos.js");
  const fits = v => { const c = capacity(v); return c.lights * 2 + c.zones * 2 + 30 <= v; };
  assert.ok(fits(64) && fits(128) && fits(224));
  assert.deepEqual(capacity(1024), { lights: 48, zones: 12 });
});

test("sin agua, lava ni salas las máscaras salen neutras de 1×1 sin tocar el lienzo", () => {
  const m = buildMasks([{ k: "fire", x: 5, y: 5, r: 4, color: "#ff9933", s: 1 }], 60, 40);
  assert.deepEqual([m.W, m.H, m.hasWater], [1, 1, false]);
  assert.deepEqual([...m.mask], [0, 0, 0, 0]);
  assert.deepEqual([...m.aux], [128, 128, 0, 0]);
  assert.deepEqual([...m.kind], [0, 0, 0, 255]);
});

test("el color del agua prevalece sobre el del río aunque el río vaya antes", () => {
  const prevDoc = globalThis.document;
  globalThis.document = {
    createElement() {
      const c = { width: 0, height: 0 };
      c.getContext = () => ({
        setTransform() {}, fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {},
        closePath() {}, fill() {}, stroke() {},
        getImageData: (_, __, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) })
      });
      return c;
    }
  };
  try {
    const m = buildMasks([
      { k: "river", points: [[1, 1], [5, 5]], w: 1, color: "#aa0000" },
      { k: "water", loops: [[[2, 2], [6, 2], [6, 6], [2, 6]]], color: "#0000aa" }
    ], 10, 10);
    assert.equal(m.waterColor, "#0000aa");
    const solo = buildMasks([{ k: "river", points: [[1, 1], [5, 5]], w: 1, color: "#aa0000" }], 10, 10);
    assert.equal(solo.waterColor, "#aa0000");
  } finally {
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
  }
});
