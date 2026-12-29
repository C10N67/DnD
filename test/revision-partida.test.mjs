/* Lo que salió al jugar una partida entera de prueba: el primero de la
   iniciativa no puede empezar con el movimiento gastado, un jugador solo toca
   la vida de su ficha y una operación mal formada no deja nada a medias. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine } from "../public/js/engine.js";
import { baseFace, emptyDoc, migrate, normalizeBeast, normalizeChar, normalizeMap, normalizeSpell, safeRef, setBaseFaces } from "../public/js/schema.js";
import { imgURL, registerLocalImage } from "../public/js/util.js";

let n = 0;
const rid = () => "x" + (n++);

function table() {
  const doc = emptyDoc();
  const map = doc.maps[0];
  Object.assign(map, { cols: 20, rows: 20, radius: 8 });
  doc.session.showMapToParty = true;
  doc.session.allowPlayerMove = true;
  doc.chars = [
    normalizeChar({ id: "pc1", kind: "pc", name: "Ana", hp: 10, maxHp: 10, speed: 30, mapId: map.id, mx: 2, my: 2 }),
    normalizeChar({ id: "pc2", kind: "pc", name: "Bru", hp: 10, maxHp: 10, speed: 30, mapId: map.id, mx: 2, my: 4 }),
    normalizeChar({ id: "g1", kind: "monster", name: "Goblin", hp: 7, maxHp: 7, mapId: map.id, mx: 6, my: 2 })
  ];
  const eng = createEngine({ rid });
  eng.doc = doc;
  const dm = { id: "c-dm", name: "DM", role: "dm", charId: null };
  const ana = { id: "c-ana", name: "Ana", role: "player", charId: "pc1" };
  const tv = { id: "c-tv", name: "Tele", role: "screen", charId: null };
  return { eng, dm, ana, tv, char: id => eng.doc.chars.find(c => c.id === id) };
}

test("al empezar el combate nadie llega con el movimiento gastado de explorar", async () => {
  const { eng, dm, ana, char } = table();
  await eng.run(ana, [{ type: "token.move", id: "pc1", x: 5, y: 3 }]);
  assert.ok(char("pc1").used.move > 0, "explorando, el paso cuenta");
  await eng.run(dm, [{ type: "session.patch", fields: { combat: { on: true, round: 1, index: 0, order: ["pc1", "g1", "pc2"] } } }]);
  assert.equal(char("pc1").used.move, 0, "el primero empieza su turno entero");
  assert.equal(char("pc1").used.action, false);
});

test("el primero del combate arde al empezar si está en llamas", async () => {
  const { eng, dm, char } = table();
  char("g1").conditions = ["en_llamas"];
  await eng.run(dm, [{ type: "session.patch", fields: { combat: { on: true, round: 1, index: 0, order: ["g1", "pc1"] } } }]);
  assert.ok(char("g1").hp < 7, "pierde vida por el fuego");
  assert.ok(eng.doc.log.some(e => /arde/.test(e.text)));
});

test("retocar un combate ya empezado no vuelve a empezar el turno", async () => {
  const { eng, dm, char } = table();
  await eng.run(dm, [{ type: "session.patch", fields: { combat: { on: true, round: 1, index: 0, order: ["pc1", "g1"] } } }]);
  char("pc1").used = { action: true, bonus: false, reaction: false, move: 15 };
  await eng.run(dm, [{ type: "session.patch", fields: { combat: { on: true, round: 1, index: 0, order: ["pc1", "g1", "pc2"] } } }]);
  assert.equal(char("pc1").used.move, 15);
  assert.equal(char("pc1").used.action, true);
});

test("un jugador solo cambia la vida de su personaje; la tele, ninguna", async () => {
  const { eng, dm, ana, tv, char } = table();
  assert.equal((await eng.run(ana, [{ type: "hp.apply", id: "pc1", damage: 3 }])).error, null);
  assert.equal(char("pc1").hp, 7);
  assert.match((await eng.run(ana, [{ type: "hp.apply", id: "g1", damage: 50 }])).error, /Solo el DM/);
  assert.match((await eng.run(ana, [{ type: "hp.apply", id: "pc2", heal: 5 }])).error, /Solo el DM/);
  assert.match((await eng.run(tv, [{ type: "hp.apply", id: "pc1", heal: 5 }])).error, /Solo el DM/);
  assert.equal(char("g1").hp, 7);
  assert.equal((await eng.run(dm, [{ type: "hp.apply", id: "g1", damage: 2 }])).error, null);
  assert.equal(char("g1").hp, 5);
});

test("una petición de tirada se contesta solo por el propio personaje", async () => {
  const { eng, dm, ana } = table();
  await eng.run(dm, [{ type: "request.set", request: { id: "q1", ids: ["pc1", "pc2"], label: "Percepción" } }]);
  assert.match((await eng.run(ana, [{ type: "request.done", id: "q1", charId: "pc2" }])).error, /tu personaje/);
  assert.deepEqual(eng.doc.session.requests[0].ids, ["pc1", "pc2"]);
  assert.equal((await eng.run(ana, [{ type: "request.done", id: "q1", charId: "pc1" }])).error, null);
  assert.deepEqual(eng.doc.session.requests[0].ids, ["pc2"]);
});

test("una operación mal formada da un error y lo anterior del lote se queda aplicado", async () => {
  const { eng, dm, char } = table();
  const out = await eng.run(dm, [{ type: "hp.apply", id: "g1", damage: 1 }, { type: "shape.add" }, null]);
  assert.ok(out.error);
  assert.equal(out.applied, 1);
  assert.equal(char("g1").hp, 6);
  const bad = await eng.run(dm, [{ type: "char.order", ids: null }]);
  assert.match(bad.error, /no válida/);
});

test("ordenar a los jugadores solo mueve a los de la lista, y solo lo hace el DM", async () => {
  const { eng, dm, ana } = table();
  const ids = () => eng.doc.chars.map(c => c.id).join(" ");
  eng.doc.chars.splice(1, 0, eng.doc.chars.pop());   // pc1 g1 pc2: la criatura, en medio
  assert.match((await eng.run(ana, [{ type: "char.order", ids: ["pc2", "pc1"] }])).error, /Solo el DM/);
  assert.equal((await eng.run(dm, [{ type: "char.order", ids: ["pc2", "ya-no-esta", "pc1"] }])).error, null);
  assert.equal(ids(), "pc2 g1 pc1");
  await eng.run(dm, [{ type: "undo" }]);
  assert.equal(ids(), "pc1 g1 pc2");
});

test("la tele no dibuja áreas en el mapa", async () => {
  const { eng, tv } = table();
  const out = await eng.run(tv, [{ type: "shape.add", shape: { kind: "circle", x: 1, y: 1, r: 2 } }]);
  assert.match(out.error, /pantalla/);
});

test("aplicar 0 de daño no deja una línea rara en el registro", async () => {
  const { eng, dm, char } = table();
  const before = eng.doc.log.length;
  assert.equal((await eng.run(dm, [{ type: "hp.apply", id: "pc1", damage: 0 }])).error, null);
  assert.equal(eng.doc.log.length, before);
  assert.equal(char("pc1").hp, 10);
  await eng.run(dm, [{ type: "hp.apply", id: "pc1", temp: 4 }]);
  assert.match(eng.doc.log.at(-1).text, /gana 4 de vida temporal/);
});

test("ids, retratos y campos numéricos se sanean para que no cuelen HTML ni rutas raras", async () => {
  const { eng, ana } = table();
  const c = normalizeChar({ id: 'x" onmouseover="alert(1)', name: "Ana", avatarId: 'x" onerror="alert(1)' });
  assert.match(c.id, /^[A-Za-z0-9_-]{1,64}$/);
  assert.equal(c.avatarId, "");
  assert.equal(normalizeMap({ id: 'm" onclick="x', imageId: 'y" onerror="z"' }).imageId, "");
  assert.equal(normalizeBeast({ id: 'b"', avatarId: 'x")' }).avatarId, "");
  assert.match(normalizeSpell({ id: 's" onmouseover="x' }).id, /^[A-Za-z0-9_-]{1,64}$/);
  assert.equal(migrate({ chars: [], maps: [], session: { handoutId: 'h" onerror="1' } }).session.handoutId, "");

  assert.equal(imgURL('x" onerror="alert(1)'), "");
  assert.equal(imgURL("javascript:alert(1)"), "");
  assert.equal(imgURL("img/../../x"), "");
  assert.equal(imgURL("0123456789abcdef.webp"), "img/0123456789abcdef.webp");
  assert.equal(imgURL("fotos/Goblin%20rojo.png"), "fotos/Goblin%20rojo.png");
  registerLocalImage("local1", "blob:http://x/abc");
  assert.equal(imgURL("local1"), "blob:http://x/abc");

  const out = await eng.run(ana, [{ type: "char.add", char: { kind: "pc", name: "Kira", id: 'x" onmouseover="1', avatarId: 'x" onerror="1' } }]);
  assert.equal(out.error, null, out.error);
  const kira = eng.doc.chars.find(x => x.name === "Kira");
  assert.match(kira.id, /^[A-Za-z0-9_-]{1,64}$/);
  assert.equal(kira.avatarId, "");

  await eng.run(ana, [{ type: "char.patch", id: kira.id, fields: { avatarId: 'x" onerror="1', hp: "<img src=x onerror=alert(1)>", speed: "<b>30</b>" } }]);
  assert.equal(kira.avatarId, "");
  assert.equal(typeof kira.hp, "number");
  assert.equal(typeof kira.speed, "number");
  await eng.run(ana, [{ type: "char.patch", id: kira.id, fields: JSON.parse('{"__proto__":{"kind":"monster"}}') }]);
  assert.equal(Object.getPrototypeOf(kira), Object.prototype);
  assert.equal(kira.kind, "pc");
});

test("un jugador no cambia de mapa con op.mapId ni corrompe la casilla al mover", async () => {
  const { eng, ana, char } = table();
  const active = eng.doc.maps[0];
  const hidden = normalizeMap({ name: "Oculto", cols: 20, rows: 20 });
  eng.doc.maps.push(hidden);

  const out = await eng.run(ana, [{ type: "token.move", id: "pc1", x: 5, y: 5, mapId: hidden.id }]);
  assert.equal(out.error, null, out.error);
  assert.equal(char("pc1").mapId, active.id);
  for (const x of ["abc", null, "", false]) {
    assert.match((await eng.run(ana, [{ type: "token.move", id: "pc1", x, y: 3 }])).error, /casilla no es válida/i);
  }
  assert.equal(char("pc1").mx, 5);
  assert.equal((await eng.run(ana, [{ type: "token.move", id: "pc1", x: "4", y: "3" }])).error, null);
  assert.equal(char("pc1").mx, 4);
  assert.equal(typeof char("pc1").mx, "number");
});

test("las plantillas del mapa son solo del DM", async () => {
  const { eng, dm, ana, tv } = table();
  const map = eng.doc.maps[0];
  await eng.run(dm, [{ type: "shape.add", mapId: map.id, shape: { id: "sh1", kind: "circle", x: 3, y: 3, size: 20 } }]);
  assert.equal(map.shapes.length, 1);
  assert.match((await eng.run(ana, [{ type: "shape.add", mapId: map.id, shape: { kind: "circle", x: 2, y: 2 } }])).error, /Solo el DM/);
  assert.match((await eng.run(ana, [{ type: "shape.remove", mapId: map.id, id: "sh1" }])).error, /Solo el DM/);
  assert.match((await eng.run(ana, [{ type: "shape.clear", mapId: map.id }])).error, /Solo el DM/);
  assert.match((await eng.run(tv, [{ type: "shape.clear", mapId: map.id }])).error, /pantalla/i);
  assert.equal(map.shapes.length, 1);
});

test("los retratos propios guardados con ! ' ( ) no se pierden al migrar", () => {
  /* Como los guardaba main: encodeURIComponent deja ! ' ( ) tal cual */
  const saved = [
    ["goblin", "fotos/Goblin%20(1).png", "fotos/Goblin%20%281%29.png"],
    ["ogro", "fotos/Ogro_d'armas.jpg", "fotos/Ogro_d%27armas.jpg"],
    ["lobo", "fotos/%C2%A1Lobo!.png", "fotos/%C2%A1Lobo%21.png"]
  ];
  const doc = migrate({
    chars: saved.map(([id, avatarId]) => ({ id, kind: "monster", name: id, avatarId })),
    maps: [], session: {}
  });
  for (const [id, before, after] of saved) {
    assert.equal(doc.chars.find(c => c.id === id).avatarId, after, id);
    assert.equal(imgURL(before), after, id);
    assert.equal(imgURL(after), after, id);
  }
});

