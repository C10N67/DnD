import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine } from "../public/js/engine.js";
import { mergeSync, splitSnapshot, sectionVersion, applyVersionDelta } from "../public/js/sync.js";
import { asParty } from "../public/js/party.js";
import { emptyDoc, migrate, normalizeChar, normalizeMap } from "../public/js/schema.js";

let n = 0;
const rid = () => "id" + (n++);

function campaign() {
  const doc = emptyDoc();
  const active = doc.maps[0];
  active.name = "Activo";
  active.explored = [];
  for (let y = 0; y < active.rows; y++) for (let x = 0; x < active.cols; x++) active.explored.push(x + "," + y);
  const inactive = normalizeMap({ name: "Inactivo", cols: 20, rows: 20 });
  doc.maps.push(inactive);
  doc.chars = [
    normalizeChar({ id: "pc1", kind: "pc", name: "Ana", notes: "secreto de ficha", backstory: "historia larga",
      items: [{ name: "Cuerda", qty: 1, weight: 5, equipped: false, note: "" }],
      mapId: active.id, mx: 1, my: 1 }),
    normalizeChar({ id: "mon1", kind: "monster", name: "Goblin", traits: "rasgos largos", actions: "acciones largas",
      hidden: true, mapId: active.id, mx: 2, my: 2 })
  ];
  doc.library = [{ id: "lib1", title: "Cuaderno", kind: "notebook", fileId: "", textId: "", fileName: "",
    pages: 0, color: "#6b3a2a", addedAt: 1, sections: [{ id: "s1", title: "Notas", text: "x".repeat(5000) }] }];
  doc.bestiary = [{ id: "beast1", name: "Bestia propia", traits: "y".repeat(2000) }];
  doc.spellLib = [{ id: "sp1", name: "Conjuro propio", text: "z".repeat(2000) }];
  doc.session.notes = "notas del DM";
  doc.session.showMapToParty = true;
  return doc;
}

function engineWith(doc) {
  const eng = createEngine({ rid });
  eng.doc = doc;
  return eng;
}

const dm = { id: "c-dm", name: "DM", role: "dm", charId: null };
const player = { id: "c-p", name: "Ana", role: "player", charId: "pc1" };

/* Mapa sin muros, radio 5: desde (10,10) la casilla (16,10) queda en la
   penumbra y (22,10) ya ni eso. */
function fringeDoc(monsterX = 16) {
  const doc = emptyDoc();
  const map = doc.maps[0];
  Object.assign(map, { cols: 30, rows: 20, radius: 5, explored: [] });
  doc.session.showMapToParty = true;
  doc.chars = [
    normalizeChar({ id: "pc1", kind: "pc", name: "Ana", hp: 10, maxHp: 10, vision: 0, light: 0,
      spellbook: [{ id: "sp-hit", name: "Golpe seguro", level: 0, mode: "hit", damage: "7" }],
      mapId: map.id, mx: 10, my: 10 }),
    normalizeChar({ id: "mon1", kind: "monster", name: "Goblin", hp: 7, maxHp: 7, hidden: false,
      mapId: map.id, mx: monsterX, my: 10 })
  ];
  return doc;
}

test("al entrar viaja todo y al juntarlo sale el documento de siempre", () => {
  const eng = engineWith(campaign());
  const payload = eng.syncFor(dm, {});
  assert.ok(payload.slow["book:lib1"], "la biblioteca viaja al entrar");
  assert.ok(payload.slow.inactiveMaps, "los mapas inactivos viajan al entrar");
  const { doc } = mergeSync(null, payload);
  assert.equal(doc.library[0].sections[0].text.length, 5000);
  assert.equal(doc.maps.length, 2);
  assert.equal(doc.maps[0].name, "Activo");
  assert.equal(doc.maps[1].name, "Inactivo");
  assert.equal(doc.chars[0].notes, "secreto de ficha");
  assert.equal(doc.session.notes, "notas del DM");
  assert.equal(doc.spellLib[0].name, "Conjuro propio");
});

test("mover una ficha no reenvia lo lento", async () => {
  const eng = engineWith(campaign());
  const first = eng.syncFor(dm, {});
  const { cache } = mergeSync(null, first);
  await eng.run(dm, [{ type: "token.move", id: "pc1", x: 3, y: 3 }]);
  eng.advance();
  const next = eng.syncFor(dm, first.slowVersions);
  assert.deepEqual(Object.keys(next.slow), [], "ninguna seccion lenta en un movimiento");
  const { doc } = mergeSync(cache, next);
  assert.equal(doc.chars[0].mx, 3);
  assert.equal(doc.library[0].title, "Cuaderno", "lo lento guardado sigue ahi");
  assert.ok(JSON.stringify(next).length < JSON.stringify(first).length / 2);
});

test("si cambia un libro solo viaja ese, y al quitarlo desaparece", async () => {
  const eng = engineWith(campaign());
  eng.doc.library.push({ ...eng.doc.library[0], id: "lib2", title: "Otro" });
  const first = eng.syncFor(dm, {});
  const { cache } = mergeSync(null, first);
  await eng.run(dm, [{ type: "library.set", item: { id: "lib1", title: "Cuaderno nuevo", kind: "notebook",
    sections: [{ id: "s1", title: "Notas", text: "nuevo" }] } }]);
  eng.advance();
  const next = eng.syncFor(dm, first.slowVersions);
  assert.deepEqual(Object.keys(next.slow), ["book:lib1"]);
  const merged = mergeSync(cache, next);
  assert.deepEqual(merged.doc.library.map(b => b.title), ["Cuaderno nuevo", "Otro"]);
  await eng.run(dm, [{ type: "library.remove", id: "lib1" }]);
  eng.advance();
  const last = eng.syncFor(dm, next.allSlowVersions);
  assert.deepEqual(Object.keys(last.slow), []);
  const { doc, cache: left } = mergeSync(merged.cache, last);
  assert.deepEqual(doc.library.map(b => b.id), ["lib2"]);
  assert.ok(!("book:lib1" in left));
});

test("reconectar anunciando versiones solo recibe lo perdido", async () => {
  const eng = engineWith(campaign());
  const first = eng.syncFor(player, {});
  const { cache } = mergeSync(null, first);
  await eng.run(dm, [{ type: "spellLib.set", spell: { id: "sp1", name: "Conjuro cambiado", text: "otro" } },
    { type: "token.move", id: "pc1", x: 4, y: 4 }]);
  eng.advance();
  const back = eng.syncFor(player, first.slowVersions);
  assert.ok(back.slow.spellLib, "el conjuro cambiado viaja");
  assert.ok(!back.slow["book:lib1"] && !back.slow.inactiveMaps, "lo que no cambio no viaja");
  const { doc } = mergeSync(cache, back);
  assert.equal(doc.spellLib[0].name, "Conjuro cambiado");
  assert.equal(doc.chars[0].mx, 4);
  assert.equal(doc.chars[0].notes, "secreto de ficha", "la ficha guardada converge");
});

