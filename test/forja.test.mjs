/* La forja de mapas: el suelo da las paredes, las puertas las cortan, y el
   generador hace mazmorras enteras que pasan a muros de Mesa. */

import test from "node:test";
import assert from "node:assert/strict";
import * as F from "../public/js/forja-core.js";
import { motionSignature } from "../public/js/forja-draw.js";

const plan = (...items) => {
  const d = F.newDesign({ cols: 28, rows: 18 });
  d.layers[0].items = items.map(F.normalizeItem);
  return d;
};
const near = (a, b, tol = 0.13) => Math.abs(a - b) <= tol;

test("una sala rectangular da un contorno de cuatro esquinas exactas", () => {
  const s = F.solve(plan({ type: "floor", shape: "rect", x: 2, y: 2, w: 4, h: 3 }));
  assert.deepEqual(s.floorLoops, [[[2, 2], [6, 2], [6, 5], [2, 5]]]);
});

test("un pasillo pegado a la sala no tuerce la pared", () => {
  const s = F.solve(plan({ type: "floor", shape: "rect", x: 3, y: 3, w: 7, h: 6 }, { type: "floor", shape: "rect", x: 10, y: 5, w: 6, h: 1 }));
  assert.deepEqual(s.floorLoops, [[[3, 3], [10, 3], [10, 5], [16, 5], [16, 6], [10, 6], [10, 9], [3, 9]]]);
});

test("un recorte deja un hueco con su propio contorno", () => {
  const d = plan({ type: "floor", shape: "rect", x: 2, y: 2, w: 6, h: 6 }, { type: "floor", op: "cut", shape: "rect", x: 4, y: 4, w: 2, h: 2 });
  assert.equal(F.solve(d).floorLoops.length, 2);
  assert.equal(F.floorAt(d, 4.5, 4.5), false);
  assert.equal(F.floorAt(d, 2.5, 2.5), true);
});

test("un círculo sale redondo", () => {
  const [c] = F.solve(plan({ type: "floor", shape: "ellipse", x: 2, y: 2, w: 8, h: 8 })).floorLoops;
  const r = c.map(p => Math.hypot(p[0] - 6, p[1] - 6));
  assert.ok(c.length > 16);
  assert.ok(Math.min(...r) > 3.85 && Math.max(...r) < 4.15);
});

test("una puerta corta la pared y llega a Mesa como puerta", () => {
  const d = plan({ type: "floor", shape: "rect", x: 3, y: 3, w: 7, h: 6 }, { type: "floor", shape: "rect", x: 10, y: 5, w: 6, h: 1 },
    { type: "door", kind: "door", x1: 10, y1: 5, x2: 10, y2: 6 });
  const { walls } = F.toMesa(d);
  assert.equal(walls.filter(w => w.type === "door").length, 1);
  const blocked = walls.filter(w => w.type === "wall").some(w => w.points.some((p, i) => {
    const q = w.points[i + 1];
    if (!q) return false;
    /* ¿algún tramo de pared cruza el hueco (x=10, y entre 5.2 y 5.8)? */
    return near(p[0], 10, 0.05) && near(q[0], 10, 0.05) && Math.min(p[1], q[1]) < 5.2 && Math.max(p[1], q[1]) > 5.8;
  }));
  assert.equal(blocked, false);
  assert.ok(walls.every(w => w.points.length >= 2 && w.points.length <= 400));
});

test("las puertas secretas son pared para Mesa y los arcos son hueco", () => {
  const room = { type: "floor", shape: "rect", x: 2, y: 2, w: 6, h: 6 };
  const secret = F.toMesa(plan(room, { type: "door", kind: "secret", x1: 8, y1: 4, x2: 8, y2: 5 })).walls;
  assert.equal(secret.filter(w => w.type === "door").length, 0);
  const arch = F.toMesa(plan(room, { type: "door", kind: "arch", x1: 8, y1: 4, x2: 8, y2: 5 })).walls;
  assert.equal(arch.filter(w => w.type !== "wall").length, 0);
});