test("una entrada del registro de un jugador se sanea antes de guardarla", async () => {
  const { eng, ana } = table();
  const payload = '"><img src=x onerror=alert(1)>';
  await eng.run(ana, [{ type: "log.add", entry: {
    kind: "roll", label: "Ana · Sigilo", formula: "1d20+5", mode: "adv", total: payload,
    detail: "12 + 5", crit: true, fumble: false, secret: false,
    dice: [{ f: 20, v: 12 }, { f: 20, v: 99 }],
    id: "falso", ts: 1, actor: "DM", by: "dm", byClient: "c-dm",
    private: true, to: ["pc2"], names: ["Bru"], text: payload, fx: { k: "shot" }, extra: payload
  } }]);
  const roll = eng.doc.log.at(-1);
  assert.equal(roll.total, 0);
  assert.equal(roll.label, "Ana · Sigilo");
  assert.equal(roll.formula, "1d20+5");
  assert.equal(roll.mode, "adv");
  assert.equal(roll.detail, "12 + 5");
  assert.equal(roll.crit, true);
  assert.deepEqual(roll.dice, [{ f: 20, v: 12 }]);
  assert.equal(roll.actor, "Ana");
  assert.equal(roll.by, "player");
  assert.equal(roll.byClient, "c-ana");
  assert.notEqual(roll.id, "falso");
  assert.notEqual(roll.ts, 1);
  for (const k of ["private", "to", "names", "text", "fx", "extra"]) assert.ok(!(k in roll), k);

  await eng.run(ana, [{ type: "log.add", entry: { kind: "event", text: "Empieza el combate", secret: false, total: payload, fx: {} } }]);
  const event = eng.doc.log.at(-1);
  assert.equal(event.kind, "event");
  assert.equal(event.text, "Empieza el combate");
  assert.ok(!("total" in event) && !("fx" in event));

  await eng.run(ana, [{ type: "log.add", entry: { kind: payload, text: "hola", total: payload } }]);
  const forged = eng.doc.log.at(-1);
  assert.equal(forged.kind, "event");
  assert.equal(forged.text, "hola");
  assert.ok(!("total" in forged));
});

