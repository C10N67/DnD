import { test } from "node:test";
import assert from "node:assert/strict";
import { zoomCrop, manualCrop, anchoredCenter, clampCenter, zoomForCrop, pinchDistance, wheelZoomFactor, MapView } from "../public/js/map.js";

const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;

function screen(anchor, center, W, H, cols, rows, zoom) {
  const { cell } = manualCrop(cols, rows, W, H, zoom);
  return { x: W / 2 + (anchor.fx - center.x) * cell, y: H / 2 + (anchor.fy - center.y) * cell };
}

test("acercar con la rueda deja lo señalado bajo el cursor", () => {
  const cols = 40, rows = 30, W = 1200, H = 800;
  const anchor = { fx: 13.25, fy: 9.5 };
  const at = screen(anchor, { x: cols / 2, y: rows / 2 }, W, H, cols, rows, 1);
  for (const zoom of [1.16, 2, 4.5, 10]) {
    const center = anchoredCenter(anchor, at.x, at.y, W, H, cols, rows, zoom);
    const now = screen(anchor, center, W, H, cols, rows, zoom);
    assert.ok(near(now.x, at.x, 1e-6) && near(now.y, at.y, 1e-6), `zoom ${zoom}: ${now.x},${now.y} != ${at.x},${at.y}`);
  }
});

test("el centro no sale del mapa y el recorte que lo cubre lo centra", () => {
  assert.deepEqual(manualCrop(40, 30, 768, 1024, 1), { cropW: 40, cropH: 160 / 3, cell: 19.2 });
  const c = anchoredCenter({ fx: 39, fy: 29 }, 700, 1000, 500, 1000, 40, 30, 2);
  assert.deepEqual(c, { x: 21, y: 15 }, "en vertical el recorte cubre el mapa y va centrado");
  assert.deepEqual(clampCenter({ x: 99, y: -3 }, 40, 30, 500, 1000, 2), { x: 40, y: 15 },
    "el centro se queda en el borde del mapa, nunca fuera");
  assert.deepEqual(clampCenter({ x: -99, y: 99 }, 40, 30, 1200, 800, 2), { x: 0, y: 30 });
  assert.deepEqual(clampCenter({ x: 99, y: -99 }, 40, 30, 1200, 800, 2), { x: 40, y: 0 });
  assert.deepEqual(clampCenter({ x: 2, y: 2 }, 40, 30, 1200, 800, 1), { x: 20, y: 15 },
    "si el recorte cubre el mapa, el centro es el del mapa");
  assert.deepEqual(manualCrop(40, 30, 1200, 800, 2), { cropW: 22.5, cropH: 15, cell: 160 / 3 });
  const c2 = anchoredCenter({ fx: 20, fy: 29.5 }, 1000, 490, 1000, 500, 40, 30, 2);
  assert.ok(c2.y > 15 && c2.y <= 22.5, `centro y ${c2.y}`);
});

test("la rueda acerca según lo girado, no un fijo por evento", () => {
  const clic = wheelZoomFactor(-100);
  assert.ok(clic > 1.14 && clic < 1.18, `clic ${clic}`);
  const suave = wheelZoomFactor(-10);
  assert.ok(suave > 1 && suave < 1.03, `suave ${suave}`);
  assert.ok(wheelZoomFactor(-200) > clic);
  assert.ok(near(wheelZoomFactor(100) * clic, 1), "alejar deshace acercar");
  assert.equal(wheelZoomFactor(0), 1);
});

test("deltaMode en líneas y en páginas se normaliza", () => {
  assert.ok(near(wheelZoomFactor(-6.25, 1), wheelZoomFactor(-100, 0)));
  assert.ok(near(wheelZoomFactor(-1, 2, 800), wheelZoomFactor(-800, 0)));
  assert.ok(wheelZoomFactor(-10000) <= wheelZoomFactor(-250), "un giro enorme no salta sin límite");
});

globalThis.window = { devicePixelRatio: 1 };
function vista({ mode = "party", map, chars = [], session = null, you = null, W = 1200, H = 800 } = {}) {
  const v = Object.create(MapView.prototype);
  Object.assign(v, {
    mode, opts: {}, zoom: 1, manualZoom: false, _zoomFloor: 1, _zoomCap: 10, _cameraZoom: null, center: null, _geom: null, _crop: null, _cam: null,
    data: { map, chars, session, you },
    _hp: new Map(), _abs: new Map(), _marks: new Map(), _floats: [], _lastNow: undefined,
    canvas: {
      width: W, height: H,
      getBoundingClientRect: () => ({ width: W, height: H, left: 0, top: 0 }),
      setPointerCapture() {}
    }
  });
  v.draw = () => { v._geom = v.geometry(); };
  v.draw();
  return v;
}
const mapa = extra => ({ id: "m1", cols: 40, rows: 30, camera: "follow", followSpan: 18, partyZoom: 1, playerZoom: true, ...extra });
const foco = [{ id: "p1", mapId: "m1", mx: 20, my: 15 }];

test("sin tamaño de lienzo el centro no se envenena con NaN", () => {
  for (const [W, H] of [[1200, 0], [0, 800], [0, 0]]) {
    const c = anchoredCenter({ fx: 13, fy: 9 }, 300, 200, W, H, 40, 30, 2);
    assert.ok(Number.isFinite(c.x) && Number.isFinite(c.y), `${W}x${H}: ${c.x},${c.y}`);
    assert.deepEqual(c, { x: 13, y: 9 }, "lo señalado se conserva como centro");
  }
  assert.deepEqual(clampCenter({ x: 99, y: -3 }, 40, 30, 0, 800, 2), { x: 40, y: 0 });
  assert.deepEqual(clampCenter({ x: NaN, y: NaN }, 40, 30, 1200, 800, 2), { x: 20, y: 15 });
});

test("setZoom sin alto conserva el centro y rechaza valores no finitos", () => {
  const v = vista({ map: mapa(), chars: foco, session: { focusId: "p1" }, H: 0 });
  v.center = { x: 5, y: 6 };
  v.setZoom(2, { fx: 30, fy: 20, px: 100, py: 0 });
  assert.equal(v.zoom, 2);
  assert.deepEqual(v.center, { x: 5, y: 6 }, "el centro que había se queda");
  v.center = null;
  v.setZoom(3, { fx: 30, fy: 20, px: 100, py: 0 });
  assert.deepEqual(v.center, { x: 30, y: 20 }, "sin centro, vale lo señalado");
  let avisos = 0;
  v.opts.onZoom = () => avisos++;
  for (const malo of [NaN, Infinity, -Infinity]) v.setZoom(malo);
  assert.equal(v.zoom, 3);
  assert.deepEqual(v.center, { x: 30, y: 20 });
  assert.equal(avisos, 0);
});