test("el generador es repetible, une las salas y pone puertas y escaleras", () => {
  const a = F.generate({ cols: 40, rows: 28, rooms: 8, seed: 42 });
  const b = F.generate({ cols: 40, rows: 28, rooms: 8, seed: 42 });
  assert.deepEqual(a.layers.map(l => l.items.map(i => [i.type, i.x, i.y, i.w, i.h])), b.layers.map(l => l.items.map(i => [i.type, i.x, i.y, i.w, i.h])));
  assert.ok(a.layers[0].items.filter(i => i.type === "floor").length >= 8);
  assert.ok(a.layers[0].items.some(i => i.type === "door"));
  assert.ok(a.layers[1].items.some(i => i.kind === "stairsDown"));
  const m = F.toMesa(a);
  assert.ok(m.walls.length > 4 && m.walls.length < 800);
});

test("un archivo raro se deja en forma", () => {
  const d = F.normalizeDesign({ cols: 9999, layers: [{ items: [{ type: "nada" }, { type: "prop", kind: "barrel", x: "3", y: 2, scale: 99 }] }] });
  assert.equal(d.cols, 150);
  assert.equal(d.layers[0].items.length, 1);
  assert.equal(d.layers[0].items[0].scale, 40);
});

test("las luces solo dan casillas de luz si se pide", () => {
  const d = plan({ type: "light", x: 5, y: 5, radius: 2 });
  assert.equal(Object.keys(F.toMesa(d).cells).length, 0);
  assert.ok(Object.keys(F.toMesa(d, { lights: true }).cells).length >= 9);
});

test("elegir, mover y hacer espejo", () => {
  const d = plan({ type: "floor", shape: "rect", x: 1, y: 1, w: 3, h: 3 });
  const hit = F.hitTest(d, 2, 2);
  assert.equal(hit.item.shape, "rect");
  const moved = F.moveItem(hit.item, 2, 1);
  assert.deepEqual([moved.x, moved.y], [3, 2]);
  const mir = F.mirrorItem(F.normalizeItem({ type: "floor", shape: "poly", points: [[0, 0], [2, 0], [0, 2]] }), "x");
  assert.deepEqual(mir.points.map(p => p[0]), [2, 0, 2]);
});

test("un plano grande se calcula deprisa", () => {
  const t0 = Date.now();
  F.solve(F.generate({ cols: 100, rows: 80, rooms: 25, seed: 3 }));
  assert.ok(Date.now() - t0 < 2000);
});

const inPoly = (poly, x, y) => poly.reduce((c, [x1, y1], i) => { const [x2, y2] = poly[(i + 1) % poly.length]; return (y1 > y) !== (y2 > y) && x < (x2 - x1) * (y - y1) / (y2 - y1) + x1 ? !c : c; }, false);

test("la luz se para en el muro y pasa por ventanas, arcos y puertas abiertas", () => {
  const lit = kind => {
    const d = plan({ type: "floor", shape: "rect", x: 1, y: 1, w: 12, h: 5 }, { type: "wall", points: [[7, 1], [7, 6]] },
      ...(kind ? [{ type: "door", kind, x1: 7, y1: 3, x2: 7, y2: 4 }] : []));
    const poly = F.lightPoly(d, 5, 3.5, 5);
    assert.ok(inPoly(poly, 6.5, 1.5) && inPoly(poly, 6.5, 5.5), "alumbra su lado");
    assert.ok(!inPoly(poly, 8.5, 1.5), "la esquina de detrás del muro, nunca");
    return inPoly(poly, 8, 3.5);
  };
  assert.deepEqual(["", "door", "secret", "open", "window", "arch"].map(lit), [false, false, false, true, true, true]);
});