test("la party no recibe lo del DM ni por la via lenta", () => {
  const eng = engineWith(campaign());
  const payload = eng.syncFor(player, {});
  const wire = JSON.stringify(payload);
  assert.ok(!wire.includes("notas del DM"));
  assert.ok(!wire.includes("Cuaderno"), "sin biblioteca");
  assert.ok(!wire.includes("Bestia propia"), "sin bestiario propio");
  assert.ok(!wire.includes("Inactivo"), "sin mapas inactivos");
  assert.ok(!wire.includes("Goblin"), "sin criatura oculta");
  const { doc } = mergeSync(null, payload);
  assert.deepEqual(doc.library, []);
  assert.deepEqual(doc.bestiary, []);
  assert.equal(doc.session.notes, "");
});

test("deshacer devuelve tambien las secciones lentas", async () => {
  const eng = engineWith(campaign());
  const first = eng.syncFor(dm, {});
  const { cache } = mergeSync(null, first);
  await eng.run(dm, [{ type: "bestiary.set", list: [] }]);
  eng.advance();
  const changed = eng.syncFor(dm, first.slowVersions);
  assert.deepEqual(Object.keys(changed.slow), ["bestiary"]);
  const mid = mergeSync(cache, changed);
  assert.deepEqual(mid.doc.bestiary, []);
  await eng.run(dm, [{ type: "undo" }]);
  eng.advance();
  const undone = eng.syncFor(dm, applyVersionDelta(first.slowVersions, changed));
  assert.ok(undone.slow.bestiary, "el bestiario restaurado vuelve a viajar");
  const { doc } = mergeSync(mid.cache, undone);
  assert.equal(doc.bestiary[0].name, "Bestia propia");
});

test("la version depende del contenido", () => {
  assert.equal(sectionVersion({ a: [1, 2] }), sectionVersion({ a: [1, 2] }));
  assert.notEqual(sectionVersion({ a: [1, 2] }), sectionVersion({ a: [1, 3] }));
  const { hot, slow } = splitSnapshot(campaign());
  assert.equal(hot.library, undefined);
  assert.equal(hot.maps.length, 1);
  assert.equal(slow.inactiveMaps.length, 1);
});

test("importar una partida no deja secciones viejas guardadas", async () => {
  let release;
  const gate = new Promise(r => { release = r; });
  const eng = createEngine({ rid, absorbImages: async d => { await gate; return d; } });
  eng.doc = campaign();
  const first = eng.syncFor(dm, {});
  const { cache } = mergeSync(null, first);

  const imported = campaign();
  imported.library[0].title = "Biblioteca importada";
  imported.bestiary = [{ id: "beast2", name: "Bestia importada", traits: "nueva" }];
  imported.maps[1].name = "Inactivo importado";
  const running = eng.run(dm, [{ type: "doc.replace", doc: imported }]);
  const during = eng.syncFor(dm, first.slowVersions);
  assert.deepEqual(Object.keys(during.slow), []);
  release();
  const out = await running;
  assert.equal(out.error, null);
  eng.advance();
  const after = eng.syncFor(dm, first.slowVersions);
  assert.ok(after.slow["book:lib1"], "la biblioteca importada viaja");
  assert.ok(after.slow.bestiary, "el bestiario importado viaja");
  assert.ok(after.slow.inactiveMaps, "los mapas importados viajan");
  const { doc } = mergeSync(cache, after);
  assert.equal(doc.library[0].title, "Biblioteca importada");
  assert.equal(doc.bestiary[0].name, "Bestia importada");
  assert.equal(doc.maps[1].name, "Inactivo importado");
});

test("retocar una ficha solo reenvia esa ficha", async () => {
  const eng = engineWith(campaign());
  const first = eng.syncFor(dm, {});
  const { cache } = mergeSync(null, first);
  await eng.run(dm, [{ type: "char.patch", id: "pc1", fields: { notes: "notas nuevas" } }]);
  eng.advance();
  const next = eng.syncFor(dm, first.slowVersions);
  assert.deepEqual(Object.keys(next.slow), ["sheet:pc1"]);
  const { doc } = mergeSync(cache, next);
  assert.equal(doc.chars[0].notes, "notas nuevas");
  assert.equal(doc.chars[1].traits, "rasgos largos", "la otra ficha sigue guardada");
});

test("descubrir una nota solo reenvia las marcas del mapa", async () => {
  const doc0 = campaign();
  doc0.maps[0].pins = [{ id: "pin1", x: 1, y: 1, text: "trampa", party: true, discovered: false, seen: false }];
  doc0.maps[0].walls = [{ id: "w1", points: [[0, 0], [3, 0]] }];
  const eng = engineWith(doc0);
  const first = eng.syncFor(dm, {});
  const { cache } = mergeSync(null, first);
  eng.advance();
  const next = eng.syncFor(dm, first.slowVersions);
  assert.deepEqual(Object.keys(next.slow), ["mapMarks"]);
  const { doc } = mergeSync(cache, next);
  assert.equal(doc.maps[0].pins[0].discovered, true);
  assert.equal(doc.maps[0].walls[0].id, "w1", "la geometria guardada sigue ahi");
});

test("cruzar un portal a otro mapa no rompe los aparatos", async () => {
  for (const via of ["token.move", "portal.cross"]) {
    const doc0 = campaign();
    const a = doc0.maps[0], b = doc0.maps[1];
    b.cols = 12; b.rows = 12;
    a.portals = [{ id: "p1", x: 3, y: 3, auto: true, ask: false, toMap: b.id, toX: 2, toY: 2 }];
    const eng = engineWith(doc0);
    const dmFirst = eng.syncFor(dm, {});
    const dmCache = mergeSync(null, dmFirst).cache;
    const partyFirst = eng.syncFor(player, {});
    const partyCache = mergeSync(null, partyFirst).cache;
    const screen = { id: "c-tv", name: "Tele", role: "screen", charId: null };
    const screenFirst = eng.syncFor(screen, {});
    const screenCache = mergeSync(null, screenFirst).cache;
    if (via === "portal.cross") { doc0.chars[0].mx = 3; doc0.chars[0].my = 3; }
    const op = via === "token.move"
      ? { type: "token.move", id: "pc1", x: 3, y: 3, mapId: a.id }
      : { type: "portal.cross", mapId: a.id, portalId: "p1", ids: ["pc1"] };
    const out = await eng.run(dm, [op]);
    assert.equal(out.error, null, via);
    eng.advance();
    assert.equal(eng.doc.session.activeMapId, b.id, via + " cambia el mapa activo");
    const dmDoc = mergeSync(dmCache, eng.syncFor(dm, dmFirst.slowVersions)).doc;
    assert.deepEqual(dmDoc.maps.map(m => m.id).sort(), [a.id, b.id].sort(), via + ": el DM conserva los dos mapas");
    for (const [who, first, cache] of [["party", partyFirst, partyCache], ["tele", screenFirst, screenCache]]) {
      const doc = mergeSync(cache, eng.syncFor(who === "tele" ? screen : player, first.slowVersions)).doc;
      const active = doc.maps.find(m => m.id === b.id);
      assert.ok(active, via + " " + who + " tiene el mapa de destino");
      assert.equal(active.cols, 12, via + " " + who + " cols");
      assert.equal(active.rows, 12, via + " " + who + " rows");
      assert.ok("imageId" in active, via + " " + who + " imageId presente");
    }
  }
});