test("el primer acercamiento desde la cámara acerca, no aleja", () => {
  const casos = [
    ["seguir a la party", vista({ map: mapa(), chars: foco, session: { focusId: "p1" } })],
    ["seguir a mi personaje", Object.assign(
      vista({ map: mapa(), chars: foco, you: "p1" }), { followMe: true })],
    ["sala encuadrada", vista({ map: mapa({ roomFrame: { x: 15, y: 11, w: 10, h: 8 } }), chars: foco, session: { focusId: "p1" } })],
    ["partyZoom del DM", vista({ map: mapa({ camera: "full", partyZoom: 2 }), chars: foco })]
  ];
  for (const [nombre, v] of casos) {
    v.draw();
    const antes = v._geom.cell, zoomAntes = v.effectiveZoom();
    assert.ok(zoomAntes > 1.5, `${nombre}: zoom efectivo ${zoomAntes}`);
    v.zoomBy(1.3);
    assert.ok(v.zoom > zoomAntes, `${nombre}: ${zoomAntes} -> ${v.zoom}`);
    assert.ok(v._geom.cell > antes, `${nombre}: celda ${antes} -> ${v._geom.cell}`);
    v.fitZoom();
    assert.equal(v.zoom, 1);
    assert.equal(v.center, null);
    assert.ok(near(v._geom.cell, antes, 1e-6), `${nombre}: al volver, celda ${v._geom.cell} != ${antes}`);
    v.zoomBy(1 / 1.3);
    assert.ok(v.zoom > 1 && v.zoom < zoomAntes, `${nombre}: alejar ${v.zoom}`);
    assert.ok(v._geom.cell < antes, `${nombre}: alejar celda ${v._geom.cell} !< ${antes}`);
  }
});

test("la rueda desde la cámara deja lo señalado bajo el cursor", () => {
  const v = vista({ map: mapa(), chars: foco, session: { focusId: "p1" } });
  const anchor = v.toCell(900, 250);
  anchor.px = 900; anchor.py = 250;
  const antes = v._geom.cell;
  v.zoomBy(wheelZoomFactor(-100), anchor);
  assert.ok(v._geom.cell > antes);
  const x = v._geom.originX + anchor.fx * v._geom.cell;
  const y = v._geom.originY + anchor.fy * v._geom.cell;
  assert.ok(near(x, 900, 1e-6) && near(y, 250, 1e-6), `ancla en ${x},${y}`);
});

test("una cámara más cerrada que el zoom máximo deja acercar más que ella", () => {
  const v = vista({ map: mapa({ cols: 60, followSpan: 4 }), chars: foco, session: { focusId: "p1" } });
  assert.equal(v.effectiveZoom(), 15);
  const antes = v._geom.cell;
  v.zoomBy(1.3);
  assert.equal(v.zoom, 19.5, "acercar acerca también desde una cámara muy cerrada");
  assert.ok(v._geom.cell > antes);
  v.zoomBy(1 / 1.3);
  assert.ok(near(v.zoom, 15), "se puede volver al encuadre de la cámara");
  for (let i = 0; i < 5; i++) v.zoomBy(1.3);
  assert.equal(v.zoom, 22.5, "el tope es vez y media el encuadre de la cámara");
});

test("el DM a zoom 1 ve el mapa entero y acerca desde ahí", () => {
  const v = vista({ mode: "dm", map: mapa(), chars: foco });
  assert.equal(v.effectiveZoom(), 1);
  assert.equal(v._geom.cropW, 40);
  v.zoomBy(1.25);
  assert.equal(v.zoom, 1.25);
  assert.deepEqual(v.center, { x: 20, y: 15 });
  v.zoomBy(1 / 1.25);
  assert.equal(v.zoom, 1, "alejar se para en el mapa entero");
  assert.equal(v._geom.cell, 800 / 30);
  v.zoomBy(1 / 1.25);
  assert.equal(v.zoom, 1, "y no sigue alejando");
  v.fitZoom();
  assert.equal(v.center, null);
  assert.equal(v._geom.cropW, 40);
});

test("dedos en el mismo punto no rompen el pellizco", () => {
  assert.equal(pinchDistance({ x: 10, y: 10 }, { x: 10, y: 10 }), 24);
  const v = vista({ map: mapa(), chars: foco, session: { focusId: "p1" } });
  const efectivo = v.effectiveZoom();
  v.touches = new Map([[1, { x: 600, y: 400 }], [2, { x: 600, y: 400 }]]);
  v.startPinch();
  v.movePinch();
  assert.ok(Number.isFinite(v.zoom) && near(v.zoom, efectivo), `zoom ${v.zoom}`);
  assert.ok(Number.isFinite(v.center.x) && Number.isFinite(v.center.y));
  v.touches.set(2, { x: 648, y: 400 });
  v.movePinch();
  assert.ok(near(v.zoom, efectivo * 2, 1e-9), `zoom ${v.zoom}`);
});

test("cambiar de mapa no deja un centro viejo con zona muerta al arrastrar", () => {
  const v = vista({ mode: "dm", map: mapa(), chars: foco });
  v.setZoom(2);
  v.center = { x: 35, y: 25 };
  v.set({ map: mapa({ id: "m2", cols: 12, rows: 10 }), chars: [], session: null });
  assert.equal(v.center, null);
  const desde = v.currentCenter();
  assert.ok(desde.x >= 0 && desde.x <= 12 && desde.y >= 0 && desde.y <= 10, `desde ${desde.x},${desde.y}`);
  const lejos = v.pannedCenter(desde, -100000, -100000);
  assert.deepEqual(lejos, { x: 12, y: 10 }, "arrastrando se para en el borde del mapa, sin perder el plano");
  const vuelta = v.pannedCenter(lejos, 10, 10);
  assert.ok(vuelta.x < lejos.x && vuelta.y < lejos.y, "al volver se mueve enseguida, sin zona muerta");
  v.center = { x: 99, y: 99 };
  v.set({ map: mapa({ id: "m2", cols: 12, rows: 10 }), chars: [], session: null });
  assert.deepEqual(v.center, { x: 12, y: 10 });
});

