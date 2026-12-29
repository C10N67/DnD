/* Mesa: las campañas.

   Un DM lleva varias campañas a la vez. Cada una es una partida entera, con su
   propio motor (engine.js), sus personajes y sus mapas; todas están cargadas,
   así que se puede preparar una mientras otra se juega. Solo una está «en
   directo»: es a la que entran los jugadores y la tele. Las demás se ven en el
   launcher (y se les pueden crear personajes), pero no se entra a jugarlas
   hasta que el DM las inicia.

   Aquí no hay red ni disco, como en engine.js: lo usan el servidor de Node
   (server.js) y la versión de prueba que corre en el navegador
   (local-host.js). Lo que cambia entre los dos es «storage»:

     readIndex() / writeIndex(index)     el índice: qué campañas hay
     readGame(id) / writeGame(id, data)  la partida de cada una
     dropGame(id) / undropGame(id)       a la papelera y de vuelta
     readLegacy()                        la partida única de antes de la 2.31 */

import { createEngine } from "./engine.js";
import { artSetOK } from "./conjuntos.js";
import { migrate, emptyDoc } from "./schema.js";
import { DEFAULT_SCENE } from "./escena-inicial.js";

/* Los fondos animados del launcher (escenas.js) y los emblemas (icons.js) */
export const SCENE_IDS = ["castillo", "dragon", "bosque", "tormenta", "cripta", "portal",
  "desierto", "paso", "robledal", "capital", "pantano", "llanura", "fiordo", "costa", "ruinas", "minas", "puerto",
  /* Al final: las campañas antiguas sin escena la eligen por su número */
  "taberna", "fragua", "cascada"];
export const EMBLEM_IDS = ["shield", "swords", "crown", "skull", "fire", "moon", "leaf", "wand", "star", "key", "book", "globe", "cave", "eye", "zap", "drop"];
export const MAX_CAMPAIGNS = 24;

const text = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const idOK = v => /^[a-z0-9]{6,32}$/.test(String(v || ""));

export function normalizeMeta(raw = {}, i = 0) {
  return {
    id: idOK(raw.id) ? raw.id : "",
    scene: SCENE_IDS.includes(raw.scene) ? raw.scene : SCENE_IDS[i % SCENE_IDS.length],
    emblem: EMBLEM_IDS.includes(raw.emblem) ? raw.emblem : EMBLEM_IDS[i % EMBLEM_IDS.length],
    tagline: text(raw.tagline, 180),
    hidden: !!raw.hidden,                          // solo la ve el DM en el launcher
    created: Number(raw.created) || Date.now(),
    played: Number(raw.played) || 0                // la última vez que se inició
  };
}

/* Lo que un jugador puede hacer desde el launcher en una campaña que aún no
   ha empezado: dejar listo su personaje. Nada más sale de aquí. */
const LOBBY_OPS = new Set(["char.add", "char.claim"]);

