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

const withBrowserGlobals = async (fn) => {
  const keys = ["location", "localStorage", "sessionStorage", "window", "addEventListener", "removeEventListener", "document", "setInterval"];
  const saved = Object.fromEntries(keys.map(k => [k, { own: Object.prototype.hasOwnProperty.call(globalThis, k), value: globalThis[k] }]));
  const storage = new Map();
  globalThis.location = { hostname: "localhost", search: "", href: "http://localhost/" };
  globalThis.localStorage = {
    getItem: k => storage.has(k) ? storage.get(k) : null,
    setItem: (k, v) => storage.set(k, String(v)),
    removeItem: k => storage.delete(k)
  };
  globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  globalThis.window = { devicePixelRatio: 1, visualViewport: null, addEventListener() {}, removeEventListener() {} };
  globalThis.addEventListener = () => {};
  globalThis.removeEventListener = () => {};
  globalThis.document = { hidden: false, addEventListener() {}, removeEventListener() {} };
  globalThis.setInterval = () => 0;
  try { return await fn(storage); } finally {
    for (const k of keys) {
      if (saved[k].own) globalThis[k] = saved[k].value;
      else delete globalThis[k];
    }
  }
};

test("volver a la pestaña Mapa varias veces no duplica los clics de seguir y atacar", async () => {
  await withBrowserGlobals(async () => {
    const { bindMapPane } = await import("../public/js/player.js");
    const listeners = [];
    const pane = {
      addEventListener(type, fn) { if (type === "click") listeners.push(fn); },
      contains: () => true,
      querySelectorAll: () => []
    };
    const target = dataset => ({
      dataset,
      setAttribute() {},
      closest(sel) {
        const m = /^\[(data-[\w-]+)\]$/.exec(sel);
        if (!m) return null;
        const key = m[1].replace(/^data-/, "").replace(/-(\w)/g, (_, c) => c.toUpperCase());
        return Object.prototype.hasOwnProperty.call(dataset, key) ? this : null;
      }
    });
    const click = t => listeners.slice().forEach(fn => fn({ target: t }));
    const view = { followMe: false, zoomBy() {}, fitZoom() {}, draw() {} };
    const mine = { id: "pc1", mx: 2, my: 2, mapId: "m1" };
    const doc = { chars: [mine], maps: [{ id: "m1" }], session: {} };
    let attacks = 0;
    const env = {
      view: () => view, me: () => mine, doc: () => doc,
      attack: () => { attacks++; }, setAim() {}, paintAim() {}, toast() {}
    };
    /* Irse a otra pestaña y volver reconstruye el mapa y vuelve a pedir los
       escuchas delegados sobre el mismo panel */
    bindMapPane(pane, env);
    bindMapPane(pane, env);
    click(target({ pmap: "followMe" }));
    assert.equal(view.followMe, true, "seguir al personaje se activa una sola vez");
    click(target({ aim: "attack" }));
    assert.equal(attacks, 1, "solo se abre una ventana de ataque");
  });
});

test("si el ping del asiento no contesta, se conserva el personaje elegido", async () => {
  await withBrowserGlobals(async storage => {
    const seat = { token: "tok-ana", id: "c1", role: "player", charId: "pc1", campaign: "camp1", name: "Ana" };
    storage.set("mesa.sessions", JSON.stringify({ "camp1/player": seat }));
    const { savedSeat } = await import("../public/js/net.js");
    const { seatStillValid } = await import("../public/js/launcher.js");
    assert.deepEqual(savedSeat("camp1", "player"), seat);
    await assert.rejects(seatStillValid(seat, "camp1", async () => null), /Sin conexión/);
    assert.deepEqual(savedSeat("camp1", "player"), seat, "un corte pasajero no borra el asiento");
    assert.equal(await seatStillValid(seat, "camp1", async () => ({ ok: false })), false);
    assert.equal(savedSeat("camp1", "player"), null, "solo se olvida si el servidor lo rechaza");
  });
});

test("si el ping del asiento del DM no contesta, se conserva el asiento del DM", async () => {
  await withBrowserGlobals(async storage => {
    const seat = { token: "tok-dm", id: "c-dm", role: "dm", campaign: "camp1", name: "DM" };
    storage.set("mesa.sessions", JSON.stringify({ "camp1/dm": seat }));
    const { savedSeat } = await import("../public/js/net.js");
    const { dmSeat } = await import("../public/js/launcher.js");
    let joins = 0;
    const joinFn = async () => { joins++; return { token: "nuevo", id: "c2", role: "dm" }; };

    await assert.rejects(dmSeat("camp1", { name: "DM", pingFn: async () => null, joinFn }), /Sin conexión/);
    assert.deepEqual(savedSeat("camp1", "dm"), seat, "un corte pasajero no borra el asiento del DM");
    assert.equal(joins, 0, "no se abre otra sesión si no se sabe si la guardada vale");

    const reused = await dmSeat("camp1", { name: "DM", pingFn: async () => ({ ok: true, campaign: "camp1" }), joinFn });
    assert.equal(reused.token, "tok-dm");
    assert.equal(joins, 0);

    const fresh = await dmSeat("camp1", { name: "DM", pingFn: async () => ({ ok: false }), joinFn });
    assert.equal(fresh.token, "nuevo");
    assert.equal(savedSeat("camp1", "dm").token, "nuevo", "solo se olvida si el servidor lo rechaza");
  });
});