test("zoomForCrop traduce el recorte de la cámara a zoom", () => {
  assert.equal(zoomForCrop(40, 18), 40 / 18);
  assert.equal(zoomForCrop(40, 0), 1);
  assert.equal(zoomForCrop(40, NaN), 1);
});

test("alejar desde la cámara nunca acerca ni tiene pasos muertos", () => {
  for (const [W, H] of [[1200, 800], [768, 1024]]) {
    const v = vista({ map: mapa(), chars: foco, session: { focusId: "p1" }, W, H });
    let cell = v._geom.cell;
    for (let i = 0; i < 8; i++) {
      v.zoomBy(1 / 1.3);
      assert.ok(v._geom.cell <= cell + 1e-9, `${W}x${H} paso ${i}: ${cell} -> ${v._geom.cell}`);
      if (v.zoom > 1) assert.ok(v._geom.cell < cell, `${W}x${H} paso ${i} muerto en ${cell}`);
      cell = v._geom.cell;
    }
    assert.equal(v.zoom, 1, "se para en el mapa entero");
    assert.equal(v.manualZoom, true, "cruzar 1 no devuelve a la cámara");
    assert.ok(near(cell, Math.min(W / 40, H / 30), 1e-9), "mapa entero encajado");
    v.fitZoom();
    assert.equal(v.manualZoom, false);
    assert.ok(v._geom.cell > cell, "«Todo» sí vuelve a la cámara");
  }
});

test("una cámara más ancha que el mapa entero acerca y aleja sin saltar", () => {
  const v = vista({ map: mapa({ camera: "full", partyZoom: 0.5 }), chars: foco });
  assert.equal(v.effectiveZoom(), 0.5);
  const antes = v._geom.cell;
  v.zoomBy(1 / 1.3);
  assert.equal(v.effectiveZoom(), 0.5, "alejar se para en el encuadre de la cámara");
  assert.equal(v.manualZoom, false, "y no suelta la cámara");
  assert.ok(near(v._geom.cell, antes, 1e-9));
  v.fitZoom();
  v.zoomBy(1.3);
  assert.ok(near(v.zoom, 0.65), `zoom ${v.zoom}`);
  assert.ok(v._geom.cell > antes, "acercar desde menos de 1 acerca");
  v.zoomBy(1 / 1.3);
  assert.ok(near(v.zoom, 0.5), "y vuelve sin saltar a la cámara");
  assert.equal(v.manualZoom, true);
});

test("alejar sin poder alejar no suelta la cámara ni recentra", () => {
  const v = vista({ map: mapa({ camera: "full", partyZoom: 1 }), chars: foco });
  assert.equal(v.effectiveZoom(), 1);
  v.zoomBy(1 / 1.3);
  assert.equal(v.manualZoom, false);
  assert.equal(v.center, null);
  assert.equal(v.effectiveZoom(), 1);
  v.set({ map: mapa({ camera: "follow" }), chars: foco, session: { focusId: "p1" } });
  assert.equal(v.manualZoom, false, "la cámara nueva del DM se sigue");
  assert.ok(near(v.effectiveZoom(), 2.5), `efectivo ${v.effectiveZoom()}`);
  v.zoomBy(1.3);
  assert.equal(v.manualZoom, true, "acercar desde la cámara sí la suelta");
  assert.ok(near(v.zoom, 3.25));

  const sala = vista({ map: mapa({ roomFrame: { x: 0, y: 0, w: 39, h: 29 } }), chars: foco, session: { focusId: "p1" } });
  const efectivo = sala.effectiveZoom();
  assert.ok(near(efectivo, 0.9677, 1e-4), `efectivo ${efectivo}`);
  assert.deepEqual({ x: sala._geom.cx, y: sala._geom.cy }, { x: 19.5, y: 14.5 });
  sala.zoomBy(1 / 1.3);
  assert.equal(sala.manualZoom, false);
  assert.equal(sala.center, null);
  assert.ok(near(sala.effectiveZoom(), efectivo));
  assert.deepEqual({ x: sala._geom.cx, y: sala._geom.cy }, { x: 19.5, y: 14.5 }, "el centro de la sala no salta al del mapa");
  sala.zoomBy(1.3);
  assert.equal(sala.manualZoom, true, "acercar desde la sala sí la suelta");
  assert.ok(sala.zoom > efectivo);

  const dedos = vista({ map: mapa(), chars: foco, session: { focusId: "p1" } });
  dedos.touches = new Map([[1, { x: 550, y: 400 }], [2, { x: 650, y: 400 }]]);
  dedos.startPinch();
  dedos.touches.set(1, { x: 650, y: 400 });
  dedos.touches.set(2, { x: 750, y: 400 });
  dedos.movePinch();
  assert.equal(dedos.manualZoom, true, "desplazar con dos dedos sin acercar sí desplaza");
  assert.ok(near(dedos._geom.cx, 19, 1e-6), `centro ${dedos._geom.cx}`);
});

test("con la pestaña oculta se parte del último encuadre de la cámara", () => {
  const v = vista({ map: mapa(), chars: foco, session: { focusId: "p1" } });
  assert.equal(v.effectiveZoom(), 2.5);
  v.canvas.getBoundingClientRect = () => ({ width: 0, height: 0, left: 0, top: 0 });
  v.draw();
  assert.equal(v._geom, null);
  v.zoomBy(1 / 1.3);
  assert.ok(near(v.zoom, 2.5 / 1.3), `zoom ${v.zoom}`);
  const w = vista({ map: mapa(), chars: foco, session: { focusId: "p1" } });
  w.effectiveZoom();
  w.canvas.getBoundingClientRect = () => ({ width: 0, height: 0, left: 0, top: 0 });
  w.data.map = mapa({ followSpan: 10 });
  w.draw();
  w.zoomBy(1 / 1.3);
  assert.equal(w.manualZoom, false);
  assert.equal(w.zoom, 1);
});