test("cambiar el kind de una ficha reenvia su seccion lenta", async () => {
  const doc0 = campaign();
  doc0.session.revealAll = true;
  doc0.chars[1].hidden = false;
  doc0.chars[1].discovered = true;
  doc0.chars[1].notes = "notas de criatura";
  const eng = engineWith(doc0);
  const first = eng.syncFor(player, {});
  const { cache } = mergeSync(null, first);
  assert.equal(mergeSync(cache, first).doc.chars[1].traits, "", "la party no ve los rasgos del monstruo");
  await eng.run(dm, [{ type: "char.patch", id: "mon1", fields: { kind: "pc" } }]);
  eng.advance();
  const next = eng.syncFor(player, first.slowVersions);
  assert.ok(next.slow["sheet:mon1"], "la ficha viaja al cambiar de kind");
  const { doc } = mergeSync(cache, next);
  assert.equal(doc.chars[1].traits, "rasgos largos");
  assert.equal(doc.chars[1].notes, "notas de criatura");
});

test("las versiones viajan en delta y la cache olvida lo borrado", async () => {
  const doc0 = campaign();
  for (let i = 0; i < 350; i++) {
    doc0.chars.push(normalizeChar({ id: "char-" + i + "-abcdefghij", kind: "pc", name: "PJ" + i, notes: "n" + i }));
  }
  const eng = engineWith(doc0);
  const first = eng.syncFor(dm, {});
  assert.ok(Object.keys(first.slowVersions).length > 350, "al entrar viajan todas las versiones");
  const { cache } = mergeSync(null, first);
  await eng.run(player, [{ type: "ping", x: 2, y: 2 }]);
  eng.advance();
  const next = eng.syncFor(dm, first.slowVersions);
  assert.deepEqual(next.slow, {});
  assert.deepEqual(next.slowVersions, {}, "un ping no arrastra el mapa de versiones");
  assert.ok(JSON.stringify(next.slowVersions).length < 100, "las versiones ya no pesan kilobytes");
  await eng.run(dm, [{ type: "char.remove", id: "char-0-abcdefghij" }]);
  eng.advance();
  const after = eng.syncFor(dm, applyVersionDelta(first.slowVersions, next));
  assert.ok(after.slowRemoved.includes("sheet:char-0-abcdefghij"));
  const merged = mergeSync(cache, after);
  assert.equal(merged.cache["sheet:char-0-abcdefghij"], undefined);
  assert.equal(applyVersionDelta(first.slowVersions, after)["sheet:char-0-abcdefghij"], undefined);
});

test("ids repetidos de fichas y mapas se separan al migrar", () => {
  const doc = migrate({
    chars: [
      { id: "dup", kind: "pc", name: "Ana", notes: "primera", mapId: "mapdup", mx: 1, my: 1 },
      { id: "dup", kind: "pc", name: "Berto", notes: "segunda", mapId: "mapdup", mx: 2, my: 2 }
    ],
    maps: [
      { id: "mapdup", name: "Origen", cols: 10, rows: 10,
        portals: [{ id: "p1", x: 1, y: 1, toMap: "mapdup", toX: 2, toY: 2 }] },
      { id: "mapdup", name: "Destino", cols: 12, rows: 12 }
    ],
    session: { activeMapId: "mapdup", combat: { on: true, round: 1, index: 0, order: ["dup", "dup"] } }
  });
  assert.equal(doc.chars[0].id, "dup", "la primera conserva el id");
  assert.notEqual(doc.chars[1].id, "dup", "la segunda estrena id");
  assert.equal(doc.maps[0].id, "mapdup");
  assert.notEqual(doc.maps[1].id, "mapdup");
  assert.equal(doc.session.activeMapId, "mapdup", "la referencia sigue a la primera");
  assert.equal(doc.chars[0].mapId, "mapdup");
  assert.deepEqual(doc.session.combat.order, ["dup"], "el orden no apunta dos veces a la misma ficha");
  const eng = engineWith(doc);
  const { doc: merged } = mergeSync(null, eng.syncFor(dm, {}));
  assert.equal(merged.chars[0].notes, "primera");
  assert.equal(merged.chars[1].notes, "segunda");
  assert.deepEqual(merged.maps.map(m => m.name), ["Origen", "Destino"]);
});

test("lo explorado viaja en su seccion y un ping no lo reenvia", async () => {
  const doc0 = campaign();
  const map = doc0.maps[0];
  map.cols = 200; map.rows = 100;
  map.explored = Array.from({ length: 20000 }, (_, i) => (i % 200) + "," + Math.floor(i / 200));
  const eng = engineWith(doc0);
  for (const who of [dm, player]) {
    const first = eng.syncFor(who, {});
    assert.ok(Object.keys(first.slow).some(k => k.startsWith("mapExplored:")), who.role + ": lo explorado viaja al entrar");
    assert.equal(first.doc.maps[0].explored, undefined, who.role + ": no va en lo caliente");
    const { cache, doc: joined } = mergeSync(null, first);
    assert.equal(joined.maps[0].explored.length, 20000, who.role + ": al juntar vuelve entero");
    await eng.run(who, [{ type: "ping", x: 2, y: 2 }]);
    eng.advance();
    const next = eng.syncFor(who, first.allSlowVersions);
    assert.deepEqual(Object.keys(next.slow), [], who.role + ": un ping no reenvia secciones");
    assert.ok(JSON.stringify(next).length < 20000,
      who.role + ": un ping ya no pesa lo explorado (" + JSON.stringify(next).length + " bytes)");
    const { doc } = mergeSync(cache, next);
    assert.equal(doc.maps[0].explored.length, 20000, who.role + ": lo guardado sigue ahi");
  }
});