test("pintar el registro escapa un total guardado de antes", async () => {
  globalThis.location = { search: "", hostname: "localhost", href: "http://localhost/" };
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  globalThis.addEventListener = () => {};
  const { renderLog } = await import("../public/js/dice-panel.js");
  const { store } = await import("../public/js/net.js");
  store.session = { name: "DM" };
  store.doc = { log: [{ id: "1", ts: Date.now(), actor: "Ana", kind: "roll", label: "Sigilo",
    formula: "1d20", total: '"><img src=x onerror=alert(1)>', detail: "12" }] };
  const host = { dataset: {}, parentElement: null, scrollHeight: 0, scrollTop: 0, clientHeight: 0,
    closest: () => null, innerHTML: "" };
  renderLog(host, { toEnd: true });
  assert.ok(!host.innerHTML.includes("<img src=x onerror"), host.innerHTML);
  assert.ok(host.innerHTML.includes("&lt;img src=x onerror"), host.innerHTML);
  store.doc = null;
  store.session = null;
});

test("el registro se pinta por partes, recorta a 70 y se rehace al limpiar o deshacer", async () => {
  globalThis.location = { search: "", hostname: "localhost", href: "http://localhost/" };
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  globalThis.addEventListener = () => {};
  const { renderLog } = await import("../public/js/dice-panel.js");
  const { store } = await import("../public/js/net.js");
  store.session = { name: "DM" };

  function logHost() {
    const stats = { layoutReads: 0, writes: 0, inserts: 0, datasetWrites: 0 };
    const children = [];
    const classesOf = html => [...html.matchAll(/<div class="entry([^"]*)"/g)]
      .map(m => m[1].trim().split(/\s+/).filter(Boolean));
    const makeChild = classes => {
      const set = new Set(classes);
      const child = {
        classes: set,
        classList: {
          remove: (...names) => { for (const n of names) set.delete(n); },
          contains: n => set.has(n)
        },
        remove() {
          const i = children.indexOf(child);
          if (i >= 0) children.splice(i, 1);
        }
      };
      return child;
    };
    let html = "";
    const host = {
      dataset: new Proxy({}, {
        set(target, prop, value) { stats.datasetWrites++; target[prop] = value; return true; }
      }),
      parentElement: null,
      closest: () => null,
      get scrollHeight() { stats.layoutReads++; return 100; },
      get scrollTop() { stats.layoutReads++; return 100; },
      set scrollTop(v) {},
      get clientHeight() { stats.layoutReads++; return 100; },
      get children() { return children; },
      get childElementCount() { return children.length; },
      get firstElementChild() { return children[0] || null; },
      get innerHTML() { return html; },
      set innerHTML(v) {
        stats.writes++;
        html = v;
        children.length = 0;
        for (const c of classesOf(v)) children.push(makeChild(c));
      },
      insertAdjacentHTML(pos, v) {
        stats.inserts++;
        assert.equal(pos, "beforeend");
        for (const c of classesOf(v)) children.push(makeChild(c));
      }
    };
    const reset = () => { stats.layoutReads = 0; stats.writes = 0; stats.inserts = 0; stats.datasetWrites = 0; };
    return { host, children, stats, reset };
  }
  const entry = (id, n) => ({ id, ts: 1000 + n, actor: "Ana", kind: "roll", label: "Tirada", formula: "1d20", total: n, detail: String(n) });

  try {
    const h = logHost();
    store.doc = { log: [entry("a1", 1), entry("a2", 2)] };
    renderLog(h.host, { toEnd: true });
    assert.equal(h.children.length, 2);

    /* Sin cambios: ni layout ni DOM */
    h.reset();
    const old = [...h.children];
    renderLog(h.host);
    assert.equal(h.stats.layoutReads, 0);
    assert.equal(h.stats.writes, 0);
    assert.equal(h.stats.inserts, 0);
    assert.equal(h.stats.datasetWrites, 0);
    assert.deepEqual(h.children, old);

    /* Entrada nueva: se añade por el final y se actualiza «fresh» sin rehacer lo viejo */
    store.doc.log.push(entry("a3", 3));
    h.reset();
    renderLog(h.host);
    assert.equal(h.stats.inserts, 1);
    assert.equal(h.stats.writes, 0);
    assert.equal(h.children.length, 3);
    assert.equal(h.children[0], old[0]);
    assert.equal(h.children[1], old[1]);
    assert.ok(h.children[2].classes.has("fresh"));
    const afterFirst = [...h.children];
    store.doc.log.push(entry("a4", 4));
    h.reset();
    renderLog(h.host);
    assert.equal(h.stats.inserts, 1);
    assert.equal(h.stats.writes, 0);
    assert.equal(h.children[0], afterFirst[0]);
    assert.equal(h.children[2], afterFirst[2]);
    assert.equal(h.children[2].classes.has("fresh"), false, "lo que ya no es nuevo pierde fresh");
    assert.ok(h.children[3].classes.has("fresh"));

    /* Más de 70: se añade por el final y se suelta el primero */
    const big = logHost();
    store.doc = { log: Array.from({ length: 70 }, (_, i) => entry("b" + i, i)) };
    renderLog(big.host, { toEnd: true });
    assert.equal(big.children.length, 70);
    const removed = big.children[0], kept = big.children[1], last = big.children[69];
    big.reset();
    store.doc.log.push(entry("b70", 70));
    renderLog(big.host);
    assert.equal(big.stats.inserts, 1);
    assert.equal(big.stats.writes, 0);
    assert.equal(big.children.length, 70);
    assert.equal(big.children.includes(removed), false);
    assert.equal(big.children[0], kept);
    assert.equal(big.children[68], last);
    assert.ok(big.children[69].classes.has("fresh"));

    /* Limpiar el registro y deshacerlo rehace el DOM entero sin restos */
    const saved = store.doc.log.slice();
    big.reset();
    store.doc.log = [];
    renderLog(big.host);
    assert.equal(big.children.length, 0);
    assert.equal(big.host.innerHTML, "");
    assert.equal(big.stats.inserts, 0);
    assert.equal(big.stats.writes, 1);
    big.reset();
    store.doc.log = saved;
    renderLog(big.host);
    assert.equal(big.children.length, 70);
    assert.equal(big.stats.inserts, 0);
    assert.equal(big.stats.writes, 1);
    assert.equal(big.host.dataset.newest, "b70");

    /* Si cambia algo anterior, no se añade a ciegas: se rehace */
    store.doc = { log: [entry("c1", 1), entry("c2", 2), entry("c3", 3)] };
    const c = logHost();
    renderLog(c.host, { toEnd: true });
    store.doc.log[0] = entry("c1b", 1);
    store.doc.log.push(entry("c4", 4));
    c.reset();
    renderLog(c.host);
    assert.equal(c.stats.inserts, 0);
    assert.equal(c.stats.writes, 1);
    assert.equal(c.children.length, 4);
  } finally {
    store.doc = null;
    store.session = null;
  }
});

