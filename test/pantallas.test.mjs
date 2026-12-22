import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { partyFocus, MapView } from "../public/js/map.js";

const src = p => readFile(new URL("../public/" + p, import.meta.url), "utf8");
const mapa = extra => ({ id: "m1", cols: 40, rows: 30, camera: "follow", followSpan: 12, partyZoom: 1, playerZoom: true, ...extra });

test("partyFocus: el centro del recuadro que cubre a la party del plano", () => {
  const chars = [
    { id: "a", kind: "pc", mapId: "m1", mx: 30, my: 20 },
    { id: "b", kind: "pc", mapId: "m1", mx: 34, my: 26 },
    { id: "g", kind: "npc", mapId: "m1", mx: 0, my: 0 },        // los monstruos no cuentan
    { id: "c", kind: "pc", mapId: "m2", mx: 1, my: 1 },         // ni quien está en otro plano
    { id: "d", kind: "pc", mapId: "m1", mx: null, my: null }    // ni quien no está colocado
  ];
  assert.deepEqual(partyFocus(chars, mapa()), { x: 32.5, y: 23.5 });
  assert.deepEqual(partyFocus([], mapa()), { x: 20, y: 15 }, "sin party, el centro del plano");
  assert.deepEqual(partyFocus(undefined, mapa()), { x: 20, y: 15 });
});

globalThis.window = globalThis.window || { devicePixelRatio: 1 };
function vista({ map, chars = [], session = null, W = 800, H = 600 }) {
  const v = Object.create(MapView.prototype);
  Object.assign(v, {
    mode: "party", opts: {}, zoom: 1, manualZoom: false, _zoomFloor: 1, _zoomCap: 10, _cameraZoom: null, center: null,
    _geom: null, _crop: null, _cam: null, data: { map, chars, session, you: null },
    _hp: new Map(), _abs: new Map(), _marks: new Map(), _floats: [], _lastNow: undefined,
    canvas: { width: W, height: H, getBoundingClientRect: () => ({ width: W, height: H, left: 0, top: 0 }), setPointerCapture() {} }
  });
  return v;
}

test("la cámara que sigue, sin nadie a quien seguir, encuadra a la party y no el centro", () => {
  const chars = [{ id: "a", kind: "pc", mapId: "m1", mx: 33, my: 24 }, { id: "b", kind: "pc", mapId: "m1", mx: 35, my: 26 }];
  const g = vista({ map: mapa(), chars, session: { focusId: null } }).geometry();
  const px = x => g.originX + x * g.cell, py = y => g.originY + y * g.cell;
  for (const c of chars) {
    assert.ok(px(c.mx) >= 0 && px(c.mx + 1) <= g.W, `${c.id} en horizontal: ${px(c.mx)}`);
    assert.ok(py(c.my) >= 0 && py(c.my + 1) <= g.H, `${c.id} en vertical: ${py(c.my)}`);
  }
  assert.ok(g.cx > 20 && g.cy > 15, "el encuadre se ha ido hacia la party");
});

test("un foco que está en otro plano tampoco deja la cámara en el centro", () => {
  const chars = [{ id: "a", kind: "pc", mapId: "m1", mx: 34, my: 25 }, { id: "z", kind: "pc", mapId: "m2", mx: 2, my: 2 }];
  const g = vista({ map: mapa(), chars, session: { focusId: "z" } }).geometry();
  assert.ok(g.cx > 20 && g.cy > 15, `centro ${g.cx},${g.cy}`);
});

test("el mapa del jugador: la vista flota dentro del tablero y la pantalla completa va con ella", async () => {
  const p = await src("js/player.js");
  const board = p.slice(p.indexOf('<div class="board">'), p.indexOf("</div>\n      </div>`;"));
  for (const what of ["in", "out", "fit", "followMe"])
    assert.ok(board.includes(`data-pmap="${what}"`), `${what} dentro del tablero`);
  assert.match(p, /\$\("\.map-float", board\)\.appendChild\(fullBtn\)/, "el botón de pantalla completa de fullscreen.js, no otro");
  assert.doesNotMatch(p, /pantalla-completa\.js/);
  for (const t of ["token", "measure", "ping", "draw"])
    assert.match(p, new RegExp(`data-ptool="${t}"[^>]*aria-label="[^"]+"`), `${t} tiene nombre aunque se vea solo el icono`);
  assert.match(p, /function fitMapPane\(\)/);
});

test("la hoja de estilos: tablas de la ficha en dos líneas y el mapa a todo lo ancho", async () => {
  const css = await src("css/mesa.css");
  assert.match(css, /\.sheet-panel \{ container-type: inline-size; container-name: sheetpanel; \}/);
  assert.match(css, /@container sheetpanel \(max-width: 480px\)/);
  assert.match(css, /\.player-shell\.pane-map \{ max-width: none;/);
  assert.doesNotMatch(css, /\.id small \.st-name/, "la subclase usa st-subname: st-name es la celda del nombre en las tablas");
  const dm = await src("js/dm.js");
  assert.match(dm, /class="st-subname"/);
});

test("el service worker pregunta siempre al servidor por el código", async () => {
  const sw = await src("sw.js");
  assert.match(sw, /fetch\(req, \{ cache: "no-cache" \}\)/);
});