test("un redimensionado sin fotograma no ancla con la geometría vieja", () => {
  const v = vista({ map: mapa(), chars: foco, session: { focusId: "p1" } });
  assert.equal(v.effectiveZoom(), 2.5);
  v.canvas.getBoundingClientRect = () => ({ width: 600, height: 800, left: 0, top: 0 });
  assert.ok(near(v.effectiveZoom(), 40 / 18), `efectivo ${v.effectiveZoom()}`);
  assert.equal(v._geom.W, 600);
});

test("el botón + tras tocar el suelo acerca desde el centro que se ve", () => {
  const dm = vista({ mode: "dm", map: mapa(), chars: foco });
  dm.setZoom(3, { fx: 2, fy: 2, px: 600, py: 400 });
  dm.zoomBy(1 / 3);
  assert.equal(dm.zoom, 1);
  assert.deepEqual({ x: dm._geom.cx, y: dm._geom.cy }, { x: 20, y: 15 });
  dm.zoomBy(1.3);
  assert.deepEqual(dm.center, { x: 20, y: 15 }, "no salta a la esquina guardada");
  assert.deepEqual({ x: dm._geom.cx, y: dm._geom.cy }, { x: 20, y: 15 });

  const pan = vista({ mode: "dm", map: mapa(), chars: foco });
  pan.setZoom(2);
  pan.zoomBy(0.5);
  pan.center = pan.pannedCenter(pan.currentCenter(), -600, -400);
  pan.draw();
  assert.deepEqual(pan.center, { x: 20, y: 15 });
  pan.zoomBy(1.3);
  assert.deepEqual({ x: pan._geom.cx, y: pan._geom.cy }, { x: 20, y: 15 });

  const jug = vista({ map: mapa(), chars: foco, session: { focusId: "p1" } });
  jug.touches = new Map([[1, { x: 100, y: 100 }], [2, { x: 300, y: 100 }]]);
  jug.startPinch();
  jug.touches.set(2, { x: 120, y: 100 });
  jug.movePinch();
  assert.equal(jug.zoom, 1);
  jug.zoomBy(1.3);
  assert.deepEqual({ x: jug._geom.cx, y: jug._geom.cy }, { x: 20, y: 15 });

  const ancha = vista({ map: mapa({ camera: "full", partyZoom: 0.5 }), chars: foco });
  ancha.zoomBy(1 / 1.3);
  assert.equal(ancha.effectiveZoom(), 0.5);
  assert.equal(ancha.manualZoom, false);
  ancha.zoomBy(1.3);
  ancha.zoomBy(1.3);
  assert.ok(near(ancha.zoom, 0.845), `zoom ${ancha.zoom}`);
  assert.deepEqual({ x: ancha._geom.cx, y: ancha._geom.cy }, { x: 20, y: 15 });
});

test("acercar durante el deslizamiento a la sala no está muerto ni salta después", () => {
  const v = vista({ map: mapa({ roomFrame: { x: 15, y: 11, w: 10, h: 8 } }), chars: foco, session: { focusId: "p1" } });
  v._crop = { key: "vieja", mapId: "m1", from: { cx: 20, cy: 15, cropW: 40, cropH: 30 }, t0: performance.now(), last: { cx: 20, cy: 15, cropW: 40, cropH: 30 } };
  v.draw();
  const antes = v._geom.cell;
  v.zoomBy(1.3);
  assert.ok(v._geom.cell > antes * 1.29, `celda ${antes} -> ${v._geom.cell}`);
  const tras = v._geom.cell;
  v.draw();
  assert.ok(near(v._geom.cell, tras, 1e-9), "el fotograma siguiente no salta");
});

test("cambiar de mapa no deja el + ni el - muertos", () => {
  const v = vista({ map: mapa({ cols: 60, followSpan: 4 }), chars: foco, session: { focusId: "p1" } });
  v.zoomBy(1.3);
  v.zoomBy(1.3);
  assert.equal(v.zoom, 22.5);
  v.set({ map: mapa({ id: "m2" }), chars: foco, session: { focusId: "p1" } });
  const antes = v._geom.cell;
  v.zoomBy(1.3);
  assert.ok(v.zoom > 22.5 && v._geom.cell > antes, `zoom ${v.zoom}`);
  const w = vista({ map: mapa({ camera: "full", partyZoom: 0.5 }), chars: foco });
  w.zoomBy(1.3);
  assert.ok(near(w.zoom, 0.65));
  w.set({ map: mapa({ id: "m2" }), chars: foco, session: { focusId: "p1" } });
  w.zoomBy(1 / 1.3);
  assert.ok(w.zoom < 0.65, `zoom ${w.zoom}`);
});

test("cambiar de mapa no abre el suelo por debajo del mapa entero", () => {
  const v = vista({ map: mapa(), chars: foco, session: { focusId: "p1" } });
  for (let i = 0; i < 10; i++) v.zoomBy(1 / 1.3);
  assert.equal(v.zoom, 1);
  for (const id of ["m2", "m3"]) {
    v.set({ map: mapa({ id }), chars: foco, session: { focusId: "p1" } });
    v.zoomBy(1 / 1.3);
    assert.equal(v.zoom, 1, `en ${id} alejar no baja del mapa entero`);
  }
  const w = vista({ map: mapa({ camera: "full", partyZoom: 0.5 }), chars: foco });
  w.zoomBy(1.3);
  assert.ok(near(w.zoom, 0.65));
  w.set({ map: mapa({ id: "m2", camera: "full", partyZoom: 0.5 }), chars: foco });
  w.zoomBy(1 / 1.3);
  assert.ok(near(w.zoom, 0.5), "se puede volver al encuadre ancho que traía");
  w.set({ map: mapa({ id: "m3", camera: "full", partyZoom: 0.5 }), chars: foco });
  w.zoomBy(1 / 1.3);
  assert.ok(near(w.zoom, 0.5), "y cambiar otra vez no abre más suelo");
  const x = vista({ map: mapa({ camera: "full", partyZoom: 0.5 }), chars: foco });
  x.zoomBy(1.3);
  x.zoomBy(1.3);
  x.zoomBy(1.3);
  assert.ok(x.zoom > 1);
  x.set({ map: mapa({ id: "m2" }), chars: foco, session: { focusId: "p1" } });
  for (let i = 0; i < 5; i++) x.zoomBy(1 / 1.3);
  assert.equal(x.zoom, 1, "con zoom traído mayor que 1 el suelo nuevo es el mapa entero");
});