test("los segmentos de puntos codificados no salen de la carpeta de la aplicación", () => {
  for (const ref of [
    "fotos/%2e%2e/%2e%2e/img/abc.webp", "%2e%2e/img/abc.webp", "fotos/.%2e/img/abc.webp",
    "fotos/%2E./img/abc.webp", "fotos/%2e/img/abc.webp", "./abc.webp", "fotos/./abc.webp",
    ".", "..", "%2e", "%2E%2e"
  ]) {
    assert.equal(safeRef(ref), "", ref);
    assert.equal(imgURL(ref), "", ref);
  }
  /* Un punto codificado dentro de un nombre no es un segmento de puntos */
  for (const ref of ["fotos/Goblin%20rojo.png", "fotos/a%2eb.png", "fotos/%C2%A1Lobo%21.png", "fotos/...png"]) {
    assert.equal(safeRef(ref), ref, ref);
    assert.equal(imgURL(ref), ref, ref);
  }
});

test("los retratos locales con acentos, espacios o más se codifican en vez de perderse", () => {
  const saved = [
    ["fotos/¡Lobo!.png", "fotos/%C2%A1Lobo%21.png"],
    ["fotos/Ñandú.png", "fotos/%C3%91and%C3%BA.png"],
    ["fotos/Goblin (1).png", "fotos/Goblin%20%281%29.png"],
    ["fotos/x+y.png", "fotos/x%2By.png"]
  ];
  const doc = migrate({
    chars: saved.map(([avatarId], i) => ({ id: "c" + i, kind: "monster", name: "c" + i, avatarId })),
    maps: [], session: {}
  });
  saved.forEach(([before, after], i) => {
    assert.equal(doc.chars[i].avatarId, after, before);
    assert.equal(safeRef(before), after, before);
    assert.equal(imgURL(before), after, before);
    assert.equal(safeRef(after), after, after);
    assert.equal(imgURL(after), after, after);
  });
  for (const ref of ["-lobo.png", ".lobo.png", "~lobo.png"]) {
    assert.equal(safeRef(ref), ref, ref);
    assert.equal(imgURL(ref), "img/" + ref, ref);
  }
});

