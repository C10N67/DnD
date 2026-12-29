/* Mesa sin servidor: el anfitrión de la versión de prueba.

   Hace en el navegador lo que server.js hace en Node, con el mismo motor
   (engine.js) y el mismo gestor de campañas (campanas.js): recibe entradas, operaciones e imágenes, reparte a cada
   pestaña lo que le toca ver y guarda la partida. Corre dentro de un
   SharedWorker, así que todas las pestañas del mismo navegador juegan la
   misma partida: el DM en una, la pantalla de la tele en otra.

   La partida se guarda en IndexedDB y las imágenes en la caché del
   navegador, de donde las sirve el trabajador de fondo (sw.js) como si
   vinieran de /img/. */

import { createCampaigns } from "./campanas.js";
import { packGame, unpackGame } from "./paquete.js";
import { normalizeChar, normalizeMap, edgeKey, emptyDoc } from "./schema.js";
import { CATALOG_BY_ID } from "./catalog.js";
import { SPELL_LIBRARY } from "./spells.js";

const DB = "mesa-demo";
const STORE = "kv";
export const IMG_CACHE = "mesa-demo-img";

const rid = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, "0")).join("");

/* ---------- IndexedDB, lo mínimo ---------- */
function idb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function kvGet(key) {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE).objectStore(STORE).get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function kvSet(key, value) {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}

/* ---------- Imágenes ---------- */
const EXT = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif",
  /* el sonido ambiente se guarda igual */
  "audio/mpeg": "mp3", "audio/mp3": "mp3", "audio/ogg": "ogg", "audio/wav": "wav", "audio/x-wav": "wav", "audio/wave": "wav",
  "audio/webm": "webm", "audio/mp4": "m4a", "audio/x-m4a": "m4a", "audio/aac": "aac", "audio/flac": "flac",
  /* y los documentos de la biblioteca del DM */
  "application/pdf": "pdf", "text/plain": "txt", "text/markdown": "md", "application/json": "json" };

async function storeImage(base, blob, keep = "") {
  const ext = EXT[blob.type];
  if (!ext) throw new Error(String(blob.type).startsWith("audio/") ? "Formato de audio no admitido: usa MP3, OGG, WAV o M4A" : "Formato de archivo no admitido");
  const id = keep || rid(8) + "." + ext;
  const cache = await caches.open(IMG_CACHE);
  await cache.put(new URL("img/" + id, base).href, new Response(blob, {
    headers: { "Content-Type": blob.type, "Cache-Control": "public, max-age=31536000, immutable" }
  }));
  return id;
}

/* Las copias de la versión de escritorio llevaban las imágenes dentro */
async function absorbImages(base, d) {
  const save = async dataURL => storeImage(base, await (await fetch(dataURL)).blob());
  for (const m of d.maps) {
    if (typeof m.image === "string" && m.image.startsWith("data:") && !m.imageId) m.imageId = await save(m.image).catch(() => "");
    delete m.image;
  }
  for (const c of d.chars) {
    if (typeof c.avatar === "string" && c.avatar.startsWith("data:") && !c.avatarId) c.avatarId = await save(c.avatar).catch(() => "");
    delete c.avatar;
  }
  return d;
}

/* ---------- Partida de ejemplo ----------
   Para que la primera vez haya algo que tocar: cuatro personajes en una sala
   y unos goblins esperando al otro lado de una puerta. */