test("lo señalado se queda bajo el cursor sin que el centro salga del mapa", () => {
  let peor = 0, casos = 0;
  for (const [W, H] of [[1200, 800], [768, 1024], [900, 800]]) {
    for (const zoom of [1.2, 2, 4, 10]) {
      const { cell, cropW, cropH } = manualCrop(40, 30, W, H, zoom);
      for (let fx = 0; fx <= 40; fx += 2) for (let fy = 0; fy <= 30; fy += 2) {
        for (const px of [0, W * 0.1, W / 2, W * 0.9, W]) for (const py of [0, H * 0.1, H / 2, H * 0.9, H]) {
          const c = anchoredCenter({ fx, fy }, px, py, W, H, 40, 30, zoom);
          assert.ok(c.x >= 0 && c.x <= 40 && c.y >= 0 && c.y <= 30,
            `centro fuera del mapa: ${c.x},${c.y}`);
          const deseado = { x: fx - (px - W / 2) / cell, y: fy - (py - H / 2) / cell };
          if (cropW <= 28 && cropH <= 21 && deseado.x >= 0 && deseado.x <= 40 && deseado.y >= 0 && deseado.y <= 30) {
            const err = Math.hypot(W / 2 + (fx - c.x) * cell - px, H / 2 + (fy - c.y) * cell - py);
            if (err > peor) peor = err;
          }
          casos++;
        }
      }
    }
  }
  assert.ok(peor < 1e-6, `${casos} casos, peor error ${peor}px`);
  assert.deepEqual(clampCenter({ x: 9999, y: -9999 }, 40, 30, 1200, 800, 2), { x: 40, y: 0 });
});

test("arrastrar en modo cámara desplaza el mapa y suelta la cámara", () => {
  const v = vista({ map: mapa(), chars: foco, session: { focusId: "p1" } });
  assert.equal(v.manualZoom, false);
  const desde = v.currentCenter();
  assert.equal(v.beginManualPan(desde), true);
  v.center = v.pannedCenter(desde, -300, 0);
  v.draw();
  assert.equal(v.manualZoom, true);
  assert.ok(v._geom.cx > desde.x, `centro ${desde.x} -> ${v._geom.cx}`);
  assert.ok(near(v.zoom, 2.5), "parte del encuadre de la cámara");
  v.fitZoom();
  assert.equal(v.manualZoom, false);
  const fija = vista({ map: mapa({ playerZoom: false }), chars: foco, session: { focusId: "p1" } });
  assert.equal(fija.beginManualPan(fija.currentCenter()), false);
  assert.equal(fija.manualZoom, false);
});

test("un tercer dedo no hace saltar el pellizco y arrastrar suelta la cámara", () => {
  const handlers = {};
  globalThis.ResizeObserver = class { observe() {} disconnect() {} };
  globalThis.document = { addEventListener() {}, dispatchEvent() {} };
  const canvas = {
    width: 1200, height: 800, style: {}, parentElement: null, isConnected: true,
    getContext: () => ({}),
    getBoundingClientRect: () => ({ width: 1200, height: 800, left: 0, top: 0 }),
    setPointerCapture() {},
    addEventListener: (name, fn) => { handlers[name] = fn; }
  };
  const v = new MapView(canvas, { mode: "party" });
  v.data = { map: mapa(), chars: foco, session: { focusId: "p1" }, you: "p1" };
  v.draw = () => { v._geom = v.geometry(); };
  v.draw();
  const down = (id, x, y) => handlers.pointerdown({ pointerType: "touch", pointerId: id, clientX: x, clientY: y, button: 0 });
  const move = (id, x, y) => handlers.pointermove({ pointerType: "touch", pointerId: id, clientX: x, clientY: y });
  const up = id => handlers.pointerup({ pointerType: "touch", pointerId: id, clientX: 0, clientY: 0 });

  down(1, 550, 400);
  down(2, 650, 400);
  move(2, 665, 400);
  const zoomDos = v.zoom, celdaDos = v._geom.cell;
  down(3, 900, 400);
  move(3, 950, 400);
  assert.equal(v.zoom, zoomDos, "el tercer dedo no toca el zoom");
  up(3);
  assert.equal(v.zoom, zoomDos, "soltar el tercero tampoco salta");
  move(2, 680, 400);
  assert.ok(near(v.zoom, zoomDos * 130 / 115, 1e-9), `zoom ${zoomDos} -> ${v.zoom}`);
  assert.ok(v._geom.cell > celdaDos);
  up(2);
  up(1);

  v.fitZoom();
  assert.equal(v.manualZoom, false);
  const cxAntes = v._geom.cx;
  down(1, 200, 200);
  move(1, 300, 200);
  assert.equal(v.manualZoom, true, "arrastrar suelta la cámara");
  assert.ok(v._geom.cx < cxAntes, `centro ${cxAntes} -> ${v._geom.cx}`);
  up(1);
});

function centro(v, id) {
  const c = v.data.chars.find(x => x.id === id);
  for (let y = 0; y < 800; y += 4) for (let x = 0; x < 1200; x += 4) {
    const p = v.toCell(x, y);
    if (p && p.x === c.mx && p.y === c.my) return { x: x + 6, y: y + 6 };
  }
}
function conGestos({ mode = "party", opts = {} } = {}) {
  const handlers = {}, win = {}, doc = {}, quitados = [];
  globalThis.cancelAnimationFrame = () => {};
  globalThis.ResizeObserver = class { observe() {} disconnect() {} };
  globalThis.window = { devicePixelRatio: 1,
    addEventListener: (n, f) => { (win[n] ||= []).push(f); },
    removeEventListener: (n, f) => quitados.push(["window", n, f]) };
  globalThis.document = { hidden: false,
    addEventListener: (n, f) => { (doc[n] ||= []).push(f); },
    removeEventListener: (n, f) => quitados.push(["document", n, f]),
    dispatchEvent() {} };
  const canvas = {
    width: 1200, height: 800, style: {}, parentElement: null, isConnected: true,
    getContext: () => ({}),
    getBoundingClientRect: () => ({ width: 1200, height: 800, left: 0, top: 0 }),
    setPointerCapture() {},
    addEventListener: (name, fn) => { handlers[name] = fn; },
    removeEventListener: (name, fn) => quitados.push(["canvas", name, fn])
  };
  const v = new MapView(canvas, { mode, ...opts });
  v.data = { map: mapa(), chars: foco, session: { focusId: "p1" }, you: "p1" };
  v.draw = () => { v._geom = v.geometry(); };
  v.draw();
  const ev = (pointerType, pointerId, x, y, extra = {}) =>
    ({ pointerType, pointerId, clientX: x, clientY: y, button: 0, preventDefault() {}, ...extra });
  return { v, handlers, win, doc, canvas, ev, quitados };
}