test("un retrato local con el nombre más largo que se acepta no se pierde al codificarlo", () => {
  const file = "€".repeat(116) + ".png";
  assert.equal(file.length, 120);
  setBaseFaces({ "cat-lobo": file });
  try {
    const ref = baseFace("cat-lobo");
    assert.ok(ref.length > 160, ref);
    assert.equal(imgURL(ref), ref);
    assert.equal(safeRef(ref), ref);
    const doc = migrate({ chars: [{ id: "lobo", kind: "monster", name: "Lobo", avatarId: ref }], maps: [], session: {} });
    assert.equal(doc.chars[0].avatarId, ref);
    const raw = "fotos/" + "ñ".repeat(116) + ".png";
    assert.equal(imgURL(safeRef(raw)), safeRef(raw));
    assert.ok(safeRef(raw).length > 160);
  } finally {
    setBaseFaces({});
  }
  const huge = "fotos/" + "a".repeat(2000) + ".png";
  assert.equal(safeRef(huge), "");
  assert.equal(imgURL(huge), "");
});

test("un registro antiguo mal formado se sanea al migrar y se puede pintar y repartir", async () => {
  const doc = migrate({
    chars: [
      { id: "pc1", kind: "pc", name: "Ana", hp: 10, maxHp: 10 },
      { id: "pc2", kind: "pc", name: "Bru", hp: 10, maxHp: 10 }
    ],
    maps: [{}], session: {},
    log: [
      null, "hola", 42, [],
      { id: "c1", ts: 1, actor: "Ana", kind: "chat", names: "DM", text: "x", private: true, to: "pc1" },
      { id: "x1", ts: 2, actor: "Ana", kind: "roll secret hacked", text: "hola",
        total: '"><img src=x onerror=alert(1)>', dice: "no", fx: { to: "pc1" } },
      { id: "a1", ts: 3, actor: "Ana", kind: "attack", label: "Ana · Espada", text: "golpe",
        detail: "12", total: 15, crit: true, secret: false,
        fx: { k: "melee", from: "pc1", t: "cortante", extra: "fuera",
          to: [{ id: "g1", hit: true, crit: false }, null, "x", { id: 7 }] } },
      { id: "r1", ts: 4, actor: "Ana", kind: "roll", label: "Ana · Sigilo", formula: "1d20+5",
        mode: "adv", total: 17, detail: "12 + 5", crit: false, fumble: false, secret: false,
        dice: [{ f: 20, v: 12 }, { f: 20, v: 99 }], by: "player", byClient: "c-ana" },
      { id: "e1", ts: 5, actor: "Mesa", kind: "event", text: "Empieza el combate" },
      { id: "n1", ts: 6, actor: "Mesa", kind: "note", text: "Ana encuentra algo: una llave" },
      { id: "c2", ts: 7, actor: "Ana", kind: "chat", text: "susurro", private: true,
        from: "pc1", byClient: "c-ana", names: [{ x: 1 }, "Bru", 7], to: [null, "pc2", {}] }
    ]
  });
  assert.deepEqual(doc.log.map(e => e.id), ["c1", "x1", "a1", "r1", "e1", "n1", "c2"]);
  const byId = id => doc.log.find(e => e.id === id);
  assert.deepEqual(byId("c1").names, ["DM"]);
  assert.deepEqual(byId("c1").to, ["pc1"]);
  assert.equal(byId("x1").kind, "event");
  assert.equal(byId("x1").total, 0);
  assert.ok(!("dice" in byId("x1")) || Array.isArray(byId("x1").dice));
  assert.ok(!("fx" in byId("x1")));
  assert.deepEqual(byId("a1").fx, { k: "melee", from: "pc1", t: "cortante",
    to: [{ id: "g1", hit: true, crit: false }, { id: "7" }] });
  assert.equal(byId("a1").total, 15);
  assert.deepEqual(byId("r1").dice, [{ f: 20, v: 12 }]);
  assert.equal(byId("r1").label, "Ana · Sigilo");
  assert.equal(byId("r1").mode, "adv");
  assert.equal(byId("r1").byClient, "c-ana");
  assert.deepEqual(byId("c2").names, ["Bru", "7"]);
  assert.deepEqual(byId("c2").to, ["pc2"]);
  assert.deepEqual(migrate(doc).log, doc.log);

  const eng = createEngine({ rid });
  eng.doc = doc;
  const ana = { id: "c-ana", name: "Ana", role: "player", charId: "pc1" };
  const bru = { id: "c-bru", name: "Bru", role: "player", charId: "pc2" };
  const tv = { id: "c-tv", name: "Tele", role: "screen", charId: null };
  assert.ok(eng.snapshot(ana).log.some(e => e.id === "c1"));
  assert.ok(!eng.snapshot(bru).log.some(e => e.id === "c1"));
  assert.ok(eng.snapshot(bru).log.some(e => e.id === "c2"));
  assert.ok(!eng.snapshot(tv).log.some(e => e.private));

  globalThis.location = { search: "", hostname: "localhost", href: "http://localhost/" };
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  globalThis.addEventListener = () => {};
  const { renderLog } = await import("../public/js/dice-panel.js");
  const { store } = await import("../public/js/net.js");
  const { startFx } = await import("../public/js/combatefx.js");
  assert.deepEqual(startFx({ k: "melee", from: "pc1", to: "pc2" }, () => null, 0).to, []);
  store.session = { name: "DM" };
  const host = () => ({ dataset: {}, parentElement: null, scrollHeight: 0, scrollTop: 0,
    clientHeight: 0, closest: () => null, innerHTML: "" });
  store.doc = doc;
  const painted = host();
  renderLog(painted, { toEnd: true });
  assert.ok(painted.innerHTML.includes("golpe"), painted.innerHTML);
  assert.ok(!painted.innerHTML.includes("hacked"), painted.innerHTML);
  store.doc = { log: [null, { id: "d1", ts: 1, actor: "Ana", kind: "chat hacked", names: "DM",
    text: "directo", private: true, fx: { to: "pc1" } }] };
  const direct = host();
  renderLog(direct, { toEnd: true });
  assert.ok(direct.innerHTML.includes("directo"), direct.innerHTML);
  assert.ok(!direct.innerHTML.includes("hacked"), direct.innerHTML);
  store.doc = null;
  store.session = null;
});