test("explorar casillas nuevas actualiza lo explorado en DM y party", async () => {
  const doc0 = campaign();
  doc0.maps[0].explored = [];
  const eng = engineWith(doc0);
  const dmFirst = eng.syncFor(dm, {});
  const dmCache = mergeSync(null, dmFirst).cache;
  const partyFirst = eng.syncFor(player, {});
  const partyCache = mergeSync(null, partyFirst).cache;
  eng.advance();
  const dmNext = eng.syncFor(dm, dmFirst.allSlowVersions);
  assert.ok(Object.keys(dmNext.slow).some(k => k.startsWith("mapExplored:")), "al DM le llega lo explorado nuevo");
  const dmDoc = mergeSync(dmCache, dmNext).doc;
  assert.ok(dmDoc.maps[0].explored.length > 0);
  const partyNext = eng.syncFor(player, partyFirst.allSlowVersions);
  assert.ok(Object.keys(partyNext.slow).some(k => k.startsWith("mapExplored:")), "a la party le llega lo explorado nuevo");
  const partyMerged = mergeSync(partyCache, partyNext);
  const partyDoc = partyMerged.doc;
  assert.deepEqual([...partyDoc.maps[0].explored].sort(), [...dmDoc.maps[0].explored].sort());
  assert.ok(Array.isArray(partyDoc.maps[0].visible) && partyDoc.maps[0].visible.length > 0,
    "lo visible sigue llegando a la party");
  const back = eng.syncFor(player, partyNext.allSlowVersions);
  assert.ok(!Object.keys(back.slow).some(k => k.startsWith("mapExplored:")), "reconectar no reenvia lo explorado que ya tiene");
  assert.deepEqual([...mergeSync(partyMerged.cache, back).doc.maps[0].explored].sort(), [...partyDoc.maps[0].explored].sort());
});

test("la ventana entre run y advance no pierde ninguna seccion", async () => {
  const cases = [
    ["library", { type: "library.set", item: { id: "lib1", title: "Titulo en ventana", kind: "notebook",
      sections: [{ id: "s1", title: "Notas", text: "nuevo" }] } },
      doc => doc.library.length === 1 && doc.library[0].title === "Titulo en ventana"],
    ["openBooks", { type: "library.open", id: "lib1", open: true },
      doc => doc.openBooks.includes("lib1") && doc.library.some(b => b.id === "lib1")],
    ["bestiary", { type: "bestiary.set", list: [{ id: "beast9", name: "Bestia en ventana", traits: "t" }] },
      doc => doc.bestiary.length === 1 && doc.bestiary[0].name === "Bestia en ventana"],
    ["spellLib", { type: "spellLib.set", spell: { id: "sp1", name: "Conjuro en ventana", text: "otro" } },
      doc => doc.spellLib[0].name === "Conjuro en ventana"],
    ["portraits", { type: "portrait.set", set: { beast1: "img-ventana.png" } },
      doc => doc.portraits && doc.portraits.beast1 === "img-ventana.png"],
    ["faceChoice", { type: "face.set", set: { beast1: "icon" } },
      doc => doc.faceChoice && doc.faceChoice.beast1 === "icon"],
    ["sheet", { type: "char.patch", id: "pc1", fields: { notes: "notas en ventana" } },
      doc => doc.chars[0].notes === "notas en ventana"],
    ["sessionSlow", { type: "session.patch", fields: { notes: "notas DM en ventana" } },
      doc => doc.session.notes === "notas DM en ventana"],
    ["mapMarks shape", { type: "shape.add", shape: { id: "sh-ventana", kind: "circle", x: 4, y: 4, party: true } },
      doc => doc.maps[0].shapes.some(s => s.id === "sh-ventana")],
    ["mapMarks drawing", { type: "drawing.add", drawing: { id: "dr-ventana", points: [[1, 1], [3, 3]], party: true } },
      doc => doc.maps[0].drawings.some(d => d.id === "dr-ventana")],
    ["mapMarks pin", { type: "pin.set", pin: { id: "pin-ventana", x: 1, y: 1, text: "aqui", party: true, discovered: true } },
      doc => doc.maps[0].pins.some(p => p.id === "pin-ventana")],
    ["mapWalls", { type: "wall.add", wall: { id: "w-ventana", points: [[0, 0], [3, 0]] } },
      doc => (doc.maps[0].walls || []).some(w => w.id === "w-ventana")],
    ["mapCells", { type: "map.cells", patch: { "5,5": "rough" } },
      doc => doc.maps[0].cells && doc.maps[0].cells["5,5"] === "rough"],
    ["mapGeo", eng => ({ type: "map.patch", id: eng.doc.session.activeMapId, fields: { cols: 33 } }),
      doc => doc.maps[0].cols === 33],
    ["inactiveMaps", { type: "map.add", map: { id: "mapa-ventana", name: "Mapa en ventana", cols: 12, rows: 12 } },
      doc => doc.maps.some(m => m.id === "mapa-ventana") && doc.session.activeMapId === "mapa-ventana"],
    ["char.add sheet", { type: "char.add", chars: [{ id: "pc-ventana", kind: "pc", name: "Nueva", notes: "recien llegada" }] },
      doc => doc.chars.some(c => c.id === "pc-ventana" && c.notes === "recien llegada")]
  ];
  for (const [name, op, check] of cases) {
    for (const who of [dm, player]) {
      const eng = engineWith(campaign());
      eng.doc.session.showWallsToParty = true;
      eng.advance();
      const first = eng.syncFor(who, {});
      let { cache } = mergeSync(null, first);
      let known = first.allSlowVersions;
      const out = await eng.run(dm, [typeof op === "function" ? op(eng) : op, { type: "aim.set", from: "pc1", to: [] }]);
      assert.equal(out.error, null, name + " " + who.role + ": " + out.error);
      const mid = eng.syncFor(who, known);
      cache = mergeSync(cache, mid).cache;
      known = applyVersionDelta(known, mid);
      await eng.run(dm, [{ type: "hp.apply", id: "pc1", damage: 1 }]);
      eng.advance();
      const after = eng.syncFor(who, known);
      const doc = mergeSync(cache, after).doc;
      if (who.role === "player" && ["library", "bestiary", "portraits", "faceChoice", "sessionSlow"].includes(name)) {
        assert.ok(!check(doc), name + " party: sigue redactado");
      } else {
        assert.ok(check(doc), name + " " + who.role + ": el cambio de la ventana llega");
      }
    }
  }
});