test("pellizcar a mitad de herramienta la cancela y no la finaliza al soltar", () => {
  let dibujos = 0;
  const d = conGestos({ opts: { onDrawing: () => dibujos++ } });
  d.v.tool = "draw";
  d.handlers.pointerdown(d.ev("touch", 1, 300, 300));
  d.handlers.pointermove(d.ev("touch", 1, 350, 320));
  d.handlers.pointerdown(d.ev("touch", 2, 500, 300));
  assert.equal(d.v.stroke, null, "el segundo dedo cancela el trazo");
  d.handlers.pointermove(d.ev("touch", 2, 550, 300));
  d.handlers.pointerup(d.ev("touch", 2, 550, 300));
  d.handlers.pointerup(d.ev("touch", 1, 350, 320));
  assert.equal(dibujos, 0, "soltar los dedos no manda el dibujo");

  let medidas = 0;
  const m = conGestos({ opts: { onMeasureEnd: () => medidas++ } });
  m.v.tool = "measure";
  m.handlers.pointerdown(m.ev("touch", 1, 300, 300));
  m.handlers.pointerdown(m.ev("touch", 2, 500, 300));
  m.handlers.pointerup(m.ev("touch", 2, 500, 300));
  m.handlers.pointerup(m.ev("touch", 1, 300, 300));
  assert.equal(medidas, 0);
  assert.equal(m.v.measure, null);

  let pintadas = 0;
  const p = conGestos({ mode: "dm", opts: { onPaintCell: () => pintadas++ } });
  p.v.tool = "cell";
  p.handlers.pointerdown(p.ev("touch", 1, 300, 300));
  assert.equal(pintadas, 1);
  p.handlers.pointerdown(p.ev("touch", 2, 500, 300));
  p.handlers.pointermove(p.ev("touch", 2, 700, 500));
  p.handlers.pointerup(p.ev("touch", 2, 700, 500));
  p.handlers.pointerup(p.ev("touch", 1, 300, 300));
  assert.equal(pintadas, 1, "el pellizco no pinta");
  assert.equal(p.v.painting, null);

  let muros = 0;
  const w = conGestos({ mode: "dm", opts: { onWall: () => muros++ } });
  w.v.tool = "freewall";
  w.handlers.pointerdown(w.ev("touch", 1, 300, 300));
  w.handlers.pointermove(w.ev("touch", 1, 400, 350));
  w.handlers.pointerdown(w.ev("touch", 2, 600, 300));
  w.handlers.pointerup(w.ev("touch", 2, 600, 300));
  w.handlers.pointerup(w.ev("touch", 1, 400, 350));
  assert.equal(muros, 0);
  assert.equal(w.v.wallStroke, null);

  let formas = 0;
  const s = conGestos({ opts: { onShape: () => formas++ } });
  s.v.pending = { kind: "circle", x: 10, y: 10 };
  s.handlers.pointerdown(s.ev("touch", 1, 300, 300));
  assert.equal(s.v.placing, true);
  s.handlers.pointerdown(s.ev("touch", 2, 500, 300));
  s.handlers.pointerup(s.ev("touch", 2, 500, 300));
  s.handlers.pointerup(s.ev("touch", 1, 300, 300));
  assert.equal(formas, 0, "el pellizco no coloca la plantilla");
  assert.equal(s.v.placing, false);
  assert.ok(s.v.pending, "la plantilla sigue pendiente tras el zoom");
});

test("ratón y lápiz durante el pellizco no desplazan ni sueltan la cámara", () => {
  const { v, handlers, ev } = conGestos();
  handlers.pointerdown(ev("touch", 1, 500, 400));
  handlers.pointerdown(ev("touch", 2, 700, 400));
  assert.ok(v.pinch);
  handlers.pointerdown(ev("mouse", 9, 600, 400, { button: 2 }));
  handlers.pointermove(ev("mouse", 9, 800, 400));
  assert.equal(v.pan, null);
  assert.equal(v.manualZoom, false, "el ratón no suelta la cámara");
  handlers.pointerup(ev("mouse", 9, 800, 400));
  assert.ok(v.pinch, "soltar el ratón no toca el pellizco");
  assert.equal(v.touches.size, 2);
  v.tool = "draw";
  let dibujos = 0;
  v.opts.onDrawing = () => dibujos++;
  handlers.pointerdown(ev("pen", 10, 300, 300));
  handlers.pointermove(ev("pen", 10, 400, 350));
  handlers.pointerup(ev("pen", 10, 400, 350));
  assert.equal(v.stroke, null);
  assert.equal(dibujos, 0);
  handlers.wheel({ deltaY: -100, deltaMode: 0, clientX: 600, clientY: 400, ctrlKey: true, preventDefault() {} });
  assert.equal(v.manualZoom, false);
  handlers.pointermove(ev("touch", 2, 760, 400));
  assert.equal(v.manualZoom, true);
  handlers.pointerup(ev("touch", 2, 760, 400));
  handlers.pointerup(ev("touch", 1, 500, 400));
  assert.equal(v.touches.size, 0);
});

test("dos pulsaciones seguidas en la misma ficha avisan de doble; en otra, no", () => {
  for (const [mode, tipo] of [["dm", "mouse"], ["party", "touch"]]) {
    const vistos = [];
    const { v, handlers, ev } = conGestos({ mode, opts: { onToken: (id, e, twice) => vistos.push([id, twice]), onMove() {} } });
    v.rangeFor = () => null;
    v.data.chars = ["p1", "g1", "g2"].map((id, i) => ({ id, mapId: "m1", mx: 18 + i * 2, my: 15 }));
    v.draw();
    const pulsa = id => {
      const { x, y } = centro(v, id);
      handlers.pointerdown(ev(tipo, 1, x, y));
      handlers.pointerup(ev(tipo, 1, x, y));
    };
    pulsa("g1"); pulsa("g1"); pulsa("g2"); pulsa("g1");
    assert.deepEqual(vistos, [["g1", false], ["g1", true], ["g2", false], ["g1", false]], mode);
  }
});