test("un jugador no crea fichas ocultas ni colocadas, ni dibuja o señala en otro mapa", async () => {
  const eng = createEngine({ rid });
  const dm = { id: "dm", name: "DM", role: "dm", charId: null };
  const player = { id: "p1", name: "Ana", role: "player", charId: null };
  const m1 = eng.doc.maps[0].id;
  await eng.run(dm, [{ type: "map.add", map: { id: "secreto", name: "Secreto", cols: 12, rows: 12 } }]);
  await eng.run(dm, [{ type: "session.patch", fields: { activeMapId: m1, allowPlayerDraw: true } }]);

  await eng.run(player, [{
    type: "char.add",
    char: { id: "pc-ana", kind: "pc", name: "Ana", hidden: true, mapId: "secreto", mx: 4, my: 5 }
  }]);
  const pc = eng.doc.chars.find(c => c.id === "pc-ana");
  assert.equal(pc.hidden, false);
  assert.equal(pc.mapId, "");
  assert.equal(pc.mx, null);
  assert.equal(pc.my, null);

  await eng.run(player, [{
    type: "drawing.add",
    mapId: "secreto",
    drawing: { id: "d-ana", points: [[1, 1], [3, 3]], color: "#ff0000" }
  }]);
  assert.equal((eng.doc.maps.find(m => m.id === "secreto").drawings || []).length, 0);
  assert.equal((eng.doc.maps.find(m => m.id === m1).drawings || []).length, 1);

  await eng.run(player, [{ type: "ping", x: 2.5, y: 3.5, mapId: "secreto", color: "url(javascript:alert(1))" }]);
  assert.equal(eng.doc.session.ping.mapId, m1);
  assert.equal(eng.doc.session.ping.color, "#ffd27f");
  const prevPing = eng.doc.session.ping;
  await eng.run(player, [{ type: "ping", x: "nada", y: 2 }]);
  assert.equal(eng.doc.session.ping, prevPing);
});