test("fuzz con fotos en la ventana entre run y advance converge", async () => {
  const doc0 = campaign();
  doc0.chars[0].hp = 100; doc0.chars[0].maxHp = 100;
  doc0.chars[1].hidden = false;
  doc0.chars[1].hp = 100; doc0.chars[1].maxHp = 100;
  doc0.chars[1].mx = 9; doc0.chars[1].my = 3;
  doc0.session.showWallsToParty = true;
  const eng = engineWith(doc0);
  const screen = { id: "c-tv", name: "Tele", role: "screen", charId: null };
  const viewers = [dm, player, screen].map(who => ({ who, cache: null, known: {}, doc: null }));
  eng.advance();
  const pull = v => {
    const payload = eng.syncFor(v.who, v.known);
    const merged = mergeSync(v.cache, payload);
    v.cache = merged.cache;
    v.doc = merged.doc;
    v.known = applyVersionDelta(v.known, payload);
  };
  viewers.forEach(pull);
  let seed = 123456789;
  const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff;
  const pick = list => list[Math.floor(rnd() * list.length)];
  let uid = 0;
  const makeOp = () => {
    const i = uid++;
    return pick([
      () => ({ type: "shape.add", shape: { id: "sh" + i, kind: "circle", x: 1 + (i % 8), y: 1 + (i % 6), party: true } }),
      () => ({ type: "drawing.add", drawing: { id: "dr" + i, points: [[1, 1], [2 + (i % 5), 3]], party: true } }),
      () => ({ type: "library.set", item: { id: "lib1", title: "Cuaderno " + i, kind: "notebook",
        sections: [{ id: "s1", title: "Notas", text: "texto " + i }] } }),
      () => ({ type: "bestiary.set", list: [{ id: "beast1", name: "Bestia " + i, traits: "t" + i }] }),
      () => ({ type: "spellLib.set", spell: { id: "sp1", name: "Conjuro " + i, text: "x" + i } }),
      () => ({ type: "char.patch", id: "pc1", fields: { notes: "notas " + i } }),
      () => ({ type: "session.patch", fields: { notes: "DM " + i, title: "Titulo " + i } }),
      () => ({ type: "token.move", id: "pc1", x: 1 + (i % 6), y: 1 + (i % 5) }),
      () => ({ type: "token.move", id: "mon1", x: 7 + (i % 9), y: 1 + (i % 9) }),
      () => ({ type: "token.move", id: "mon1", x: 7 + (i % 9), y: 1 + (i % 9) }),
      () => ({ type: "token.move", id: "mon1", x: 7 + (i % 9), y: 1 + (i % 9) }),
      () => ({ type: "token.move", id: "mon1", x: 7 + (i % 9), y: 1 + (i % 9) }),
      () => ({ type: "char.patch", id: "mon1", fields: { hidden: i % 2 === 0 } }),
      () => ({ type: "char.patch", id: "mon1", fields: { hidden: i % 2 === 0 } }),
      () => ({ type: "hp.apply", id: "pc1", damage: 1 }),
      () => ({ type: "hp.apply", id: "pc1", heal: 1 }),
      () => ({ type: "hp.apply", id: "mon1", damage: 1 }),
      () => ({ type: "hp.apply", id: "mon1", heal: 1 }),
      () => ({ type: "pin.set", pin: { id: "pin" + i, x: 1, y: 1, text: "nota " + i, party: true, discovered: true } }),
      () => ({ type: "wall.add", wall: { id: "w" + i, points: [[0, i % 5], [3, i % 5]] } }),
      () => ({ type: "map.cells", patch: { [(i % 9) + "," + (i % 7)]: "rough" } }),
      () => ({ type: "face.set", set: { beast1: i % 2 ? "icon" : "photo" } }),
      () => ({ type: "portrait.set", set: { beast1: "img" + i + ".png" } }),
      () => ({ type: "ping", x: 2, y: 2 }),
      () => ({ type: "aim.set", from: "pc1", to: [] })
    ])();
  };
  const project = doc => ({
    chars: (doc.chars || []).map(c => [c.id, c.hp, c.mx, c.my, c.notes || "", c.traits || ""]),
    maps: (doc.maps || []).map(m => [m.id, m.cols, (m.shapes || []).map(s => s.id),
      (m.drawings || []).map(d => d.id), (m.pins || []).map(p => p.id),
      (m.walls || []).map(w => w.id), m.cells || {},
      [...(m.explored || [])].sort(),
      Array.isArray(m.visible) ? [...m.visible].sort() : null,
      Array.isArray(m.fringe) ? [...m.fringe].sort() : null,
      Array.isArray(m.hints) ? m.hints : null]),
    library: (doc.library || []).map(x => x.title),
    bestiary: (doc.bestiary || []).map(x => x.name),
    spellLib: (doc.spellLib || []).map(x => x.name),
    portraits: doc.portraits || null,
    faceChoice: doc.faceChoice || null,
    session: [doc.session.activeMapId, doc.session.notes, doc.session.title]
  });
  for (let round = 0; round < 120; round++) {
    const ops = Array.from({ length: 1 + Math.floor(rnd() * 3) }, makeOp);
    const out = await eng.run(dm, ops);
    assert.equal(out.error, null, "round " + round + ": " + out.error);
    if (rnd() < 0.7) pull(pick(viewers));
    if (rnd() < 0.3) viewers.forEach(pull);
    if (rnd() < 0.8) {
      eng.advance();
      viewers.forEach(pull);
      for (const v of viewers) {
        assert.deepEqual(project(v.doc), project(eng.snapshot(v.who)),
          "round " + round + " " + v.who.role + " converge tras advance");
      }
    }
  }
  eng.advance();
  viewers.forEach(pull);
  for (const v of viewers) {
    assert.deepEqual(project(v.doc), project(eng.snapshot(v.who)), v.who.role + " converge al final");
  }
});

test("las pistas de la penumbra se actualizan con cualquier operacion que las toque", async () => {
  const hint = [{ x: 16, y: 10, n: 1 }];
  const cases = [
    ["token.move sale de la penumbra", 16, null, { type: "token.move", id: "mon1", x: 22, y: 10 }, []],
    ["token.move entra en la penumbra", 22, null, { type: "token.move", id: "mon1", x: 16, y: 10 }, hint],
    ["token.moveMany entra", 22, null, { type: "token.moveMany", moves: [{ id: "mon1", x: 16, y: 10 }] }, hint],
    ["portal.cross en el mismo mapa entra", 22,
      doc => { doc.maps[0].portals = [{ id: "p1", x: 22, y: 10, auto: false, ask: true, label: "Escalera",
        toMap: doc.maps[0].id, toX: 16, toY: 10 }]; },
      doc => ({ type: "portal.cross", mapId: doc.maps[0].id, portalId: "p1", ids: ["mon1"] }), hint],
    ["char.patch hidden", 16, null, { type: "char.patch", id: "mon1", fields: { hidden: true } }, []],
    ["char.patch mx entra", 22, null, { type: "char.patch", id: "mon1", fields: { mx: 16 } }, hint],
    ["char.patch hp a cero", 16, null, { type: "char.patch", id: "mon1", fields: { hp: 0 } }, []],
    ["char.add en la penumbra", 22, null,
      doc => ({ type: "char.add", chars: [{ id: "mon2", kind: "monster", name: "Orco", hp: 9, maxHp: 9,
        hidden: false, mapId: doc.maps[0].id, mx: 16, my: 10 }] }), hint],
    ["char.remove de la penumbra", 16, null, { type: "char.remove", id: "mon1" }, []],
    ["hp.apply lo mata", 16, null, { type: "hp.apply", id: "mon1", damage: 99 }, []],
    ["spell.cast lo mata", 16, null,
      { type: "spell.cast", casterId: "pc1", spellId: "sp-hit", targets: ["mon1"] }, []],
    ["attack.resolve lo mata", 16, null,
      { type: "attack.resolve", attackerId: "pc1", targetId: "mon1",
        attack: { name: "Aliento", save: "dex 30", damage: "7" } }, []]
  ];
  const screen = { id: "c-tv", name: "Tele", role: "screen", charId: null };
  for (const [name, monsterX, setup, op, expected] of cases) {
    const doc0 = fringeDoc(monsterX);
    if (setup) setup(doc0);
    const eng = engineWith(doc0);
    eng.advance();
    const viewers = [player, screen].map(who => {
      const first = eng.syncFor(who, {});
      return { who, known: first.allSlowVersions, cache: mergeSync(null, first).cache };
    });
    const out = await eng.run(dm, [typeof op === "function" ? op(doc0) : op]);
    assert.equal(out.error, null, name + ": " + out.error);
    eng.advance();
    for (const v of viewers) {
      const next = eng.syncFor(v.who, v.known);
      const merged = mergeSync(v.cache, next).doc;
      const server = eng.snapshot(v.who).maps[0];
      assert.deepEqual(merged.maps[0].hints, expected, name + " " + v.who.role + ": pistas");
      assert.deepEqual([...merged.maps[0].visible].sort(), [...server.visible].sort(), name + " " + v.who.role + ": visible");
      assert.deepEqual([...merged.maps[0].fringe].sort(), [...server.fringe].sort(), name + " " + v.who.role + ": penumbra");
    }
  }
});

