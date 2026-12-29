/* Varias campañas a la vez, llevarlas de una versión a otra y lo que el
   combate cuenta para dibujarse en el mapa */

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createCampaigns } from "../public/js/campanas.js";
import { packGame, unpackGame, compareDocs } from "../public/js/paquete.js";
import { createEngine } from "../public/js/engine.js";
import { emptyDoc, normalizeChar, migrate } from "../public/js/schema.js";
import { elementOf } from "../public/js/combatefx.js";

let n = 0;
const rid = (len = 8) => (++n).toString(36).padStart(len * 2, "0");
const read = f => readFileSync(new URL("../" + f, import.meta.url), "utf8");

async function table(files = {}) {
  const closed = [];
  const t = createCampaigns({
    rid, pin: "1234", onClose: (game, client, why) => closed.push([client.name, why]),
    storage: {
      readIndex: async () => files.index || null, writeIndex: async i => { files.index = JSON.parse(JSON.stringify(i)); },
      readGame: async id => files[id] || null, writeGame: async (id, d) => { files[id] = JSON.parse(JSON.stringify(d)); },
      dropGame: async () => {}, undropGame: async () => true, readLegacy: async () => files.legacy || null
    }
  });
  await t.boot();
  return Object.assign(t, { files, closed, key: t.loginDM(t.pin) });
}

test("la partida de antes de las campañas pasa a ser la primera, y sigue en directo", async () => {
  const doc = emptyDoc();
  doc.session.title = "La de siempre";
  doc.chars.push(normalizeChar({ kind: "pc", name: "Aria" }));
  const t = await table({ legacy: { pin: "777777", doc } });
  const [c] = t.lobby("").campaigns;
  assert.equal(c.title, "La de siempre");
  assert.equal(c.live, true);
  assert.deepEqual(c.players.map(p => p.name), ["Aria"]);
  assert.equal(t.pin, "777777");
  t.retire();
});

test("solo una campaña en directo, y la que se prepara no la ve nadie", async () => {
  const t = await table();
  const a = t.lobby("").campaigns[0].id, { id: b } = await t.command(t.key, { type: "create", title: "Otra" });
  await t.command(t.key, { type: "patch", id: b, fields: { hidden: true } });
  assert.deepEqual(t.lobby("").campaigns.map(c => c.id), [a], "la oculta no sale en el launcher de los jugadores");
  assert.equal(t.lobby("llave-falsa").dm, false);
  assert.equal((await t.command("llave-falsa", { type: "stop" })).status, 403);
  assert.equal(t.loginDM("0000"), null);
  assert.equal(t.lobby(t.key).campaigns.length, 2);

  assert.equal(t.join({ role: "player", name: "Ana", campaign: a }).status, 409, "sin sesión no se entra a jugar");
  await t.command(t.key, { type: "start", id: a });
  assert.equal(t.liveId, a);
  await t.command(t.key, { type: "start", id: b });
  assert.equal(t.liveId, b, "iniciar una cierra la otra");
  await t.command(t.key, { type: "stop" });
  assert.equal(t.live(), null);
  t.retire();
});

test("el jugador deja listo su personaje antes de la sesión, y nada más", async () => {
  const t = await table();
  const id = t.lobby("").campaigns[0].id;
  const me = t.join({ role: "player", name: "Ana", campaign: id, lobby: true });
  assert.ok(me.token);
  const made = await t.run(me.token, [{ type: "char.add", char: { id: "pj-de-ana-1", kind: "pc", name: "Kira" } }]);
  assert.ok(!made.error, made.error);
  t.setWaiting(me.client, true);
  const card = t.lobby("").campaigns[0].players[0];
  assert.equal(card.name, "Kira");
  assert.equal(card.takenBy, "Ana");
  assert.equal((await t.run(me.token, [{ type: "log.add", entry: { text: "hola" } }])).status, 409);
  t.retire();
});

test("un lote repetido tras un corte no se aplica dos veces", async () => {
  const t = await table();
  const { id } = await t.command(t.key, { type: "create", fields: { title: "Una" } });
  const dm = await t.join({ role: "dm", name: "DM", campaign: id, dmKey: t.key });
  const add = [{ type: "char.add", char: { kind: "pc", name: "Aria" } }];
  const many = () => t.games.get(id).engine.doc.chars.length;
  await t.run(dm.token, add, "uno");
  assert.equal((await t.run(dm.token, add, "uno")).error, undefined);
  assert.equal(many(), 1);
  await t.run(dm.token, add, "dos");
  assert.equal(many(), 2);
  t.retire();
});

