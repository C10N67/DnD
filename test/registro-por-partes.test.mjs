/* El registro viaja por partes: entero la primera vez y luego solo lo nuevo.
   Un aparato que va juntando las partes tiene que acabar siempre con el mismo
   registro que le daría el servidor entero, pase lo que pase entre medias:
   entradas nuevas, el tope de 150, borrar, deshacer, susurros y cambiar de
   personaje. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine } from "../public/js/engine.js";
import { mergeSync, mergeLog } from "../public/js/sync.js";
import { emptyDoc, normalizeChar } from "../public/js/schema.js";

let n = 0;
const rid = () => "r" + (n++).toString(36).padStart(5, "0");

function table() {
  const doc = emptyDoc();
  doc.chars = [
    normalizeChar({ id: "pc1", kind: "pc", name: "Ana", hp: 10, maxHp: 10 }),
    normalizeChar({ id: "pc2", kind: "pc", name: "Bru", hp: 10, maxHp: 10 })
  ];
  const eng = createEngine({ rid });
  eng.doc = doc;
  const dm = { id: "c-dm", name: "DM", role: "dm", charId: null, logDelta: true };
  const ana = { id: "c-ana", name: "Ana", role: "player", charId: "pc1", logDelta: true };
  const tv = { id: "c-tv", name: "Tele", role: "screen", charId: null, logDelta: true };
  return { eng, dm, ana, tv };
}

/* Un aparato: junta lo que le llega como lo hace net.js, con lo que llega
   copiado, como por la red (el registro del DM es el del propio motor) */
function device(eng, client) {
  let slow = null, log = [], known = {};
  return {
    pull() {
      const raw = eng.syncFor(client, known);
      known = raw.allSlowVersions || raw.slowVersions;
      const p = JSON.parse(JSON.stringify(raw));   // como por la red
      log = mergeLog(log, p);
      const merged = mergeSync(slow, p);
      slow = merged.cache;
      return p;
    },
    get log() { return log; }
  };
}
const full = (eng, client) => eng.snapshot(client).log;
const ids = list => list.map(e => e.id);

test("la primera vez va entero y luego solo lo nuevo", async () => {
  const { eng, ana } = table();
  await eng.run(ana, [{ type: "chat", text: "hola" }]);
  eng.advance();
  const dev = device(eng, ana);
  const first = dev.pull();
  assert.ok(Array.isArray(first.doc.log), "la primera vez lleva el registro entero");
  await eng.run(ana, [{ type: "chat", text: "otra" }]);
  eng.advance();
  const next = dev.pull();
  assert.equal(next.doc.log, undefined, "después no lleva el registro entero");
  assert.equal(next.logTail.length, 1);
  assert.deepEqual(ids(dev.log), ids(full(eng, ana)));
  /* Sin nada nuevo, la cola va vacía */
  await eng.run(ana, [{ type: "token.move", id: "pc1", x: 1, y: 1 }]);
  eng.advance();
  assert.equal(dev.pull().logTail.length, 0);
});

test("pasado el tope de 150, el aparato suelta lo viejo igual que el servidor", async () => {
  const { eng, dm, ana } = table();
  const dd = device(eng, dm), da = device(eng, ana);
  eng.advance(); dd.pull(); da.pull();
  for (let i = 0; i < 40; i++) {
    const ops = Array.from({ length: 7 }, (_, k) => ({ type: "chat", text: `m${i}-${k}` }));
    await eng.run(i % 2 ? dm : ana, ops);
    eng.advance();
    dd.pull(); da.pull();
    assert.deepEqual(ids(dd.log), ids(full(eng, dm)));
    assert.deepEqual(ids(da.log), ids(full(eng, ana)));
  }
  assert.equal(dd.log.length, 150);
});

test("borrar el registro, deshacer o cargar otra partida lo mandan entero", async () => {
  const { eng, dm, ana } = table();
  const da = device(eng, ana);
  await eng.run(ana, [{ type: "chat", text: "uno" }]); eng.advance(); da.pull();
  await eng.run(dm, [{ type: "log.clear" }]); eng.advance();
  let p = da.pull();
  assert.deepEqual(p.doc.log, []);
  assert.deepEqual(da.log, []);
  await eng.run(dm, [{ type: "hp.apply", id: "pc1", damage: 2 }]); eng.advance(); da.pull();
  await eng.run(dm, [{ type: "undo" }]); eng.advance();
  p = da.pull();
  assert.ok(Array.isArray(p.doc.log), "tras deshacer va entero");
  assert.deepEqual(ids(da.log), ids(full(eng, ana)));
});

test("los susurros: cada uno junta solo lo suyo, y al cambiar de personaje se rehace", async () => {
  const { eng, dm, ana, tv } = table();
  const da = device(eng, ana), dt = device(eng, tv);
  eng.advance(); da.pull(); dt.pull();
  await eng.run(dm, [{ type: "chat", text: "secreto para Bru", to: ["pc2"] }]);
  await eng.run(dm, [{ type: "chat", text: "para todos" }]);
  eng.advance(); da.pull(); dt.pull();
  assert.deepEqual(da.log.map(e => e.text), ["para todos"]);
  assert.deepEqual(dt.log.map(e => e.text), ["para todos"]);
  /* Ana pasa a llevar a Bru: ahora puede leer el susurro de antes */
  ana.charId = "pc2";
  eng.advance();
  const p = da.pull();
  assert.ok(Array.isArray(p.doc.log), "con otro personaje el registro va entero");
  assert.deepEqual(da.log.map(e => e.text), ["secreto para Bru", "para todos"]);
});

test("un aparato antiguo, que no lo pide, sigue recibiendo el registro entero", async () => {
  const { eng, ana } = table();
  ana.logDelta = false;
  eng.advance(); eng.syncFor(ana, {});
  await eng.run(ana, [{ type: "chat", text: "hola" }]); eng.advance();
  const p = eng.syncFor(ana, {});
  assert.deepEqual(p.doc.log.map(e => e.text), ["hola"]);
  assert.equal(p.logTail, undefined);
});