test("mover una criatura lejos de la penumbra no reenvia lo visible", async () => {
  const eng = engineWith(fringeDoc(22));
  eng.advance();
  const first = eng.syncFor(player, {});
  const { cache } = mergeSync(null, first);
  await eng.run(dm, [{ type: "token.move", id: "mon1", x: 24, y: 10 }]);
  eng.advance();
  const next = eng.syncFor(player, first.allSlowVersions);
  assert.deepEqual(Object.keys(next.slow), [], "sin cambios en las pistas, nada lento viaja");
  assert.deepEqual(mergeSync(cache, next).doc.maps[0].hints, []);
});

test("ids repetidos al crear fichas y mapas estrenan id y no se pisan las notas", async () => {
  const eng = engineWith(campaign());
  eng.advance();
  const out = await eng.run(dm, [{ type: "char.add", chars: [
    { id: "dup", kind: "pc", name: "Primera", notes: "notas de la primera" },
    { id: "dup", kind: "pc", name: "Segunda", notes: "notas de la segunda" },
    { id: "pc1", kind: "pc", name: "Copia", notes: "notas de la copia" }
  ] }]);
  assert.equal(out.error, null);
  const ids = eng.doc.chars.map(c => c.id);
  assert.equal(new Set(ids).size, ids.length, "ningun id repetido");
  assert.equal(eng.doc.chars.find(c => c.name === "Primera").id, "dup", "la primera conserva el id");
  assert.equal(eng.doc.chars.find(c => c.name === "Ana").id, "pc1", "la que ya estaba conserva el suyo");
  eng.advance();
  for (const who of [dm, player]) {
    const merged = mergeSync(null, eng.syncFor(who, {})).doc;
    const notes = Object.fromEntries(merged.chars.map(c => [c.name, c.notes]));
    assert.equal(notes.Ana, "secreto de ficha", who.role);
    assert.equal(notes.Primera, "notas de la primera", who.role);
    assert.equal(notes.Segunda, "notas de la segunda", who.role);
    assert.equal(notes.Copia, "notas de la copia", who.role);
  }

  const newcomer = { id: "c-new", name: "Nuevo", role: "player", charId: null };
  const joined = await eng.run(newcomer, [{ type: "char.add", char: { id: "pc1", kind: "pc", name: "Recien llegado" } }]);
  assert.equal(joined.error, null);
  assert.notEqual(newcomer.charId, "pc1", "no se queda con la ficha de Ana");
  assert.equal(eng.doc.chars.find(c => c.id === newcomer.charId).name, "Recien llegado");

  const activeBefore = eng.doc.session.activeMapId;
  const added = await eng.run(dm, [{ type: "map.add", map: { id: activeBefore, name: "Mapa copia", cols: 12, rows: 12 } }]);
  assert.equal(added.error, null);
  const mapIds = eng.doc.maps.map(m => m.id);
  assert.equal(new Set(mapIds).size, mapIds.length, "ningun mapa repetido");
  assert.notEqual(eng.doc.session.activeMapId, activeBefore, "el activo es el mapa nuevo");
  assert.equal(eng.doc.maps.find(m => m.id === eng.doc.session.activeMapId).name, "Mapa copia");
  eng.advance();
  const mergedMaps = mergeSync(null, eng.syncFor(dm, {})).doc.maps;
  assert.deepEqual(mergedMaps.map(m => m.name).sort(), ["Activo", "Inactivo", "Mapa copia"]);

  const noId = await eng.run(dm, [{ type: "map.add", map: { name: "Sin id", cols: 10, rows: 10 } }]);
  assert.equal(noId.error, null);
  assert.equal(eng.doc.maps.find(m => m.id === eng.doc.session.activeMapId).name, "Sin id");
});

test("cambiar el id con un patch se rechaza y no toca lo demas", async () => {
  const eng = engineWith(campaign());
  eng.advance();
  const dup = await eng.run(dm, [{ type: "char.patch", id: "mon1", fields: { id: "pc1", notes: "parche" } }]);
  assert.ok(dup.error, "id repetido rechazado");
  assert.equal(eng.doc.chars[1].id, "mon1");
  assert.notEqual(eng.doc.chars[1].notes, "parche", "el resto del patch tampoco entra");
  const same = await eng.run(dm, [{ type: "char.patch", id: "mon1", fields: { id: "mon1", notes: "parche" } }]);
  assert.equal(same.error, null, "el mismo id no es un cambio");
  assert.equal(eng.doc.chars[1].notes, "parche");

  const otherMap = eng.doc.maps[1].id;
  const mapDup = await eng.run(dm, [{ type: "map.patch", id: otherMap,
    fields: { id: eng.doc.maps[0].id, name: "Renombrado" } }]);
  assert.ok(mapDup.error, "id de mapa repetido rechazado");
  assert.equal(eng.doc.maps[1].id, otherMap);
  assert.equal(eng.doc.maps[1].name, "Inactivo");
});

test("reconectar sin anunciar versiones suelta lo explorado que ya no existe", async () => {
  const eng = engineWith(campaign());
  eng.advance();
  const first = eng.syncFor(player, {});
  const { cache, doc: joined } = mergeSync(null, first);
  assert.ok(joined.maps[0].explored.includes("17,1"), "al entrar tiene el bloque lejano");
  assert.ok(cache["mapExplored:1,0"], "y queda guardado");

  const map = eng.doc.maps[0];
  await eng.run(dm, [{ type: "map.patch", id: map.id,
    fields: { explored: map.explored.filter(k => { const [x, y] = k.split(",").map(Number); return x < 16 && y < 16; }) } }]);
  eng.advance();
  assert.ok(!eng.doc.maps[0].explored.includes("17,1"), "en el servidor ya no esta");

  const announced = eng.syncFor(player, first.allSlowVersions);
  assert.ok(!announced.slowReset, "anunciando no hay reinicio");
  assert.ok(announced.slowRemoved.includes("mapExplored:1,0"));
  assert.ok(!announced.slow.spellLib && !announced.slow["mapExplored:0,0"], "lo que no cambio no viaja");
  assert.ok(!mergeSync(cache, announced).doc.maps[0].explored.includes("17,1"));

  const silent = eng.syncFor(player, {});
  assert.equal(silent.slowReset, true, "sin anuncio el servidor manda todo y avisa");
  const merged = mergeSync(cache, silent);
  assert.ok(!merged.doc.maps[0].explored.includes("17,1"), "el bloque viejo no resucita");
  assert.equal(merged.cache["mapExplored:1,0"], undefined, "ni queda en la cache");
  const versions = applyVersionDelta(first.allSlowVersions, silent);
  assert.equal(versions["mapExplored:1,0"], undefined, "ni en las versiones guardadas");
  const back = eng.syncFor(player, versions);
  assert.deepEqual(Object.keys(back.slow), [], "ya converge: reconectar otra vez no reenvia nada");
  assert.deepEqual([...mergeSync(merged.cache, back).doc.maps[0].explored].sort(),
    [...merged.doc.maps[0].explored].sort());
});