test("soltar el recuadro sin geometría no lanza", () => {
  let celdas = 0;
  const { v, handlers, canvas, ev } = conGestos({ mode: "dm", opts: { onCell: () => celdas++ } });
  v.selection.add("p1");
  handlers.pointerdown(ev("mouse", 1, 300, 300));
  assert.ok(v.band);
  canvas.getBoundingClientRect = () => ({ width: 0, height: 0, left: 0, top: 0 });
  v._geom = null;
  v._lastGeom = null;
  handlers.pointerup(ev("mouse", 1, 300, 300));
  assert.equal(celdas, 0, "sin casilla no se señala ninguna");
  assert.equal(v.band, null);
});

test("cancelar el recuadro devuelve la selección que había", () => {
  const { v, handlers, ev } = conGestos({ mode: "dm" });
  v.selection.add("p1");
  handlers.pointerdown(ev("mouse", 1, 300, 300));
  assert.equal(v.selection.size, 0, "el recuadro limpia al empezar");
  handlers.pointerdown(ev("touch", 2, 500, 300));
  handlers.pointerdown(ev("touch", 3, 700, 300));
  assert.equal(v.band, null);
  assert.deepEqual([...v.selection], ["p1"], "cancelar no elige nada nuevo");
});

test("la rueda sin giro no suelta la cámara", () => {
  const { v, handlers } = conGestos();
  let tragado = false;
  handlers.wheel({ deltaY: 0, deltaMode: 0, deltaX: 120, clientX: 600, clientY: 400, ctrlKey: true, preventDefault: () => { tragado = true; } });
  assert.equal(v.manualZoom, false);
  assert.equal(v.zoom, 1);
  assert.equal(tragado, false, "el gesto horizontal no se traga");
  v.zoomBy(1);
  assert.equal(v.manualZoom, false, "factor 1 no es zoom");
});

test("si el foco se mueve con la pestaña oculta no se acerca desde el centro viejo", () => {
  const v = vista({ map: mapa(), chars: [{ id: "p1", mapId: "m1", mx: 20, my: 15 }], session: { focusId: "p1" } });
  assert.equal(v.effectiveZoom(), 2.5);
  v.canvas.getBoundingClientRect = () => ({ width: 0, height: 0, left: 0, top: 0 });
  v.data.chars[0].mx = 5;
  v.data.chars[0].my = 5;
  v.draw();
  assert.equal(v.effectiveZoom(), null, "la medida de la cámara caduca al moverse el foco");
  v.zoomBy(1.3);
  assert.equal(v.manualZoom, false, "no se adivina un encuadre viejo");
  assert.equal(v.zoom, 1);
});

test("perder el foco u ocultar la pestaña olvida los dedos fantasma", () => {
  const { v, handlers, win, doc, ev } = conGestos();
  handlers.pointerdown(ev("touch", 1, 500, 400));
  handlers.pointerdown(ev("touch", 2, 700, 400));
  assert.equal(v.touches.size, 2);
  win.blur.forEach(f => f());
  assert.equal(v.touches.size, 0);
  assert.equal(v.pinch, null);
  handlers.pointerdown(ev("touch", 3, 500, 400));
  assert.equal(v.touches.size, 1);
  assert.equal(v.pinch, null);
  assert.ok(v.tap, "vuelve a ser un toque normal");
  globalThis.document.hidden = true;
  doc.visibilitychange.forEach(f => f());
  assert.equal(v.touches.size, 0);
  assert.equal(v.tap, null);
});

test("arrastrar la tele no la descuadra de su cámara", async () => {
  const { readFile } = await import("node:fs/promises");
  const fuente = await readFile(new URL("../public/js/screen.js", import.meta.url), "utf8");
  assert.match(fuente, /screen: true/, "la tele se marca como pantalla");
  const tele = conGestos({ opts: { screen: true } });
  const centro = { x: tele.v._geom.cx, y: tele.v._geom.cy };
  tele.handlers.pointerdown(tele.ev("touch", 1, 200, 200));
  tele.handlers.pointermove(tele.ev("touch", 1, 400, 300));
  tele.handlers.pointerup(tele.ev("touch", 1, 400, 300));
  assert.equal(tele.v.manualZoom, false, "arrastrar con el dedo no suelta la cámara");
  assert.deepEqual({ x: tele.v._geom.cx, y: tele.v._geom.cy }, centro);
  tele.handlers.pointerdown(tele.ev("mouse", 2, 200, 200, { button: 2 }));
  tele.handlers.pointermove(tele.ev("mouse", 2, 400, 300));
  tele.handlers.pointerup(tele.ev("mouse", 2, 400, 300, { button: 2 }));
  assert.equal(tele.v.manualZoom, false, "arrastrar con el ratón tampoco");
  assert.deepEqual({ x: tele.v._geom.cx, y: tele.v._geom.cy }, centro);
  assert.equal(tele.v.beginManualPan(centro), false);
  tele.handlers.pointerdown(tele.ev("touch", 3, 500, 400));
  tele.handlers.pointerdown(tele.ev("touch", 4, 700, 400));
  tele.handlers.pointermove(tele.ev("touch", 4, 900, 400));
  tele.handlers.pointerup(tele.ev("touch", 3, 500, 400));
  tele.handlers.pointerup(tele.ev("touch", 4, 900, 400));
  assert.equal(tele.v.manualZoom, false, "pellizcar tampoco suelta la cámara");
  tele.handlers.wheel({ deltaY: -100, deltaMode: 0, clientX: 600, clientY: 400, ctrlKey: true, preventDefault() {} });
  assert.equal(tele.v.manualZoom, false, "la rueda con ctrl tampoco");
  assert.deepEqual({ x: tele.v._geom.cx, y: tele.v._geom.cy }, centro);

  const jugador = conGestos();
  jugador.handlers.pointerdown(jugador.ev("touch", 1, 200, 200));
  jugador.handlers.pointermove(jugador.ev("touch", 1, 400, 300));
  assert.equal(jugador.v.manualZoom, true, "el jugador sí puede arrastrar su mapa");
  jugador.handlers.pointerup(jugador.ev("touch", 1, 400, 300));
});