test("los muebles no se pisan, no salen de la sala ni tapan la puerta", () => {
  const door = { x1: 4, y1: 7, x2: 5, y2: 7 }, room = { x: 1, y: 1, w: 7, h: 6 };
  for (let seed = 1; seed < 30; seed++) {
    const put = F.furnisher(F.rng(seed), plan({ type: "floor", shape: "rect", ...room }), [door]), all = [];
    for (let k = 0; k < 12; k++) all.push(...put(room, "crate", { wall: k % 2 === 0 }));
    assert.ok(all.length > 5);
    all.forEach((a, i) => {
      assert.ok(a.x > 1.4 && a.x < 7.6 && a.y > 1.4 && a.y < 6.6, "dentro");
      assert.ok(!(a.y > 6 && a.x > 4 && a.x < 5), "la puerta, libre");
      for (const b of all.slice(i + 1)) assert.ok(Math.abs(a.x - b.x) > 0.7 || Math.abs(a.y - b.y) > 0.7, `se pisan (semilla ${seed})`);
    });
  }
  assert.deepEqual(F.furnisher(F.rng(1), plan())({ x: 1, y: 1, w: 1, h: 1 }, "bed"), []);
});

test("el brillo y la opacidad de un objeto se quedan en su rango", () => {
  const of = extra => { const { tone, alpha } = F.normalizeItem({ type: "prop", kind: "barrel", x: 1, y: 1, ...extra }); return [tone, alpha]; };
  assert.deepEqual([of({}), of({ tone: 9, alpha: -3 }), of({ tone: "x", alpha: "x" })], [[0, 1], [1, 0.1], [0, 1]]);
});

test("cambiar las esquinas redondeadas invalida la máscara de movimiento", () => {
  const d = F.newDesign({ cols: 20, rows: 12 });
  const floor = F.normalizeItem({ id: "suelo", type: "floor", shape: "rect", x: 2, y: 2, w: 8, h: 6, r: 0 });
  const tree = F.normalizeItem({ id: "arbol", type: "prop", kind: "tree", x: 4.5, y: 4.5 });
  d.layers[0].items = [floor];
  d.layers[1].items = [tree];
  const con = (layer, item) => ({ ...d, layers: d.layers.map((l, i) => (i === layer ? { ...l, items: [item] } : l)) });
  const s = motionSignature(d);
  assert.notEqual(motionSignature(con(0, F.normalizeItem({ ...floor, r: 2 }))), s, "las esquinas redondeadas cambian la máscara");
  assert.notEqual(motionSignature(con(0, F.normalizeItem({ ...floor, w: 9 }))), s, "el tamaño cambia la máscara");
  assert.equal(motionSignature(con(1, F.normalizeItem({ ...tree, color: "#aa3311", alpha: .5, tone: .4, hue: 30, sat: .6, bri: 1.2, con: 1.1 }))), s, "el color y los tintes no cambian la máscara");
});

test("polígonos y cuevas con rugosidad se rasterizan igual recortados que enteros", () => {
  const d = plan(
    { type: "floor", shape: "poly", points: [[2, 2], [20, 3], [18, 13], [5, 16]], rough: 0.8, seed: 3, smooth: true },
    { type: "water", shape: "cave", points: [[2, 16], [14, 12], [25, 16]], radius: 2, rough: 0.7, seed: 4 }
  );
  const s = F.solve(d);
  assert.ok(s.floorLoops.length >= 1 && s.waterLoops.length >= 1);
  for (const it of d.layers[0].items) {
    const r = F.rasterize({ cols: d.cols, rows: d.rows, layers: [{ visible: true, items: [{ ...it, type: "floor", op: "add" }] }] });
    const esperado = F.contours(r.floor, r.W, r.H).map(l => (it.rough || it.shape === "ellipse" || it.shape === "cave" ? F.softLoop(l, 0.14) : F.simplifyLoop(l, 0.03))).filter(l => l.length > 2);
    assert.deepEqual(F.itemLoops(it, d.cols, d.rows), esperado);
  }
  assert.equal(F.floorAt(d, 10, 8), true);
  assert.equal(F.floorAt(d, 26, 2), false);
});