test("mergeSync conserva la misma lista de explorado cuando no cambia ningun bloque", async () => {
  const eng = engineWith(campaign());
  eng.advance();
  const first = eng.syncFor(player, {});
  const m1 = mergeSync(null, first);
  await eng.run(player, [{ type: "chat", text: "Hola" }]);
  eng.advance();
  const next = eng.syncFor(player, first.allSlowVersions);
  const m2 = mergeSync(m1.cache, next);
  assert.equal(m2.doc.maps[0].explored, m1.doc.maps[0].explored, "sin cambios en explorado se conserva la referencia para las caches del mapa");
});

test("deshacer tras dos operaciones sin advance no olvida lo explorado donde esta el personaje", async () => {
  const doc = emptyDoc(), map = doc.maps[0];
  Object.assign(map, { cols: 30, rows: 20, radius: 4, remember: true, explored: [] });
  doc.session.showMapToParty = true;
  doc.chars = [normalizeChar({ id: "pc1", kind: "pc", name: "Ana", mapId: map.id, mx: 2, my: 2 })];
  const eng = engineWith(doc);
  eng.advance();
  assert.ok(!eng.doc.maps[0].explored.includes("20,10"), "la zona nueva empieza sin explorar");

  /* Dos operaciones seguidas antes de advance(): la segunda guarda en el historial
     al personaje ya en la zona nueva, pero con el explorado de antes */
  await eng.run(dm, [{ type: "token.move", id: "pc1", x: 20, y: 10 }]);
  await eng.run(dm, [{ type: "map.cells", mapId: map.id, patch: { "0,0": "wall" } }]);
  eng.advance();
  assert.ok(eng.doc.maps[0].explored.includes("20,10"));

  await eng.run(dm, [{ type: "undo" }]);
  eng.advance();
  assert.ok(eng.doc.maps[0].explored.includes("20,10"), "al deshacer sigue explorada la casilla del personaje");

  await eng.run(dm, [{ type: "token.move", id: "pc1", x: 2, y: 2 }]);
  eng.advance();
  assert.ok(eng.doc.maps[0].explored.includes("20,10"), "y al marcharse la party la sigue recordando");
});

test("la vista previa del DM es lo que recibe la tele, sin tocar la partida", () => {
  const doc = fringeDoc(12);
  doc.chars.push(normalizeChar({ id: "mon2", kind: "monster", name: "Emboscado", hidden: true, mapId: doc.maps[0].id, mx: 11, my: 10 }));
  doc.chars.push(normalizeChar({ id: "mon3", kind: "monster", name: "Lejano", hidden: false, mapId: doc.maps[0].id, mx: 28, my: 10 }));
  const eng = engineWith(doc);
  eng.advance();
  const before = JSON.stringify(doc), seen = asParty(doc);
  assert.equal(JSON.stringify(doc), before);
  assert.deepEqual(seen.chars.map(c => c.id), ["pc1", "mon1"]);
  const tv = eng.snapshot({ id: "c-tv", name: "Tele", role: "screen", charId: null });
  assert.deepEqual(seen.chars, tv.chars);
  assert.deepEqual(seen.maps, tv.maps);
  assert.deepEqual(seen.session, tv.session);
});

test("deshacer tras liberar un personaje le devuelve la ficha y el jugador puede seguir tocándola", async () => {
  let presence = 0;
  const eng = createEngine({ rid, onPresence: () => presence++ });
  eng.doc = campaign();
  const seat = eng.join({ name: "Ana", role: "player", charId: "pc1" }, { checkPin: false });
  assert.ok(seat.client, "la jugadora entra con su personaje");
  eng.setOnline(seat.client, true);

  await eng.run(dm, [{ type: "char.release", id: "pc1" }]);
  assert.equal(seat.client.charId, null, "el DM lo ha liberado");
  const blocked = await eng.run(seat.client, [{ type: "char.patch", id: "pc1", fields: { xp: 5 } }]);
  assert.ok(blocked.error, "sin personaje no puede tocar la ficha");

  const beforeUndo = presence;
  const undone = await eng.run(dm, [{ type: "undo" }]);
  assert.equal(undone.error, null);
  assert.equal(seat.client.charId, "pc1", "deshacer le devuelve el personaje");
  assert.ok(presence > beforeUndo, "se avisa de la presencia");
  const patched = await eng.run(seat.client, [{ type: "char.patch", id: "pc1", fields: { xp: 7 } }]);
  assert.equal(patched.error, null);
  assert.equal(eng.doc.chars.find(c => c.id === "pc1").xp, 7);
});

test("deshacer un personaje recién creado deja al jugador sin ficha", async () => {
  const eng = createEngine({ rid });
  eng.doc = campaign();
  const seat = eng.join({ name: "Nuevo", role: "player" }, { checkPin: false });
  assert.ok(seat.client);
  eng.setOnline(seat.client, true);
  const added = await eng.run(seat.client, [{ type: "char.add", char: { id: "pc-nuevo", kind: "pc", name: "Nuevo" } }]);
  assert.equal(added.error, null);
  assert.equal(seat.client.charId, "pc-nuevo");
  await eng.run(dm, [{ type: "undo" }]);
  assert.equal(seat.client.charId, null, "deshacer le quita la ficha que se hizo");
  assert.ok(!eng.doc.chars.some(c => c.id === "pc-nuevo"));
});