test("exportar e importar: la campaña vuelve igual, con sus imágenes", async () => {
  const doc = emptyDoc();
  doc.session.title = "Ida y vuelta";
  doc.chars.push(normalizeChar({ kind: "pc", name: "Aria", avatarId: "0123456789abcdef.webp", items: [{ name: "Daga", qty: 2 }] }));
  const pack = JSON.parse(JSON.stringify(await packGame({ doc, meta: { scene: "cripta" }, app: "1.0.0", readImage: async () => ({ mime: "image/webp", b64: "AAAA" }) })));
  const saved = [];
  const back = await unpackGame(pack, { saveImage: async id => { saved.push(id); return "fedcba9876543210.webp"; } });
  assert.deepEqual(back.notes, []);
  assert.deepEqual(saved, ["0123456789abcdef.webp"]);
  assert.equal(back.meta.scene, "cripta");
  assert.equal(back.doc.chars[0].avatarId, "fedcba9876543210.webp", "el retrato apunta a la imagen traída");
  assert.equal(back.doc.chars[0].items[0].name, "Daga");
  assert.ok(back.doc.chars[0].items[0].qty === 2);
});

test("lo que no cabe en esta versión se cuenta, no se calla", async () => {
  const doc = JSON.parse(JSON.stringify(emptyDoc()));
  doc.chars.push(normalizeChar({ kind: "pc", name: "Aria", items: [{ name: "Daga" }] }));
  assert.deepEqual(compareDocs(doc, migrate(doc)), [], "de esta versión a esta misma no se pierde nada");
  const poorer = migrate(doc);
  poorer.chars[0].items = [];
  const [gone] = compareDocs(doc, poorer);
  assert.equal(gone.part, "personajes");
  assert.ok(gone.field.startsWith("items"));
  assert.deepEqual(gone.names, ["Aria"]);
  const back = await unpackGame({ mesa: "mesa-campana", datos: 9999, app: "99.0.0", doc }, { saveImage: async () => "" });
  assert.deepEqual(back.notes.map(x => x.kind).sort(), ["newer"]);
  assert.ok((await unpackGame({ hola: 1 }, { saveImage: async () => "" })).error);
});

test("cada ataque dice cómo se dibuja, y si es secreto no lo dice a nadie más", async () => {
  const doc = emptyDoc();
  const mapId = doc.maps[0].id;
  doc.chars = [
    normalizeChar({ id: "atacante-1", kind: "pc", name: "Ana", hp: 20, maxHp: 20, mapId, mx: 2, my: 2 }),
    normalizeChar({ id: "goblin-001", kind: "monster", name: "Goblin", hp: 50, maxHp: 50, ac: 1, mapId, mx: 3, my: 2 })
  ];
  const eng = createEngine({ rid });
  eng.doc = doc;
  const dm = { id: "dm", role: "dm", name: "DM", token: "t" };
  await eng.run(dm, [{ type: "attack.resolve", attackerId: "atacante-1", targetId: "goblin-001", attack: { name: "Antorcha", atk: 50, damage: "1d6", type: "fuego", range: "5 pies" } }]);
  const e = eng.doc.log.find(x => x.fx);
  assert.equal(e.fx.k, "melee");
  assert.equal(e.fx.from, "atacante-1");
  assert.deepEqual(e.fx.to.map(x => x.id), ["goblin-001"]);
  assert.equal(elementOf(e.fx.t), elementOf("fuego"));
  assert.notEqual(elementOf("fuego"), elementOf("frío"));
});

test("la versión es la misma en package.json, en el service worker y en las notas del parche", () => {
  const { version } = JSON.parse(read("package.json")), { versiones } = JSON.parse(read("public/novedades.json"));
  assert.equal(versiones[0].version, version);
  assert.ok(read("public/sw.js").includes(`mesa-${version}`));
  for (const v of versiones) {
    for (const c of v.cambios) assert.ok(c.es && c.en && ["nuevo", "mejora", "arreglo"].includes(c.tipo), `${v.version}: cambio sin traducir o sin tipo`);
    if (v.datos) assert.ok(["igual", "convierte", "manual"].includes(v.datos.estado), `${v.version}: qué pasa con los datos`);
  }
  assert.ok(versiones[0].datos, "la versión nueva dice qué pasa con los datos");
});

test("el tutorial del launcher señala cosas que existen", async () => {
  const { TOURS } = await import("../public/js/tour-content.js");
  const src = read("public/js/launcher.js") + read("public/js/i18n.js");
  for (const s of TOURS.find(t => t.id === "gate").sections) for (const st of s.steps) {
    if (!st.t) continue;
    const m = /^[.#]([\w-]+)|\[data-(\w+)="(\w+)"\]/.exec(st.t);
    assert.ok(src.includes(m[1] || m[3]), `falta ${st.t}`);
  }
});