export function createCampaigns({ rid, storage, absorbImages = async d => d, onPresence = () => {}, onKick = () => {}, onLobby = () => {}, onClose = () => {}, pin: fixedPin = "" }) {
  const games = new Map();         // id -> { meta, engine, saveTimer, saving }
  let index = { v: 1, pin: "", live: "", order: [], trash: [], dmKeys: [] };
  let retired = false;

  const newId = () => { let id; do id = rid(6); while (games.has(id)); return id; };

  function wire(meta, saved) {
    const game = { meta, engine: null, saveTimer: null, saving: Promise.resolve() };
    game.engine = createEngine({
      rid, absorbImages,
      onPresence: () => { onPresence(game); onLobby(); },
      onKick: client => onKick(game, client)
    });
    game.engine.pin = index.pin;
    if (saved && saved.doc) {
      game.engine.doc = saved.doc;
      game.engine.loadClients(saved.clients);
      game.engine.purge();
    }
    games.set(meta.id, game);
    return game;
  }

  /* ---------- Arranque ---------- */
  async function boot() {
    const found = await storage.readIndex();
    if (found && Array.isArray(found.campaigns)) {
      index = { v: 1, pin: String(found.pin || ""), live: String(found.live || ""), trash: Array.isArray(found.trash) ? found.trash : [],
        dmKeys: Array.isArray(found.dmKeys) ? found.dmKeys.slice(-12) : [] };
      index.pin = index.pin || fixedPin;
      let i = 0;
      for (const raw of found.campaigns) {
        const meta = normalizeMeta(raw, i++);
        if (!meta.id || games.has(meta.id)) continue;
        const saved = await storage.readGame(meta.id);
        wire(meta, saved && { doc: await absorbImages(migrate(saved.doc || saved)), clients: saved.clients });
      }
    } else {
      /* La primera vez con campañas: la partida que hubiera pasa a ser la
         primera campaña, en directo, para que nadie note el cambio */
      const old = await storage.readLegacy();
      index.pin = (old && old.pin) || fixedPin;
      const meta = { ...normalizeMeta({ scene: DEFAULT_SCENE, emblem: "shield" }), id: newId() };
      const doc = old ? await absorbImages(migrate(old.doc || old)) : emptyDoc();
      wire(meta, { doc, clients: old && old.clients });
      if (old) { meta.played = Date.now(); index.live = meta.id; }
    }
    if (!games.size) {
      const meta = { ...normalizeMeta({}), id: newId() };
      wire(meta, { doc: emptyDoc() });
    }
    if (index.live && !games.has(index.live)) index.live = "";
    return index;
  }
  function setPin(pin) {
    index.pin = String(pin || "");
    for (const g of games.values()) g.engine.pin = index.pin;
  }

  /* ---------- Guardado ----------
     Cada campaña, en su archivo; como mucho 400 ms después del primer cambio
     (el temporizador no se reinicia, así que una racha de cambios no lo
     retrasa sin fin) y un guardado detrás de otro. */
  function save(game) {
    if (game.saveTimer || retired) return;
    game.saveTimer = setTimeout(() => {
      game.saveTimer = null;
      saveNow(game).catch(e => console.error("No se pudo guardar:", e.message));
    }, 400);
  }
  function saveNow(game) {
    if (retired) return Promise.resolve();
    const write = () => {
      if (!games.has(game.meta.id)) return null;
      const doc = game.engine.doc;
      return storage.writeGame(game.meta.id, { pin: index.pin, clients: game.engine.saveClients(),
        doc: { ...doc, session: { ...doc.session, alert: null, ping: null } } });
    };
    const run = game.saving.then(write, write);
    game.saving = run.catch(() => {});
    return run;
  }
  let indexing = Promise.resolve();
  function saveIndex() {
    if (retired) return Promise.resolve();
    const write = () => storage.writeIndex({ v: 1, pin: index.pin, live: index.live, trash: index.trash, dmKeys: index.dmKeys, campaigns: [...games.values()].map(g => g.meta) });
    const run = indexing.then(write, write);
    indexing = run.catch(() => {});
    return run;
  }
  async function saveAll() {
    for (const g of games.values()) { clearTimeout(g.saveTimer); g.saveTimer = null; await saveNow(g); }
    await saveIndex();
  }
  /* Otro proceso toma el relevo (una actualización): este ya no escribe */
  function retire() { retired = true; for (const g of games.values()) clearTimeout(g.saveTimer); }

  /* ---------- Quién es quién ---------- */
  function find(token) {
    if (!token) return null;
    for (const game of games.values()) {
      const client = game.engine.clients.get(token);
      if (client) return { game, client };
    }
    return null;
  }
  const live = () => games.get(index.live) || null;
  const isLive = game => !!game && game.meta.id === index.live;
  /* A esta partida, ¿puede entrar ahora esta sesión? El DM siempre, y la
     pantalla que él mismo abre mientras prepara. */
  const canPlay = (game, client) => client.role === "dm" || !!client.free || isLive(game);

  function loginDM(pin) {
    if (index.pin && String(pin || "").trim() !== index.pin) return null;
    const key = rid(18);
    index.dmKeys = [...index.dmKeys, key].slice(-12);
    saveIndex().catch(() => {});
    return key;
  }
  const isDM = key => !!key && index.dmKeys.includes(key);
  function logoutDM(key) { index.dmKeys = index.dmKeys.filter(k => k !== key); saveIndex().catch(() => {}); }

  /* Entrar. Sin campaña, a la que está en directo (o a la única que hay). Con
     «lobby» se entra solo al launcher: se elige o se crea el personaje. */
  function join(body = {}, { checkPin = true } = {}) {
    const dm = isDM(body.dmKey);
    const game = body.campaign ? games.get(body.campaign) : live() || (games.size === 1 || body.role === "dm" ? [...games.values()][0] : null);
    if (!game) return { error: body.campaign ? "Esa campaña ya no existe" : "El DM todavía no ha iniciado ninguna campaña", status: 409 };
    if (game.meta.hidden && body.role !== "dm" && !dm) return { error: "Esa campaña ya no existe", status: 409 };
    if (body.role !== "dm" && !body.lobby && !dm && !isLive(game)) return { error: "El DM todavía no ha iniciado esta campaña", status: 409 };
    const out = game.engine.join(body, { checkPin: checkPin && !(dm && body.role === "dm") });
    if (out.error) return out;
    if (dm && body.role !== "dm") out.client.free = true;
    save(game);
    onLobby();
    return { ...out, game };
  }

  /* Salir de verdad: la sesión se borra, y el nombre y el personaje quedan
     libres al momento (sin esperar a que se dé por desconectada) */
  function leave(token) {
    const who = find(token);
    if (!who) return false;
    who.game.engine.clients.delete(token);
    onKick(who.game, who.client);
    save(who.game);
    onPresence(who.game);
    onLobby();
    return true;
  }

  async function run(token, ops, batch = "") {
    const who = find(token);
    if (!who) return { error: "sesión caducada", status: 401 };
    const { game, client } = who;
    if (!canPlay(game, client) && ops.some(o => !o || !LOBBY_OPS.has(o.type))) return { error: "El DM todavía no ha iniciado esta campaña", status: 409 };
    /* Un lote repetido: el aparato no supo si la primera vez había llegado */
    if (batch) {
      const seen = client.batches || (client.batches = []);
      if (seen.includes(batch)) return { applied: 0, game, client };
      if (seen.push(batch) > 40) seen.shift();
    }
    const out = await game.engine.run(client, ops);
    if (out.applied) { save(game); onLobby(); }
    return { ...out, game, client };
  }

  /* ---------- Lo que enseña el launcher ---------- */
  const stats = c => ({ ac: (+c.ac || 0) + (+c.tempAc || 0), hp: c.hp, maxHp: c.maxHp, speed: c.speed,
    str: c.str, dex: c.dex, con: c.con, int: c.int, wis: c.wis, cha: c.cha, subclass: c.subclass || "" });
  function card(game, dm) {
    const { meta, engine } = game, doc = engine.doc, h = engine.hello();
    const byId = new Map(doc.chars.map(c => [c.id, c]));
    const pres = engine.presence();
    const out = {
      art: doc.session.creatorArt || {}, artSet: doc.session.artSet || "",
      id: meta.id, title: h.title, scene: meta.scene, emblem: meta.emblem, tagline: meta.tagline,
      live: isLive(game), locked: h.locked, played: meta.played,
      dmOn: pres.some(p => p.role === "dm"),
      players: h.players.map(p => ({ ...p, ...stats(byId.get(p.id)) }))
    };
    if (dm) Object.assign(out, {
      hidden: meta.hidden, created: meta.created, maps: doc.maps.length,
      beasts: doc.chars.filter(c => c.kind === "monster").length,
      waiting: [...engine.clients.values()].filter(c => c.waiting && !c.online).map(c => ({ name: c.name, charId: c.charId }))
    });
    return out;
  }
  function lobby(key) {
    const dm = isDM(key);
    return { dm, live: index.live && (dm || !(live() && live().meta.hidden)) ? index.live : "",
      campaigns: [...games.values()].filter(g => dm || !g.meta.hidden).map(g => card(g, dm)),
      ...(dm ? { trash: index.trash.map(t => ({ id: t.id, title: t.title, at: t.at })) } : {}) };
  }
  /* Con el launcher abierto y personaje elegido, el puesto queda guardado */
  function setWaiting(client, on) {
    client.waiting = !!on;
    client.seen = Date.now();
    onLobby();
  }

  /* ---------- Lo que hace el DM desde el launcher ---------- */
  function create(raw = {}, doc = null) {
    const { title = "", scene, emblem, tagline = "", hidden = false } = raw || {};
    if (games.size >= MAX_CAMPAIGNS) return { error: `Caben ${MAX_CAMPAIGNS} campañas` };
    const meta = { ...normalizeMeta({ scene, emblem, tagline, hidden }, games.size), id: newId() };
    const fresh = doc || emptyDoc();
    if (text(title, 60)) fresh.session.title = text(title, 60);
    if (raw && "artSet" in raw) fresh.session.artSet = artSetOK(raw.artSet);
    const game = wire(meta, { doc: fresh });
    saveNow(game).catch(() => {});
    saveIndex().catch(() => {});
    onLobby();
    return { id: meta.id };
  }
  function patch(id, fields = {}) {
    const game = games.get(id);
    if (!game) return { error: "Esa campaña ya no existe" };
    const m = game.meta;
    if (SCENE_IDS.includes(fields.scene)) m.scene = fields.scene;
    if (EMBLEM_IDS.includes(fields.emblem)) m.emblem = fields.emblem;
    if ("tagline" in fields) m.tagline = text(fields.tagline, 180);
    if ("hidden" in fields) m.hidden = !!fields.hidden;
    if ("title" in fields && text(fields.title, 60)) { game.engine.doc = { ...game.engine.doc, session: { ...game.engine.doc.session, title: text(fields.title, 60) } }; save(game); }
    /* Las imágenes se eligen antes de empezar: con gente jugando no se cambian */
    const art = "artSet" in fields && !isLive(game);
    if (art) { game.engine.doc = { ...game.engine.doc, session: { ...game.engine.doc.session, artSet: artSetOK(fields.artSet) } }; save(game); }
    saveIndex().catch(() => {});
    onLobby();
    return { id, titled: "title" in fields || art };
  }
  function duplicate(id) {
    const game = games.get(id);
    if (!game) return { error: "Esa campaña ya no existe" };
    const doc = migrate(JSON.parse(JSON.stringify(game.engine.doc)));
    doc.chars.forEach(c => { c.claimedBy = ""; });
    return create({ ...game.meta, title: `${doc.session.title} (copia)`.slice(0, 60) }, doc);
  }
  function order(ids) {
    const list = [...ids.map(id => games.get(id)).filter(Boolean), ...[...games.values()].filter(g => !ids.includes(g.meta.id))];
    games.clear();
    list.forEach(g => games.set(g.meta.id, g));
    saveIndex().catch(() => {});
    onLobby();
    return {};
  }
  /* Se saca a los jugadores y a la tele; el DM se queda preparando */
  function sendHome(game, why) {
    for (const c of game.engine.clients.values()) if (c.role !== "dm" && !c.free && c.online) onClose(game, c, why);
  }
  function start(id) {
    const game = games.get(id);
    if (!game) return { error: "Esa campaña ya no existe" };
    if (isLive(game)) return { id };
    const before = live();
    index.live = id;
    game.meta.played = Date.now();
    game.meta.hidden = false;
    if (before) sendHome(before, "moved");
    saveIndex().catch(() => {});
    onLobby();
    return { id };
  }
  function stop() {
    const game = live();
    index.live = "";
    if (game) { game.meta.played = Date.now(); sendHome(game, "ended"); }
    saveIndex().catch(() => {});
    onLobby();
    return {};
  }
  async function remove(id) {
    const game = games.get(id);
    if (!game) return { error: "Esa campaña ya no existe" };
    if (games.size === 1) return { error: "Es la única campaña: crea otra antes de quitar esta" };
    if (isLive(game)) stop();
    for (const c of game.engine.clients.values()) if (c.online) onClose(game, c, "ended");
    clearTimeout(game.saveTimer); game.saveTimer = null;
    await saveNow(game);
    games.delete(id);
    index.trash = [{ id, title: game.engine.doc.session.title, at: Date.now(), meta: game.meta }, ...index.trash].slice(0, 20);
    await storage.dropGame(id);
    await saveIndex();
    onLobby();
    return {};
  }
  async function restore(id) {
    const item = index.trash.find(t => t.id === id);
    if (!item) return { error: "Ya no está en la papelera" };
    if (games.size >= MAX_CAMPAIGNS) return { error: `Caben ${MAX_CAMPAIGNS} campañas` };
    await storage.undropGame(id);
    const saved = await storage.readGame(id);
    if (!saved) return { error: "No se encuentra su archivo" };
    wire({ ...normalizeMeta(item.meta || {}), id }, { doc: migrate(saved.doc || saved), clients: saved.clients });
    index.trash = index.trash.filter(t => t.id !== id);
    await saveIndex();
    onLobby();
    return { id };
  }

  /* Traer lo que había en un archivo (paquete.js): una campaña nueva, o sus
     mapas o personajes dentro de una que ya existe */
  async function bring(got, into = "", absorb = async d => d) {
    const sum = { chars: got.doc.chars.length, maps: got.kind === "personajes" ? 0 : got.doc.maps.length, kind: got.kind, notes: got.notes };
    const doc = await absorb(got.doc);
    if (into && (got.kind === "mapas" || got.kind === "personajes")) {
      const game = games.get(into);
      if (!game) return { error: "Esa campaña ya no existe", status: 404 };
      const was = game.engine.doc.session.activeMapId;
      const ops = got.kind === "mapas" ? doc.maps.map(map => ({ type: "map.add", map })) : [{ type: "char.add", chars: doc.chars }];
      const out = await game.engine.run({ role: "dm", id: "launcher", name: "DM" }, [...ops, ...(got.kind === "mapas" ? [{ type: "session.patch", fields: { activeMapId: was } }] : [])]);
      if (out.error) return out;
      save(game);
      onLobby();
      return { id: into, touched: true, ...sum };
    }
    if (got.kind === "mapas") doc.session.title = doc.session.title || "Mapas importados";
    const out = create(got.meta, doc);
    return out.error ? out : { ...out, ...sum };
  }

  /* Una petición del DM desde el launcher, con su nombre */
  async function command(key, body = {}) {
    if (!isDM(key)) return { error: "Solo el DM", status: 403 };
    switch (body.type) {
      case "create": return create(body);
      case "patch": return patch(body.id, body.fields);
      case "duplicate": return duplicate(body.id);
      case "remove": return remove(body.id);
      case "restore": return restore(body.id);
      case "start": return start(body.id);
      case "stop": return stop();
      case "order": return order(Array.isArray(body.ids) ? body.ids : []);
      default: return { error: "Petición desconocida" };
    }
  }

  return {
    games, boot, setPin, get pin() { return index.pin; }, get liveId() { return index.live; },
    live, isLive, canPlay, find, join, leave, run, lobby, setWaiting, loginDM, isDM, logoutDM,
    create, patch, duplicate, remove, restore, start, stop, command, bring,
    save, saveNow, saveIndex, saveAll, retire
  };
}