function sampleDoc(doc) {
  const map = normalizeMap({ ...doc.maps[0], name: "Sala de la guardia", cols: 24, rows: 16, radius: 6, remember: true });
  const edges = {};
  const wall = (x, y, dir) => { edges[edgeKey(x, y, dir)] = "wall"; };
  for (let x = 2; x < 22; x++) { wall(x, 2, "h"); wall(x, 14, "h"); }
  for (let y = 2; y < 14; y++) { wall(2, y, "v"); wall(22, y, "v"); }
  for (let y = 2; y < 14; y++) if (y !== 8) wall(12, y, "v");
  edges[edgeKey(12, 8, "v")] = "door";
  map.edges = edges;

  const pc = (name, className, race, color, hp, ac, mx, my, extra = {}) =>
    normalizeChar({ kind: "pc", name, className, race, color, hp, maxHp: hp, ac, level: 3, speed: 30, mapId: map.id, mx, my, ...extra });
  const goblin = CATALOG_BY_ID.get("cat-goblin");
  const { id: _id, en: _en, hpAvg: _hp, hpDice: _dice, custom: _c, ...goblinSheet } = goblin;
  const foe = (name, hp, ac, mx, my, initiative) =>
    normalizeChar({ ...goblinSheet, kind: "monster", monsterKey: goblin.id, name, hp, maxHp: hp, ac, speed: 30, mapId: map.id, mx, my, initiative });
  /* Fichas de nivel 3 completas, para que la prueba enseñe cómo se juega */
  const atk = (name, atkBonus, damage, type, range) => ({ name, atk: atkBonus, damage, type, range });
  const item = (name, weight, extra = {}) => ({ name, weight, qty: 1, ...extra });
  const feat = (name, source, text) => ({ name, source, text });
  const spells = (...ids) => ids.map(id => ({ ...SPELL_LIBRARY.find(sp => sp.id === id) }));
  doc.chars = [
    pc("Aria", "Pícara", "Elfa", "#4f9d5d", 21, 15, 5, 7, {
      initiative: 17, str: 10, dex: 17, con: 12, int: 13, wis: 12, cha: 14, hitDice: "3d8", vision: 12,
      saves: ["dex", "int"], skills: ["acrobacias", "sigilo", "juego_de_manos", "percepcion", "enganio", "investigacion"],
      attacks: [atk("Espada corta", 5, "1d6+3", "perforante", "5 pies"), atk("Arco corto", 5, "1d6+3", "perforante", "80/320 pies"),
        atk("Daga", 5, "1d4+3", "perforante", "20/60 pies")],
      items: [item("Espada corta", 2, { equipped: true }), item("Arco corto", 2, { equipped: true }), item("Flechas", 0.05, { qty: 20 }),
        item("Daga", 1, { qty: 2 }), item("Armadura de cuero", 10, { equipped: true }), item("Herramientas de ladrón", 1), item("Cuerda de cáñamo", 10, { note: "50 pies" })],
      features: [feat("Ataque furtivo", "Clase", "Una vez por turno, 2d6 de daño extra si tienes ventaja o un aliado está a 5 pies del objetivo."),
        feat("Acción astuta", "Clase", "Correr, Destrabarse o Esconderse como acción adicional."),
        feat("Visión en la oscuridad", "Especie", "Ves en la penumbra a 60 pies como si hubiera luz."),
        feat("Ascendencia feérica", "Especie", "Ventaja contra quedar encantado; la magia no te duerme.")],
      notes: "Busca al hombre de la cicatriz que traicionó a su gremio."
    }),
    pc("Borin", "Guerrero", "Enano", "#c89b4a", 31, 18, 6, 8, {
      initiative: 9, str: 16, dex: 12, con: 16, int: 10, wis: 12, cha: 8, hitDice: "3d10", vision: 24,
      saves: ["str", "con"], skills: ["atletismo", "intimidacion", "percepcion"],
      attacks: [atk("Hacha de batalla", 5, "1d8+3", "cortante", "5 pies"), atk("Hacha de mano", 5, "1d6+3", "cortante", "20/60 pies")],
      items: [item("Hacha de batalla", 4, { equipped: true }), item("Cota de malla", 55, { equipped: true }), item("Escudo", 6, { equipped: true }),
        item("Hacha de mano", 2, { qty: 2 }), item("Raciones", 2, { qty: 5 })],
      features: [feat("Tomar aliento", "Clase", "Como acción adicional recuperas 1d10 + tu nivel de vida, dos veces; recuperas un uso con un descanso corto."),
        feat("Acción súbita", "Clase", "Una acción más en tu turno, una vez por descanso."),
        feat("Estilo de combate: Defensa", "Clase", "+1 a la CA mientras lleves armadura."),
        feat("Resistencia enana", "Especie", "Ventaja en salvaciones contra veneno y resistencia a su daño.")],
      resources: [{ name: "Tomar aliento", uses: 0, max: 2 }, { name: "Acción súbita", uses: 0, max: 1 }]
    }),
    pc("Cael", "Mago", "Humano", "#8878d8", 16, 12, 4, 9, {
      initiative: 12, str: 8, dex: 14, con: 13, int: 16, wis: 12, cha: 10, hitDice: "3d6",
      saves: ["int", "wis"], skills: ["arcanos", "historia", "investigacion"],
      attacks: [atk("Bastón", 1, "1d6-1", "contundente", "5 pies")],
      castAbility: "int", slots: [4, 2, 0, 0, 0, 0, 0, 0, 0],
      spellbook: spells("rayo-de-fuego", "proyectil-magico", "manos-ardientes", "dormir", "telarana"),
      items: [item("Bastón", 4, { equipped: true }), item("Libro de conjuros", 3), item("Bolsa de componentes", 2), item("Tinta y pluma", 0)],
      features: [feat("Recuperación arcana", "Clase", "En un descanso corto recuperas espacios de conjuro que sumen hasta 2 niveles."),
        feat("Truco potente", "Subclase", "Si fallas el ataque de un truco, o el objetivo supera su salvación, recibe la mitad del daño, sin más efectos.")]
    }),
    pc("Dara", "Clériga", "Mediana", "#d99a2b", 24, 16, 5, 10, {
      initiative: 6, str: 12, dex: 10, con: 14, int: 10, wis: 16, cha: 13, hitDice: "3d8", size: "Pequeño",
      saves: ["wis", "cha"], skills: ["medicina", "perspicacia", "religion"],
      attacks: [atk("Maza", 3, "1d6+1", "contundente", "5 pies")],
      castAbility: "wis", slots: [4, 2, 0, 0, 0, 0, 0, 0, 0],
      spellbook: spells("llama-sagrada", "bendecir", "curar-heridas", "palabra-curativa", "saeta-guia", "arma-espiritual"),
      items: [item("Maza", 4, { equipped: true }), item("Cota de escamas", 45, { equipped: true }), item("Escudo", 6, { equipped: true }),
        item("Símbolo sagrado", 1, { equipped: true }), item("Kit de sanador", 3, { note: "10 usos" })],
      features: [feat("Canalizar divinidad", "Clase", "Chispa divina o Expulsar muertos vivientes, dos veces; recuperas un uso con un descanso corto."),
        feat("Fortuna", "Especie", "Si sacas un 1 en el d20, vuelves a tirar y te quedas con el nuevo."),
        feat("Valiente", "Especie", "Ventaja en salvaciones contra quedar asustada.")],
      resources: [{ name: "Canalizar divinidad", uses: 0, max: 2 }]
    }),
    foe("Goblin 1", 7, 15, 16, 6, 14),
    foe("Goblin 2", 7, 15, 17, 9, 11),
    foe("Goblin 3", 7, 15, 19, 7, 8)
  ];
  doc.maps = [map];
  doc.session.activeMapId = map.id;
  doc.session.title = "Partida de prueba";
  doc.session.showMapToParty = true;
  return doc;
}