test("una mancha pequeña en un plano enorme no difumina el plano entero", async () => {
  const had = globalThis.document, created = [];
  const makeCanvas = () => {
    const cv = { _w: 0, _h: 0, _pix: new Uint8ClampedArray(0), _ctx: null };
    const resize = () => { cv._pix = new Uint8ClampedArray(Math.max(0, cv._w * cv._h * 4)); };
    Object.defineProperty(cv, "width", { get: () => cv._w, set: v => { cv._w = Math.max(0, Math.trunc(v)); resize(); } });
    Object.defineProperty(cv, "height", { get: () => cv._h, set: v => { cv._h = Math.max(0, Math.trunc(v)); resize(); } });
    cv.getContext = () => cv._ctx || (cv._ctx = ctxOf(cv));
    created.push(cv);
    return cv;
  };
  /* Rasterizador mínimo de verdad: `field()` pinta con fillRect y
     `toMask()` escribe píxeles; así se comparan valores reales, no ceros. */
  const ctxOf = cv => {
    const ctx = {
      canvas: cv, fillStyle: "#000", strokeStyle: "#000", lineWidth: 1, lineCap: "butt", lineJoin: "miter",
      globalAlpha: 1, globalCompositeOperation: "source-over", a: 1, d: 1, e: 0, f: 0,
      save() {}, restore() {},
      translate(tx, ty) { ctx.e += ctx.a * tx; ctx.f += ctx.d * ty; },
      scale(sx, sy) { ctx.a *= sx; ctx.d *= sy; },
      drawImage() {}, clearRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {},
      fill() {}, stroke() {}, strokeRect() {}, createPattern: () => ({}),
      fillRect(x, y, w, h) {
        const x0 = Math.min(ctx.a * x + ctx.e, ctx.a * (x + w) + ctx.e);
        const x1 = Math.max(ctx.a * x + ctx.e, ctx.a * (x + w) + ctx.e);
        const y0 = Math.min(ctx.d * y + ctx.f, ctx.d * (y + h) + ctx.f);
        const y1 = Math.max(ctx.d * y + ctx.f, ctx.d * (y + h) + ctx.f);
        const px0 = Math.max(0, Math.ceil(x0 - 0.5)), px1 = Math.min(cv._w, Math.ceil(x1 - 0.5));
        const py0 = Math.max(0, Math.ceil(y0 - 0.5)), py1 = Math.min(cv._h, Math.ceil(y1 - 0.5));
        for (let yy = py0; yy < py1; yy++) for (let xx = px0; xx < px1; xx++) {
          const o = (yy * cv._w + xx) * 4;
          cv._pix[o] = cv._pix[o + 1] = cv._pix[o + 2] = 0; cv._pix[o + 3] = 255;
        }
      },
      createImageData(w, h) { return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; },
      getImageData(x, y, w, h) {
        const data = new Uint8ClampedArray(w * h * 4);
        for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) {
          const sx = x + xx, sy = y + yy;
          if (sx < 0 || sy < 0 || sx >= cv._w || sy >= cv._h) continue;
          const from = (sy * cv._w + sx) * 4, to = (yy * w + xx) * 4;
          for (let k = 0; k < 4; k++) data[to + k] = cv._pix[from + k];
        }
        return { width: w, height: h, data };
      },
      putImageData(img, dx, dy) {
        for (let yy = 0; yy < img.height; yy++) for (let xx = 0; xx < img.width; xx++) {
          const tx = dx + xx, ty = dy + yy;
          if (tx < 0 || ty < 0 || tx >= cv._w || ty >= cv._h) continue;
          const from = (yy * img.width + xx) * 4, to = (ty * cv._w + tx) * 4;
          for (let k = 0; k < 4; k++) cv._pix[to + k] = img.data[from + k];
        }
      }
    };
    return ctx;
  };
  globalThis.document = { createElement: makeCanvas };
  let blendMax = 0, waterMax = 0, fieldMismatch = -1, maskMismatch = -1, tail = 0, cropPixels = 0, maskPixels = 0;
  try {
    const { blend, water, field, toMask } = await import("../public/js/forja-real.js");
    const d = F.newDesign({ cols: 100, rows: 100 });
    const main = ctxOf({ width: 7000, height: 7000 });
    const box = { x: 50, y: 50, w: 4, h: 4 };
    const paint = x => x.fillRect(50, 50, 4, 4);
    blend(main, d, 70, "grass", paint, { box, soft: 0.34 });
    blendMax = Math.max(...created.map(c => c.width * c.height));
    created.length = 0;
    water(main, d, 70, { water: "#4a7f95", waterMotion: "sea" }, paint, { box, reach: 1.1 });
    waterMax = Math.max(...created.map(c => c.width * c.height));

    const ppc = 9, blur = 0.34;
    const full = field(d, ppc, blur, paint, null);
    const crop = field(d, ppc, blur, paint, box);
    fieldMismatch = 0;
    for (let y = 0; y < full.H; y++) for (let x = 0; x < full.W; x++) {
      const cy = y - crop.y0, cx = x - crop.x0;
      const got = cx >= 0 && cx < crop.W && cy >= 0 && cy < crop.H ? crop.v[cy * crop.W + cx] : 0;
      const want = full.v[y * full.W + x];
      if (got !== want) fieldMismatch++;
      if (got > 0 && (cx < 0 || cx >= crop.W || cy < 0 || cy >= crop.H)) tail++;
    }
    const step = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
    const maskFn = (v, n) => step(0.36, 0.64, v + n * 0.55 * Math.min(1, 4 * v * (1 - v) + 0.05));
    const fullMask = toMask(full, maskFn), cropMask = toMask(crop, maskFn);
    maskMismatch = 0;
    for (let y = 0; y < full.H; y++) for (let x = 0; x < full.W; x++) {
      const cy = y - crop.y0, cx = x - crop.x0;
      const inside = cx >= 0 && cx < crop.W && cy >= 0 && cy < crop.H;
      const want = fullMask._pix[(y * full.W + x) * 4 + 3];
      const got = inside ? cropMask._pix[(cy * crop.W + cx) * 4 + 3] : 0;
      if (got !== want) maskMismatch++;
      if (inside && got) maskPixels++;
      if (want) cropPixels++;
    }
    /* La cola del desenfoque queda fuera de la caja y dentro del recorte */
    const q = full.q, bx0 = box.x * q, bx1 = (box.x + box.w) * q;
    for (let y = 0; y < crop.H; y++) for (let x = 0; x < crop.W; x++) {
      const gx = crop.x0 + x, gy = crop.y0 + y;
      if (crop.v[y * crop.W + x] > 0 && (gx < bx0 || gx >= bx1 || gy < box.y * q || gy >= (box.y + box.h) * q)) tail++;
    }
  } finally {
    if (had === undefined) delete globalThis.document; else globalThis.document = had;
  }
  /* El plano a 100×100 y 70 ppp tendría máscaras de casi un megapíxel */
  assert.ok(blendMax > 0 && blendMax < 400000, `terreno: ${blendMax} px`);
  assert.ok(waterMax > 0 && waterMax < 400000, `agua: ${waterMax} px`);
  assert.equal(fieldMismatch, 0, "el campo recortado coincide con el plano entero");
  assert.equal(maskMismatch, 0, "la máscara recortada coincide con la del plano entero");
  assert.ok(tail > 0, "hay cola de difuminado fuera de la caja");
  assert.ok(maskPixels > 0 && cropPixels > 0, "las máscaras tienen píxeles de verdad");
});