test("una operación rechazada, una expulsión o un cambio vacío no gastan el deshacer", async () => {
  const eng = createEngine({ rid });
  eng.doc = campaign();
  const dmSeat = eng.join({ name: "DM", role: "dm" }, { checkPin: false });
  const seat = eng.join({ name: "Ana", role: "player", charId: "pc1" }, { checkPin: false });
  const moved = await eng.run(dmSeat.client, [{ type: "token.move", id: "pc1", x: 3, y: 3 }]);
  assert.equal(moved.error, null);
  const rejected = await eng.run(dmSeat.client, [{ type: "token.move", id: "no-existe", x: 3, y: 3 }]);
  assert.ok(rejected.error, "la operación mala se rechaza");
  const kicked = await eng.run(dmSeat.client, [{ type: "client.kick", id: seat.client.id }]);
  assert.equal(kicked.error, null);
  assert.ok(!eng.clients.has(seat.token));
  const noop = await eng.run(dmSeat.client, [{ type: "char.patch", id: "pc1", fields: {} }]);
  assert.equal(noop.error, null);

  const undone = await eng.run(dmSeat.client, [{ type: "undo" }]);
  assert.equal(undone.error, null);
  assert.equal(eng.doc.chars.find(c => c.id === "pc1").mx, 1, "deshace el movimiento, no el ruido");
  const empty = await eng.run(dmSeat.client, [{ type: "undo" }]);
  assert.match(empty.error || "", /No queda nada/);
});

test("deshacer devuelve el personaje a su jugador aunque otro lo reclamara después", async () => {
  const eng = createEngine({ rid });
  eng.doc = campaign();
  const dmSeat = eng.join({ name: "DM", role: "dm" }, { checkPin: false });
  const ana = eng.join({ name: "Ana", role: "player", charId: "pc1" }, { checkPin: false });
  eng.setOnline(ana.client, true);
  const moved = await eng.run(dmSeat.client, [{ type: "token.move", id: "pc1", x: 3, y: 3 }]);
  assert.equal(moved.error, null);

  eng.setOnline(ana.client, false);
  ana.client.seen = 0;
  const bob = eng.join({ name: "Bob", role: "player", charId: "pc1" }, { checkPin: false });
  assert.equal(bob.client.charId, "pc1");
  assert.equal(ana.client.charId, null, "Bob le quitó la ficha a Ana");
  assert.equal(eng.doc.chars.find(c => c.id === "pc1").claimedBy, "Bob");

  const undone = await eng.run(dmSeat.client, [{ type: "undo" }]);
  assert.equal(undone.error, null);
  assert.equal(ana.client.charId, "pc1", "deshacer le devuelve la ficha a Ana");
  assert.equal(bob.client.charId, null, "Bob no se queda con una ficha que no es suya");
  assert.equal(eng.doc.chars.find(c => c.id === "pc1").claimedBy, "Ana");
});

test("deshacer no borra quién llevaba un personaje tras echar a su jugador", async () => {
  const eng = createEngine({ rid });
  const doc = campaign();
  doc.chars.find(c => c.id === "pc1").name = "Borin";
  eng.doc = doc;
  const dmSeat = eng.join({ name: "DM", role: "dm" }, { checkPin: false });
  const beto = eng.join({ name: "Beto", role: "player", charId: "pc1" }, { checkPin: false });
  eng.setOnline(beto.client, true);
  assert.equal(eng.doc.chars.find(c => c.id === "pc1").claimedBy, "Beto");

  const kicked = await eng.run(dmSeat.client, [{ type: "client.kick", id: beto.client.id }]);
  assert.equal(kicked.error, null);
  assert.ok(!eng.clients.has(beto.token));
  const hit = await eng.run(dmSeat.client, [{ type: "hp.apply", id: "mon1", damage: 2 }]);
  assert.equal(hit.error, null);

  const undone = await eng.run(dmSeat.client, [{ type: "undo" }]);
  assert.equal(undone.error, null);
  assert.equal(eng.doc.chars.find(c => c.id === "pc1").claimedBy, "Beto",
    "deshacer el daño no olvida que Beto llevaba a Borin");
});

test("deshacer no borra el nombre de quien llevaba un personaje sin sesión activa", async () => {
  const eng = createEngine({ rid });
  const doc = campaign();
  const borin = doc.chars.find(c => c.id === "pc1");
  borin.name = "Borin";
  borin.claimedBy = "Beto";
  eng.doc = doc;
  const dmSeat = eng.join({ name: "DM", role: "dm" }, { checkPin: false });
  assert.ok(![...eng.clients.values()].some(c => c.name === "Beto" && c.charId === "pc1"));

  const hit = await eng.run(dmSeat.client, [{ type: "hp.apply", id: "mon1", damage: 2 }]);
  assert.equal(hit.error, null);
  const undone = await eng.run(dmSeat.client, [{ type: "undo" }]);
  assert.equal(undone.error, null);
  assert.equal(eng.doc.chars.find(c => c.id === "pc1").claimedBy, "Beto",
    "deshacer un cambio ajeno no libera a un jugador ausente");
});

test("deshacer una ficha recién añadida deja sin ficha al jugador que se unió a ella", async () => {
  const eng = createEngine({ rid });
  eng.doc = campaign();
  const dmSeat = eng.join({ name: "DM", role: "dm" }, { checkPin: false });
  const added = await eng.run(dmSeat.client, [{ type: "char.add", chars: [{ id: "X", kind: "pc", name: "X" }] }]);
  assert.equal(added.error, null);
  const player = eng.join({ name: "Nuevo", role: "player", charId: "X" }, { checkPin: false });
  assert.equal(player.client.charId, "X");
  eng.setOnline(player.client, true);

  const undone = await eng.run(dmSeat.client, [{ type: "undo" }]);
  assert.equal(undone.error, null);
  assert.ok(!eng.doc.chars.some(c => c.id === "X"));
  assert.equal(player.client.charId, null, "no queda un personaje colgado que ya no existe");
});

test("un lote que falla a medias deja deshacer lo que sí aplicó", async () => {
  const eng = createEngine({ rid });
  eng.doc = campaign();
  const dmSeat = eng.join({ name: "DM", role: "dm" }, { checkPin: false });
  const res = await eng.run(dmSeat.client, [
    { type: "token.move", id: "pc1", x: 3, y: 3 },
    { type: "token.move", id: "no-existe", x: 1, y: 1 }
  ]);
  assert.ok(res.error, "la segunda operación falla");
  assert.equal(res.applied, 1);
  assert.equal(eng.doc.chars.find(c => c.id === "pc1").mx, 3);

  const undone = await eng.run(dmSeat.client, [{ type: "undo" }]);
  assert.equal(undone.error, null, "lo que sí entró se puede deshacer");
  assert.equal(eng.doc.chars.find(c => c.id === "pc1").mx, 1);
});

test("una foto enorme no vacía el historial de deshacer", async () => {
  const eng = createEngine({ rid });
  const doc = campaign();
  doc.session.notes = "x".repeat(9 * 1024 * 1024);
  eng.doc = doc;
  const dmSeat = eng.join({ name: "DM", role: "dm" }, { checkPin: false });
  const moved = await eng.run(dmSeat.client, [{ type: "token.move", id: "pc1", x: 3, y: 3 }]);
  assert.equal(moved.error, null);

  const undone = await eng.run(dmSeat.client, [{ type: "undo" }]);
  assert.equal(undone.error, null, "la única foto se conserva aunque pase del límite");
  assert.equal(eng.doc.chars.find(c => c.id === "pc1").mx, 1);
  assert.equal(eng.doc.session.notes.length, 9 * 1024 * 1024);
});