/* Dos campañas más, para que en el launcher haya entre qué elegir */
function sampleShelf() {
  const hero = (name, className, race, level, color, hp, ac, extra = {}) =>
    normalizeChar({ kind: "pc", name, className, race, level, color, hp, maxHp: hp, ac, speed: 30, ...extra });
  const game = (title, chars) => { const d = emptyDoc(); d.session.title = title; d.chars = chars; return d; };
  return [
    [{ scene: "cripta", emblem: "skull", tagline: "Bajo la abadía hay una corona, y alguien que todavía la lleva puesta." },
      game("La corona de Vael", [
        hero("Ysolde", "Paladín", "Humana", 5, "#d8b25a", 44, 18, { str: 17, dex: 10, con: 14, int: 9, wis: 12, cha: 16 }),
        hero("Quill", "Bardo", "Gnomo", 5, "#c85a9a", 33, 14, { str: 8, dex: 15, con: 13, int: 12, wis: 10, cha: 17 }),
        hero("Ember", "Brujo", "Tiefling", 5, "#b4432f", 35, 13, { str: 9, dex: 14, con: 14, int: 12, wis: 11, cha: 17 })
      ])],
    [{ scene: "tormenta", emblem: "drop", tagline: "El faro lleva tres noches apagado y la marea no baja." },
      game("Mareas de ceniza", [
        hero("Nerea", "Druida", "Semielfa", 3, "#4aa0a8", 24, 14, { str: 10, dex: 14, con: 14, int: 12, wis: 16, cha: 12 }),
        hero("Tovik", "Explorador", "Mediano", 3, "#6f9d4f", 28, 15, { str: 11, dex: 17, con: 13, int: 11, wis: 14, cha: 9 })
      ])]
  ];
}