test("los botones de zoom del jugador tienen nombre accesible", async () => {
  const { readFile } = await import("node:fs/promises");
  const fuente = await readFile(new URL("../public/js/player.js", import.meta.url), "utf8");
  assert.match(fuente, /data-pmap="out" aria-label="Alejar"/);
  assert.match(fuente, /data-pmap="in" aria-label="Acercar"/);
});

test("destroy quita los escuchas globales de la vista", () => {
  const { v, win, doc, quitados } = conGestos();
  const registrados = [
    ...Object.entries(win).flatMap(([n, fs]) => fs.map(f => ["window", n, f])),
    ...Object.entries(doc).flatMap(([n, fs]) => fs.map(f => ["document", n, f]))
  ];
  const canvasHandlers = v._globalListeners.filter(([t]) => t === v.canvas);
  assert.ok(canvasHandlers.length >= 7, "los escuchas del lienzo también se apuntan");
  assert.ok(registrados.some(([, n]) => n === "blur"));
  assert.ok(registrados.filter(([, n]) => n === "visibilitychange").length >= 2);
  v.destroy();
  assert.equal(quitados.length, registrados.length + canvasHandlers.length);
  for (const r of registrados)
    assert.ok(quitados.some(q => q[0] === r[0] && q[1] === r[1] && q[2] === r[2]),
      `sin quitar: ${r[0]} ${r[1]}`);
  v.destroy();
  assert.equal(quitados.length, registrados.length + canvasHandlers.length, "destroy dos veces no quita nada más");
});

test("Mi personaje suelta el zoom manual y recupera la cámara", async () => {
  const { readFile } = await import("node:fs/promises");
  const fuente = await readFile(new URL("../public/js/player.js", import.meta.url), "utf8");
  assert.match(fuente, /enMapa\) \{[\s\S]*?mapView\.fitZoom\(\);\s*mapView\.followMe = !mapView\.followMe;/,
    "el botón sale del modo manual antes de cambiar la cámara");
  const v = vista({ map: mapa(), chars: foco, you: "p1" });
  v.followMe = true;
  v.beginManualPan({ x: 5, y: 5 });
  v.center = { x: 5, y: 5 };
  v.draw();
  assert.equal(v._geom.cx, 5, "arrastrar deja la cámara manual lejos del personaje");
  v.fitZoom();
  v.draw();
  assert.equal(v.manualZoom, false);
  assert.ok(Math.abs(v._geom.cx - 20.5) < 1, `la cámara vuelve al personaje: ${v._geom.cx}`);
});

test("alejar cruzando el tamaño del mapa no hace saltar el centro", () => {
  const v = vista({ mode: "dm", map: mapa(), chars: foco });
  v.setZoom(1.1298);
  v.center = { x: 0, y: 15 };
  v.draw();
  const antes = v._geom.cx;
  v.zoomBy(0.99);
  assert.ok(Math.abs(v._geom.cx - antes) < 1.5, `salto de ${antes} a ${v._geom.cx}`);
  let previo = v._geom.cx;
  for (let i = 0; i < 10; i++) {
    v.zoomBy(0.99);
    assert.ok(Math.abs(v._geom.cx - previo) < 1.5, `paso ${i}: ${previo} a ${v._geom.cx}`);
    previo = v._geom.cx;
  }
});

test("fitZoom olvida la cámara vieja y aterriza en el personaje", () => {
  const chars = [{ id: "p1", mapId: "m1", mx: 5, my: 5 }];
  const v = vista({ map: mapa(), chars, you: "p1" });
  v.followMe = true;
  v.draw();
  v.beginManualPan({ x: 5, y: 5 });
  chars[0].mx = 25; chars[0].my = 15;
  v.fitZoom();
  v.draw();
  assert.ok(Math.abs(v._geom.cx - 25.5) < 1, `centro ${v._geom.cx}, sin barrido desde el sitio viejo`);
});

test("un aviso que solo cambia la charla no repinta el tablero", () => {
  const v = vista({ map: mapa(), chars: foco, session: { focusId: "p1" }, you: "p1" });
  let draws = 0;
  v.draw = () => { draws++; v._geom = v.geometry(); };
  v.set({ map: mapa(), chars: foco, session: { focusId: "p1" }, log: [{ id: "l1", text: "hola" }], you: "p1" });
  assert.equal(draws, 1, "el primer aviso pinta");
  v.set({ map: mapa(), chars: foco.map(c => ({ ...c })), session: { focusId: "p1" }, log: [{ id: "l2", text: "otra" }], you: "p1" });
  assert.equal(draws, 1, "solo cambió la charla");
  v.set({ map: mapa(), chars: [{ ...foco[0], mx: 21 }], session: { focusId: "p1" }, you: "p1" });
  assert.equal(draws, 2, "mover una ficha sí repinta");
});

test("un mapa nuevo con el mismo explorado no repinta el tablero", () => {
  const v = vista({ map: mapa({ explored: ["1,1", "2,1"] }), chars: foco, session: { focusId: "p1" } });
  let draws = 0;
  v.draw = () => { draws++; v._geom = v.geometry(); };
  v.set({ map: mapa({ explored: ["1,1", "2,1"] }), chars: foco, session: { focusId: "p1" } });
  assert.equal(draws, 1, "el primer aviso pinta");
  v.set({ map: mapa({ explored: ["1,1", "2,1"] }), chars: foco, session: { focusId: "p1" } });
  assert.equal(draws, 1, "el mismo contenido no repinta");
  v.set({ map: mapa({ explored: ["1,1", "2,1", "3,1"] }), chars: foco, session: { focusId: "p1" } });
  assert.equal(draws, 2, "explorar una casilla nueva sí repinta");
});

test("cambiar la preferencia de menos movimiento repinta el mapa", () => {
  const hadMM = globalThis.matchMedia;
  let change = null, matches = false;
  globalThis.matchMedia = () => ({
    get matches() { return matches; },
    addEventListener(name, fn) { if (name === "change") change = fn; },
    removeEventListener() {}
  });
  try {
    const d = conGestos();
    let draws = 0;
    d.v.draw = () => { draws++; d.v._geom = d.v.geometry(); };
    matches = true;
    change({ matches: true });
    assert.equal(draws, 1, "el cambio de preferencia repinta al momento");
    assert.equal(d.v.still(), true);
    d.v.destroy();
  } finally {
    if (hadMM === undefined) delete globalThis.matchMedia; else globalThis.matchMedia = hadMM;
  }
});