/* ---------- El anfitrión ---------- */
export function createHost(base) {
  const ports = new Map();          // testigo -> puerto que recibe el flujo
  const watchers = new Map();       // puerto -> { key, token, last }
  let virgin = false;
  const table = createCampaigns({
    rid, absorbImages: d => absorbImages(base, d),
    storage: {
      readIndex: () => kvGet("index"), writeIndex: v => kvSet("index", v),
      readGame: id => kvGet("game:" + id), writeGame: (id, v) => kvSet("game:" + id, v),
      dropGame: async () => {}, undropGame: async () => {},
      async readLegacy() {
        const old = await kvGet("state");
        if (old && old.doc) return { ...old, pin: "" };
        virgin = true;
        return { doc: sampleDoc(emptyDoc()) };
      }
    },
    onPresence: game => presence(game),
    onKick: (game, c) => { for (const [t, port] of ports) if (table.find(t) === null || (table.find(t) || {}).client === c) { ports.delete(t); port.postMessage({ event: "error" }); } },
    onClose: (game, c, why) => {
      for (const [t, port] of ports) if ((table.find(t) || {}).client === c) { ports.delete(t); port.postMessage({ event: "closed", data: { why } }); }
      game.engine.setOnline(c, false);
    },
    onLobby: () => lobbySoon()
  });

  const ready = (async () => {
    try { await table.boot(); } catch { await table.create({ title: "Partida de prueba" }, sampleDoc(emptyDoc())); }
    if (virgin) for (const [meta, doc] of sampleShelf()) table.create(meta, doc);
    await table.saveAll().catch(() => {});
  })();

  let lobbyTimer = null;
  function lobbySoon() {
    if (lobbyTimer) return;
    lobbyTimer = setTimeout(() => {
      lobbyTimer = null;
      for (const [port, w] of watchers) lobbyTo(port, w);
      for (const [t, port] of ports) {
        const who = table.find(t);
        if (who && who.client.role === "dm") port.postMessage({ event: "game", data: { id: who.game.meta.id, live: table.isLive(who.game) } });
      }
    }, 60);
  }
  function lobbyTo(port, w) {
    const mine = table.find(w.token);
    const data = { ...table.lobby(w.key), me: mine ? { campaign: mine.game.meta.id, charId: mine.client.charId } : null }, text = JSON.stringify(data);
    if (text === w.last) return;
    w.last = text;
    port.postMessage({ event: "lobby", data });
  }

  const push = game => {
    table.save(game);
    if (game.pushTimer) return;
    game.pushTimer = setTimeout(() => {
      game.pushTimer = null;
      const engine = game.engine, rev = engine.advance();
      for (const [token, port] of ports) {
        const c = engine.clients.get(token);
        if (!c) continue;
        if (c.syncProto !== 2) {
          port.postMessage({ event: "state", data: { rev, doc: engine.snapshot(c) } });
          continue;
        }
        const payload = engine.syncFor(c, c.slowKnown || {});
        c.slowKnown = payload.allSlowVersions || payload.slowVersions;
        port.postMessage({ event: "state", data: payload });
      }
    }, 30);
  };
  const presence = game => {
    const live = game.engine.presence();
    for (const [token, port] of ports) if (game.engine.clients.has(token)) port.postMessage({ event: "presence", data: live });
  };
  const oops = (error, status = 400) => Object.assign(new Error(error), { status });
  const checked = out => { if (out && out.error) throw oops(out.error, out.status); return out; };

  async function handle(port, msg) {
    await ready;
    const who = msg.token ? table.find(msg.token) : null;
    const c = who && who.client, game = who && who.game, engine = game && game.engine;
    switch (msg.kind) {
      case "hello": { const g = table.live() || [...table.games.values()][0]; return { ...g.engine.hello(), ...table.lobby("") }; }
      case "join": {
        const out = checked(table.join(msg.body, { checkPin: false }));
        return { token: out.token, id: out.client.id, role: out.client.role, charId: out.client.charId, campaign: out.game.meta.id };
      }
      case "ping": return { ok: !!c, playable: !!c && table.canPlay(game, c), campaign: game ? game.meta.id : "" };
      case "stream": {
        if (!c) throw oops("sesión caducada", 401);
        if (!table.canPlay(game, c)) throw oops("El DM todavía no ha iniciado esta campaña", 409);
        ports.set(msg.token, port);
        engine.setOnline(c, true);
        engine.refresh();
        c.syncProto = msg.sync === 2 ? 2 : 1;
        c.logDelta = msg.log === 1;
        c.logSync = null;
        if (c.syncProto === 2) {
          c.slowKnown = msg.slow && typeof msg.slow === "object" ? msg.slow : {};
          const first = engine.syncFor(c, c.slowKnown);
          c.slowKnown = first.allSlowVersions || first.slowVersions;
          port.postMessage({ event: "state", data: first });
        } else {
          port.postMessage({ event: "state", data: { rev: engine.rev, doc: engine.snapshot(c) } });
        }
        presence(game);
        lobbySoon();
        return true;
      }
      case "ops": {
        const out = await table.run(msg.token, Array.isArray(msg.ops) ? msg.ops : []);
        if (out.applied) push(out.game);
        return out.error ? { status: out.status || 400, data: { error: out.error } } : { status: 200, data: { ok: true, charId: out.client.charId } };
      }
      case "image": {
        if (!c) throw new Error("sesión caducada");
        return storeImage(base, msg.blob);
      }
      case "wallmodel": {
        if (!c || c.role !== "dm") throw new Error("Solo el DM");
        let saved = (await kvGet("wallmodel")) || null;
        if (saved && Array.isArray(saved.w)) saved = { model: saved, lessons: [] };
        return saved || { model: null, lessons: [] };
      }
      case "wallmodelSet": {
        if (!c || c.role !== "dm") throw new Error("Solo el DM");
        let saved = (await kvGet("wallmodel")) || null;
        if (saved && Array.isArray(saved.w)) saved = { model: saved, lessons: [] };
        saved = { model: null, lessons: [], ...(saved || {}) };
        const f = msg.fields || {};
        if ("model" in f) saved.model = f.model;
        if ("lessons" in f) saved.lessons = Array.isArray(f.lessons) ? f.lessons : [];
        await kvSet("wallmodel", saved);
        return true;
      }
      case "leave": {
        ports.delete(msg.token);
        if (c) { engine.setOnline(c, false); presence(game); lobbySoon(); }
        return true;
      }
      /* ---------- Launcher ---------- */
      case "launcher": return table.lobby(msg.key);
      case "launcherStream": {
        const w = { key: msg.key || "", token: msg.token || "", last: "" };
        watchers.set(port, w);
        if (c && c.role === "player") table.setWaiting(c, true);
        lobbyTo(port, w);
        return true;
      }
      case "launcherStop": {
        watchers.delete(port);
        if (c) table.setWaiting(c, false);
        return true;
      }
      case "dmLogin": return { key: table.loginDM("") };
      case "dmLogout": table.logoutDM(msg.key); return true;
      case "command": {
        const out = checked(await table.command(msg.key, msg.body));
        if (out.titled) push(table.games.get(out.id));
        return out;
      }
      case "release": return table.leave(msg.token);
      case "exportGame": {
        const g = table.isDM(msg.key) && table.games.get(msg.opts.id);
        if (!g) throw oops("Esa campaña ya no existe", 404);
        const cache = await caches.open(IMG_CACHE);
        return packGame({ doc: g.engine.doc, meta: g.meta, app: "demo", what: msg.opts.what, mapId: msg.opts.map, readImage: async id => {
          const res = await cache.match(new URL("img/" + id, base).href);
          if (!res) return null;
          const bytes = new Uint8Array(await res.arrayBuffer());
          let bin = "";
          for (let i = 0; i < bytes.length; i += 32768) bin += String.fromCharCode(...bytes.subarray(i, i + 32768));
          return { mime: res.headers.get("Content-Type"), b64: btoa(bin) };
        } });
      }
      case "importGame": {
        if (!table.isDM(msg.key)) throw oops("Solo el DM", 403);
        let raw;
        try { raw = JSON.parse(msg.text); } catch { throw oops("Ese archivo no es una campaña de Mesa"); }
        const got = checked(await unpackGame(raw, { saveImage: async (id, mime, b64) => storeImage(base, await (await fetch(`data:${mime};base64,${b64}`)).blob(), id) }));
        return importInto(got, msg.into, async d => absorbImages(base, d));
      }
      default: throw new Error("Petición desconocida: " + msg.kind);
    }
  }
  async function importInto(got, into, absorb) {
    const out = checked(await table.bring(got, into, absorb));
    if (out.touched) push(table.games.get(out.id));
    return out;
  }

  return {
    attach(port) {
      port.onmessage = async e => {
        const msg = e.data || {};
        try {
          port.postMessage({ reply: msg.id, ok: true, data: await handle(port, msg) });
        } catch (err) {
          port.postMessage({ reply: msg.id, ok: false, error: err.message, status: err.status || 500 });
        }
      };
      if (port.start) port.start();
    }
  };
}
