/* Mesa · motor de la partida

   Las reglas de la mesa, sin nada de red ni de disco: qué ve cada papel, qué
   puede tocar cada uno, cómo se reparte la vida, cómo se resuelve un ataque,
   cómo avanza el turno. Lo usan el servidor de Node (server.js) y la versión
   de prueba que corre entera en el navegador (local.js), así que las reglas
   están escritas una sola vez y valen igual en los dos sitios.

   createEngine({ rid, absorbImages, onPresence })
     rid(n)          identificador aleatorio de n bytes en hexadecimal
     absorbImages(d) saca las imágenes incrustadas de una copia antigua
     onPresence()    avisa de que ha cambiado quién está conectado */

import { acOf, normalizeSpell, normalizeLibraryItem, MAX_LIBRARY, emptyDoc, migrate, cellKey, uid, normalizeChar, reorderChars, normalizeBeast, normalizePortraits, normalizeFaceChoice, bestiaryOf, normalizeMap, normalizeShape, normalizePin, normalizeSound, normalizePortal, normalizeAttack, normalizeDrawing, normalizeWall, MAX_WALLS, bookId, modOf, addDice, scaleDice, cantripTier, withBuffs, canSneak, canSmite, sneakDice, smiteDice, smiteFoe, conditionName, safeRef } from "./schema.js";
import { visibleCells, fringeCells, edgesNear, wallsNear, gridDistance, pathCost, occupied, fits, reachableCells, partyRoomFrame, feetApart } from "./los.js";
import { roll, detail, diceOf, cleanDice } from "./dice.js";
import { cutWalls, doorAt } from "./freewalls.js";
import { normalizeFx } from "./mapfx.js";
import { normalizeAtmos } from "./atmos-core.js";
import { critDamage } from "./attacks-core.js";
import { attackReach, spellReach, reachCheck, outOfReachText, spellEffects, sizeRank, durationText, normalizeCondInfo } from "./ataques-core.js";
import { isStockAvatar } from "./catalog.js";
import { soundsHeard, listenersFor } from "./sound-core.js";
import "./spells.js";
import { syncPayload, isHotCharField, MAP_SLOW_SECTIONS } from "./sync.js";

export const ROLES = ["dm", "player", "screen"];

export function createEngine({ rid, absorbImages = async d => d, onPresence = () => {}, onKick = () => {} } = {}) {
  let doc = emptyDoc();
  let cachedDocRef = null, cachedDocText = null, cachedDocBytes = 0;
  const invalidateDocText = () => { cachedDocRef = null; cachedDocText = null; cachedDocBytes = 0; };
  let pin = "";
  let rev = 0;
  const clients = new Map();   // testigo -> { id, name, role, charId, ... }

  /* ---------- Redacción: qué ve cada rol ---------- */
  const WOUNDS = [
    [100, "Ileso"], [75, "Con algún rasguño"], [50, "Herido"],
    [25, "Malherido"], [1, "Al borde de caer"], [0, "Fuera de combate"]
  ];
  const woundOf = c => {
    const p = Math.max(0, Math.min(100, Math.round((c.hp / Math.max(1, c.maxHp)) * 100)));
    return (WOUNDS.find(w => p >= w[0]) || WOUNDS[5])[1];
  };

  /* Quién puede leer cada entrada del registro. La pantalla de la tele no lee
     nada privado, y un susurro solo llega a quien va dirigido y a quien lo manda. */
  /* Quien manda un susurro se reconoce por su sesión o por su personaje,
     nunca por el nombre: dos «Ana» en días distintos no comparten secretos. */
  function canRead(client, e) {
    if (!e || typeof e !== "object") return false;
    if (client.role === "dm") return true;
    if (e.private) {
      if (client.role === "screen") return false;
      if (e.byClient) { if (e.byClient === client.id) return true; }
      else if (e.actor === client.name) return true;          // entradas de antes de este cambio
      if (client.charId && e.from && e.from === client.charId) return true;
      return !!client.charId && (Array.isArray(e.to) ? e.to : []).includes(client.charId);
    }
    return !e.secret;
  }

  /* Del terreno pintado solo viaja lo que la party ya ha visto: el trazado de un
     banco de niebla al otro lado del mapa dibujaría el plano sin querer. */
  /* Una capa por casillas, recortada a lo que la party ha visto */
  function pickLayer(layer, seen, known) {
    const out = {};
    if (!layer) return out;
    if (doc.session.revealAll) return { ...layer };
    for (const k of Object.keys(layer)) if ((seen && seen.has(k)) || known.has(k)) out[k] = layer[k];
    return out;
  }

  function pickCells(map, seen, known) {
    const all = map.cells || {};
    if (doc.session.revealAll) return { ...all };
    const out = {};
    for (const k of Object.keys(all)) if ((seen && seen.has(k)) || known.has(k)) out[k] = all[k];
    return out;
  }

  /* Lo que ve la party es lo mismo para todos los jugadores y para la tele:
     solo cambian el registro (los susurros) y quién eres. Se calcula una vez
     por difusión en vez de una vez por aparato, que es lo caro (visión, muros
     cercanos, niebla). */
  let partyCache = null;

  /* Las cachés se atan a syncGen, no a rev: rev no sube entre run() y advance(). */
  let syncGen = 0;
  const pendingDirty = new Set();

  /* El registro viaja entero solo la primera vez: después, a cada aparato
     que lo entiende (logDelta) se le mandan las entradas nuevas desde la
     última que recibió. Lleno, eran unos 30 KB por aparato en cada difusión,
     por mover una ficha. logEpoch sube cuando el registro se reescribe
     (borrar, deshacer, cargar otra partida): entonces vuelve a ir entero. */
  let logEpoch = 0;
  function logPart(client, full) {
    if (!client.logDelta) return null;
    const key = logEpoch + "|" + client.role + "|" + (client.charId || "");
    const s = client.logSync;
    const last = full.length ? full[full.length - 1].id : "";
    let out = null;
    if (s && s.key === key) {
      const i = s.last ? full.findIndex(e => e.id === s.last) : -1;
      if (!s.last || i >= 0) out = { logTail: full.slice(i + 1), logFirst: full.length ? full[0].id : "" };
    }
    client.logSync = { key, last };
    return out;
  }
  function withLog(client, payload, full) {
    const part = logPart(client, full);
    if (!part) return payload;
    const doc = { ...payload.doc };
    delete doc.log;
    payload.doc = doc;
    payload.logTail = part.logTail;
    payload.logFirst = part.logFirst;
    return payload;
  }

  /* El sonido ambiente se calcula por oyente: un jugador oye desde su
     personaje; la tele y el DM, lo que oiga cualquiera de la party. */
  let soundCache = { gen: -1, byChar: new Map() };
  function soundsFor(charId) {
    if (soundCache.gen !== syncGen) soundCache = { gen: syncGen, byChar: new Map() };
    const key = charId || "";
    if (!soundCache.byChar.has(key)) {
      const map = doc.maps.find(m => m.id === doc.session.activeMapId) || null;
      const heard = map && doc.session.showMapToParty ? soundsHeard(map, listenersFor(doc, map, charId)) : [];
      soundCache.byChar.set(key, heard);
    }
    return soundCache.byChar.get(key);
  }

  const syncState = {
    dm: { sections: null, versions: null, dirty: new Set(["*"]), hot: null, hotGen: -1, activeMapId: undefined },
    party: { sections: null, versions: null, dirty: new Set(["*"]), hot: null, hotGen: -1, activeMapId: undefined }
  };
  function markDirty(sections, groups = ["dm", "party"]) {
    for (const g of groups) for (const k of sections) syncState[g].dirty.add(k);
  }
  function opDirty(op) {
    switch (op && op.type) {
      case "voice.set": case "ping": case "aim.set": case "chat":
      case "log.add": case "log.clear": case "request.set": case "request.done":
      case "client.kick": case "char.claim":
      case "char.release":
        return [];
      /* Pasar el turno puede quemar a quien está en llamas y dejarlo a 0 PV:
         las pistas de la penumbra (solo de criaturas con vida) cambian */
      case "combat.step":
        return ["mapVisible"];
      /* mapVisible lleva visible, penumbra y pistas: depende de dónde y
         cómo están las fichas, no solo de lo que la party ha visto. */
      case "char.order":
        return ["mapVisible"];
      case "token.move": case "token.moveMany": case "portal.cross":
        return ["mapMarks", "mapVisible"];
      case "char.patch": {
        const fields = Object.keys(op.fields || {});
        const dirty = [];
        /* «kind» es caliente, pero la redacción de la party depende de él. */
        if (fields.some(k => k === "kind" || !isHotCharField(k))) dirty.push("sheet:" + op.id);
        if (fields.some(k => ["kind", "hidden", "hp", "mapId", "mx", "my", "size", "sizeType", "vision", "light"].includes(k))) dirty.push("mapVisible");
        return dirty;
      }
      case "char.add": case "char.remove":
      case "hp.apply": case "spell.cast": case "attack.resolve":
        return ["sheet:*", "mapVisible"];
      case "map.patch": case "map.add": case "map.remove":
      case "shape.add": case "shape.remove": case "shape.clear":
      case "map.cells": case "map.edges": case "wall.add": case "wall.cut":
      case "wall.door": case "wall.remove": case "map.layer":
      case "drawing.add": case "drawing.remove": case "drawing.clear":
      case "pin.set": case "portal.set": case "sound.set":
        return [...MAP_SLOW_SECTIONS, "mapExplored:*", "inactiveMaps"];
      case "session.patch":
        return ["sessionSlow", ...MAP_SLOW_SECTIONS, "mapExplored:*", "inactiveMaps"];
      case "bestiary.set": return ["bestiary"];
      case "face.set": return ["faceChoice"];
      case "portrait.set": return ["portraits"];
      case "library.set": case "library.remove": case "library.open": return ["book:*"];
      case "spellLib.set": case "spellLib.remove": return ["spellLib", "sheet:*"];
      default: return ["*"];
    }
  }
  function syncFor(client, known = {}) {
    /* Sin versiones anunciadas viaja todo lo lento: el aparato debe soltar
       lo guardado que ya no venga, que no hay slowRemoved que lo borre. */
    const slowReset = !known || !Object.keys(known).length;
    const group = client.role === "dm" ? "dm" : "party";
    const state = syncState[group];
    const view = redact(client);
    /* El mapa activo puede cambiar sin operación de mapa (un portal): se recalcula. */
    const viewActive = view.session ? view.session.activeMapId : "";
    if (state.sections && state.activeMapId !== viewActive) {
      markDirty([...MAP_SLOW_SECTIONS, "mapExplored:*", "inactiveMaps"], [group]);
      state.hotGen = -1;
    }
    if (state.hot && state.hotGen === syncGen && state.sections) {
      const changed = {};
      const delta = {};
      for (const [k, v] of Object.entries(state.sections)) {
        if (known[k] !== state.versions[k]) { changed[k] = { v: state.versions[k], data: v }; delta[k] = state.versions[k]; }
      }
      const removed = Object.keys(known || {}).filter(k => !(k in state.versions));
      const hot = { ...state.hot, log: view.log, you: view.you, sounds: view.sounds };
      const payload = { rev, sync: 2, doc: hot, slow: changed, slowVersions: delta, slowRemoved: removed, ...(slowReset ? { slowReset: true } : {}) };
      Object.defineProperty(payload, "allSlowVersions", { value: state.versions });
      return withLog(client, payload, view.log);
    }
    const out = syncPayload(view, known, state.sections ? state : null, state.dirty);
    state.sections = out.sections;
    state.versions = out.versions;
    state.dirty.clear();
    state.hot = out.payload.doc;
    state.hotGen = syncGen;
    state.activeMapId = viewActive;
    const payload = { rev, ...out.payload, ...(slowReset ? { slowReset: true } : {}) };
    Object.defineProperty(payload, "allSlowVersions", { value: out.versions });
    return withLog(client, payload, view.log);
  }

  function redact(client) {
    if (client.role === "dm") return { ...doc, you: null, sounds: soundsFor(null) };
    if (!partyCache || partyCache.gen !== syncGen) partyCache = { gen: syncGen, view: partyView() };
    return {
      ...partyCache.view,
      log: doc.log.filter(e => canRead(client, e)),
      you: client.charId || null,
      sounds: soundsFor(client.role === "player" ? client.charId : null)
    };
  }

  function partyView() {
    const map = doc.maps.find(m => m.id === doc.session.activeMapId) || null;
    const showMap = map && doc.session.showMapToParty;
    const seen = showMap && !doc.session.revealAll
      ? (seenCache.mapId === map.id && seenCache.seen ? seenCache.seen : visibleCells(doc, map))
      : null;
    const isVisible = (x, y) => !showMap ? false
      : doc.session.revealAll ? true
      : seen.has(cellKey(x, y));

    const inCombat = new Set(doc.session.combat.on ? doc.session.combat.order : []);
    const occupiedCells = c => occupied(c);
    const chars = [];
    /* Penumbra: lo que está justo más allá de la vista. De lo que haya ahí
       solo viaja que hay algo y dónde: ni qué es, ni cómo se llama. */
    const fringe = showMap && !doc.session.revealAll ? fringeFor(map, seen) : new Set();
    const hints = [];
    for (const c of doc.chars) {
      if (c.kind === "pc") {
        chars.push({ ...c });
        continue;
      }
      if (c.hidden) continue;
      const placed = c.mx !== null && c.mapId === (map && map.id);
      const shown = placed && occupiedCells(c).some(([x, y]) => isVisible(x, y));
      /* Una criatura solo existe para la party cuando la han visto. Sin colocar
         en el tablero, no la han visto: aunque el DM la acabe de sacar del
         bestiario, para ellos todavía no está ahí. Una vez descubierta se queda
         en la lista de combate aunque se meta detrás de una esquina. */
      /* Recordada: se la vio y el mapa guarda memoria, así que se queda dibujada
         donde estaba la última vez, apagada. No se mueve sola: lo que la party
         recuerda es el sitio, no lo que la criatura esté haciendo ahora. */
      const memory = !shown && c.discovered && map && map.remember && !doc.session.revealAll
        && c.lastSeen && c.lastSeen.mapId === map.id;
      if (!shown && placed && c.hp > 0 && occupiedCells(c).some(([x, y]) => fringe.has(cellKey(x, y)))) {
        hints.push({ x: c.mx, y: c.my, n: occupiedCells(c).length > 1 ? Math.round(Math.sqrt(occupiedCells(c).length)) : 1 });
      }
      if (!shown && !memory && !(c.discovered && inCombat.has(c.id))) continue;
      chars.push({
        id: c.id, kind: "monster", name: c.name, color: c.color, avatarId: c.avatarId,
        hp: c.hp > 0 ? 1 : 0, maxHp: 1, tempHp: 0,
        /* Por defecto la party no sabe cuánta vida le queda a un enemigo: ni el
           aro del mapa, ni la etiqueta de herida, ni el daño acumulado. Ni
           siquiera viaja el dato, así que no hay nada que mirar en el navegador.
           El DM lo abre cuando quiere con «enseñar la vida de los enemigos». */
        ...(doc.session.showFoeHP ? {
          wound: woundOf(c),
          hpPct: Math.max(0, Math.min(100, Math.round((c.hp / Math.max(1, c.maxHp)) * 100))),
          damageTaken: Math.max(0, c.maxHp - c.hp)
        } : {}),
        conditions: c.conditions, condMeta: c.condMeta, initiative: c.initiative, concentration: "",
        ac: null, size: c.size, sizeType: c.sizeType, light: c.light, speed: c.speed,
        used: c.used, attacks: [], traits: "", actions: "",
        memory: !shown && memory ? c.lastSeen.ts : 0,
        mapId: shown || memory ? (map && map.id) || "" : "",
        mx: shown ? c.mx : memory ? c.lastSeen.x : null,
        my: shown ? c.my : memory ? c.lastSeen.y : null
      });
    }

    const maps = [];
    if (showMap) {
      /* Lo que el DM oculta a mano se olvida también de lo explorado */
      const hidden = k => (map.vis || {})[k] === "hide";
      const explored = map.remember ? map.explored.filter(k => !hidden(k)) : [];
      const known = new Set(explored);
      const seenOrKnown = doc.session.revealAll ? null : new Set(seen);
      if (seenOrKnown) for (const k of explored) seenOrKnown.add(k);
      const visibleList = doc.session.revealAll ? null : [...seen];
      maps.push({
        id: map.id, name: map.name, imageId: map.imageId, imageW: map.imageW, imageH: map.imageH,
        imgGrid: map.imgGrid || null,
        cols: map.cols, rows: map.rows, radius: map.radius, remember: map.remember,
        camera: map.camera, followSpan: map.followSpan, partyZoom: map.partyZoom,
        /* Solo el rectángulo de la sala donde está la party: el plano de las
           salas no viaja, que enseñaría lo que aún no han explorado */
        roomFrame: map.roomCamera ? partyRoomFrame(doc, map, doc.session.focusId) : null,
        grid: map.grid, revealAll: doc.session.revealAll,
        explored: doc.session.revealAll ? [] : explored,
        visible: visibleList,
        fringe: [...fringe],
        hints,
        /* Los muros siguen cortando la vista y el paso aunque no se enseñen:
           solo deja de viajar el dibujo */
        edges: doc.session.showWallsToParty === false ? {} : doc.session.revealAll ? map.edges : edgesNear(map, seen, explored, seenOrKnown),
        walls: doc.session.showWallsToParty === false ? [] : doc.session.revealAll ? map.walls || [] : wallsNear(map, seen, explored, seenOrKnown),
        dark: map.dark, feet: map.feet, diagonals: map.diagonals, playerZoom: map.playerZoom,
        /* Lo que se mueve en el plano: está en la imagen, que ya viaja entera;
           la niebla de guerra lo tapa al dibujarlo */
        fx: map.fx || [], animate: map.animate !== false, atmos: map.atmos,
        cells: pickCells(map, seen, known),
        shapes: (map.shapes || []).filter(sh => sh.party),
        rough: pickLayer(map.rough, seen, known),
        drawings: (map.drawings || []).filter(d => d.party),
        pins: (map.pins || []).filter(pin => {
          if (!pin.party || !pin.discovered) return false;
          const k = cellKey(pin.x, pin.y);
          if (doc.session.revealAll) return true;
          if (seen && seen.has(k)) return true;
          return map.remember && known.has(k);
        }),
        portals: (map.portals || []).filter(p => isVisible(p.x, p.y) || known.has(cellKey(p.x, p.y)))
      });
    }

    return {
      version: doc.version,
      chars,
      bestiary: [],
      spellLib: doc.spellLib || [],
      library: (doc.library || []).filter(b => (doc.openBooks || []).includes(b.id)),
      openBooks: doc.openBooks || [],
      maps,
      session: { ...doc.session, notes: "", alert: null, activeMapId: showMap ? map.id : "",
        /* A quién se apunta: si el DM lo enseña, sin lo secreto y solo entre
           fichas que la party tiene a la vista */
        aims: doc.session.showAims === false || !showMap ? [] : (doc.session.aims || []).filter(a => !a.secret
          && chars.some(c => c.id === a.to && c.mx !== null && !c.memory)
          && (!a.from || chars.some(c => c.id === a.from && c.mx !== null && !c.memory))) }
    };
  }

  /* ---------- Lo que la party ha llegado a ver ----------
     Se calcula una vez por difusión, antes de repartir. Aquí es donde el mapa
     se va destapando: las casillas vistas se apuntan en «explorado», y una nota
     o una criatura solo pasan a existir para la party cuando alguien las ha
     tenido delante. Después no se les olvida que estaban ahí. */
  let seenCache = { mapId: null, seen: null, key: "", parts: null, remember: false };
  let fringeCache = { mapId: null, seen: null, key: "", parts: null, fringe: null };

  function sightInputs(map) {
    let key = `${map.id}|${map.cols}|${map.rows}|${map.dark ? 1 : 0}|${map.radius}`;
    for (const c of doc.chars) {
      if (c.kind !== "pc" || c.mapId !== map.id || c.mx === null) continue;
      key += `|${c.id},${c.mx},${c.my},${c.hp > 0 ? 1 : 0},${c.vision || 0},${c.light || 0}`;
    }
    return { key, parts: [map.edges, map.walls, map.cells, map.vis] };
  }

  function fringeFor(map, seen) {
    const { key, parts } = sightInputs(map);
    if (fringeCache.mapId === map.id && fringeCache.seen === seen && fringeCache.key === key
      && fringeCache.parts && parts.every((v, i) => v === fringeCache.parts[i])) {
      return fringeCache.fringe;
    }
    const fringe = fringeCells(doc, map, seen);
    fringeCache = { mapId: map.id, seen, key, parts, fringe };
    return fringe;
  }

  function observe() {
    const map = doc.maps.find(m => m.id === doc.session.activeMapId);
    if (!map) { seenCache = { mapId: null, seen: null, key: "", parts: null, remember: false }; return { seenChanged: true, exploredGrew: false, pinDiscovered: false }; }
    const { key, parts } = sightInputs(map);
    const sameInputs = seenCache.mapId === map.id && seenCache.seen && seenCache.key === key
      && seenCache.parts && parts.every((v, i) => v === seenCache.parts[i]);
    const wasRemember = seenCache.remember;
    let seen, seenChanged;
    if (sameInputs) {
      seen = seenCache.seen;
      seenChanged = false;
      seenCache.remember = !!map.remember;
    } else {
      seen = visibleCells(doc, map);
      const prev = seenCache.mapId === map.id ? seenCache.seen : null;
      seenChanged = !prev || prev.size !== seen.size || [...seen].some(k => !prev.has(k));
      seenCache = { mapId: map.id, seen, key, parts, remember: !!map.remember };
    }

    let exploredGrew = false;
    if (map.remember && (seenChanged || !wasRemember || !(map.explored && map.explored.length))) {
      const memo = new Set(map.explored || []);
      for (const k of seen) if (!memo.has(k)) { memo.add(k); exploredGrew = true; }
      if (exploredGrew) map.explored = [...memo].slice(-20000);
    }

    let pinDiscovered = false;
    for (const pin of map.pins || []) {
      if (pin.party && !pin.discovered && seen.has(cellKey(pin.x, pin.y))) { pin.discovered = true; pinDiscovered = true; }
    }
    for (const c of doc.chars) {
      if (c.kind !== "monster" || c.mx === null || c.mapId !== map.id) continue;
      if (c.hidden) continue;
      if (occupied(c).some(([x, y]) => seen.has(cellKey(x, y)))) {
        c.discovered = true;
        /* Dónde se la vio por última vez: si el mapa recuerda lo explorado, la
           party sigue teniéndola apuntada ahí aunque se les pierda de vista. */
        c.lastSeen = { mapId: map.id, x: c.mx, y: c.my, ts: Date.now() };
      }
    }

    /* Y la marca se borra en cuanto miran el sitio y ven que ya no está. Con
       ver la casilla vacía basta: la party sabe perfectamente que se ha movido,
       así que dejarles la marca ahí sería engañarles. */
    for (const c of doc.chars) {
      const ls = c.lastSeen;
      if (c.kind !== "monster" || !ls || ls.mapId !== map.id) continue;
      const stillThere = c.mapId === map.id && c.mx === ls.x && c.my === ls.y;
      if (!stillThere && seen.has(cellKey(ls.x, ls.y))) c.lastSeen = null;
    }
    return { seenChanged, exploredGrew, pinDiscovered };
  }


  /* ---------- Reparto de vida ----------
     El único sitio donde se restan puntos de vida. Así las reglas de vida
     temporal, concentración y salvaciones de muerte están escritas una sola vez,
     valen igual para el DM y para los jugadores, y nadie puede saltárselas
     mandando un char.patch a mano. */
  function applyHp(c, { damage = 0, heal = 0, temp = 0, by = null }) {
    const before = c.hp;
    const out = { concentrationCheck: 0, dropped: false, revived: false };
    if (temp) c.tempHp = Math.max(c.tempHp, Math.trunc(temp));
    if (damage > 0) {
      hurtBreaks(c, by);
      let rest = Math.trunc(damage);
      if (c.tempHp > 0) { const used = Math.min(c.tempHp, rest); c.tempHp -= used; rest -= used; }
      c.hp = Math.max(0, c.hp - rest);
      if (c.concentration && c.hp > 0) out.concentrationCheck = Math.min(30, Math.max(10, Math.floor(damage / 2)));   // 2024: con un tope de CD 30
      if (c.hp === 0 && before > 0) {
        out.dropped = true;
        c.concentration = "";
        c.deathOk = 0; c.deathFail = 0;
        if (!c.conditions.includes("inconsciente")) c.conditions = [...c.conditions, "inconsciente"];
      }
    }
    if (heal > 0) {
      c.hp = Math.min(c.maxHp, c.hp + Math.trunc(heal));
      if (before <= 0 && c.hp > 0) {
        out.revived = true;
        c.deathOk = 0; c.deathFail = 0;
        dropConds(c, ["inconsciente"]);
      }
    }
    out.delta = c.hp - before;
    return out;
  }

  /* ---------- Ataques ----------
     Se resuelven aquí y no en el navegador por dos razones: el jugador no conoce
     la clase de armadura del monstruo (y no debe conocerla), y así nadie puede
     decidir por su cuenta que ha impactado. */
  /* ---------- Conjuros ----------
     El servidor lo resuelve todo: gasta el espacio, tira los ataques y las
     salvaciones de cada objetivo, reparte el daño (la mitad si se salva,
     cuando toca), pone los estados con su duración y deja la concentración
     puesta. Al jugador no se le enseña la CA ni la vida de nadie: solo lo que
     ha pasado. */
  const ABILITY_ES = { str: "Fuerza", dex: "Destreza", con: "Constitución", int: "Inteligencia", wis: "Sabiduría", cha: "Carisma" };
  /* Los dados que salen mientras se resuelve un ataque o un conjuro se
     guardan con su entrada del registro, para la animación de dados 3D */
  let rollBag = null;
  const rollT = (formula, mode) => { const r = roll(formula, mode); if (r && rollBag) rollBag.push(...diceOf(r)); return r; };
  function withDice(client, fn) {
    const before = doc.log.length;
    rollBag = [];
    let res;
    try { res = fn(); } finally {
      const fresh = doc.log.slice(before);
      fresh.forEach(e => { e.by = client.role; e.byClient = client.id; });
      const head = fresh.find(e => e.kind === "attack") || fresh[0];
      if (!res && head && rollBag.length) head.dice = rollBag.slice(0, 30);
      rollBag = null;
    }
    return res;
  }
  /* Las salvaciones de los objetivos llevan sus efectos (Bendición, Perdición…) */
  const rollSave = (c, ability) => rollT(withBuffs(c, "save", "1d20" + signed(modOf(c[ability]) + ((c.saves || []).includes(ability) ? (c.proficiency || 2) : 0))).formula);
  const signed = n => (n >= 0 ? "+" : "") + n;
  const concentrationNote = (c, dc, push) => push({ kind: "event",
    text: `${c.name} tiene que superar una salvación de Constitución CD ${dc} o pierde la concentración en ${c.concentration}` });

  /* ---------- Efectos ----------
     Un estado que entra por un ataque o un conjuro lleva consigo cuánto dura,
     de quién es el turno que lo cuenta y qué lo corta (ataques-core.js). Los que
     pone el DM a mano no llevan nada de eso y se quedan hasta que los quite,
     salvo «encantado», que se va con un golpe. */
  /* Lo que pasa mientras se resuelve otra cosa se cuenta después de ella */
  let afterNotes = [];
  const later = (text, secret = false) => afterNotes.push({ text, secret });
  function flushNotes() {
    for (const n of afterNotes) doc.log.push({ id: rid(6), ts: Date.now(), actor: "Mesa", kind: "event", text: n.text, ...(n.secret ? { secret: true } : {}) });
    afterNotes = [];
  }
  const condWord = id => conditionName(id).toLowerCase();
  const words = ids => ids.map(condWord).join(", ");
  const INCAP = ["incapacitado", "aturdido", "paralizado", "petrificado", "inconsciente"];
  const currentTurn = () => { const c = doc.session.combat; return c && c.on && c.order.length ? c.order[c.index] : ""; };
  function dropConds(c, ids) {
    c.conditions = c.conditions.filter(x => !ids.includes(x));
    const cut = o => Object.fromEntries(Object.entries(o || {}).filter(([k]) => !ids.includes(k)));
    c.condMeta = cut(c.condMeta);
    c.condInfo = cut(c.condInfo);
  }
  /* Los que entraron con el mismo golpe se van juntos */
  const groupOf = (c, id) => {
    const g = ((c.condInfo || {})[id] || {}).g;
    return g ? Object.keys(c.condInfo).filter(k => c.condInfo[k].g === g && c.conditions.includes(k)) : [id];
  };
  const fold = t => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const immuneTo = (c, id) => {
    const t = fold(c.immunities);
    return id === "en_llamas" ? /fuego|fire/.test(t.split(";")[0]) : new RegExp("\\b" + fold(id).slice(0, -1)).test(t);
  };
  function putCond(c, e, info) {
    /* Si ya lo tenía puesto sin fecha, un efecto más corto no se lo quita */
    if (c.conditions.includes(e.id) && !(c.condInfo || {})[e.id] && !(c.condMeta || {})[e.id]) return;
    dropConds(c, [e.id]);
    c.conditions = [...c.conditions, e.id];
    if (e.n) c.condMeta = { ...c.condMeta, [e.id]: e.n };
    c.condInfo = normalizeCondInfo({ ...c.condInfo, [e.id]: info }, c.conditions);
    if (INCAP.includes(e.id) && c.concentration) {
      later(`${c.name} queda ${condWord(e.id)} y pierde la concentración en ${c.concentration}`);
      c.concentration = "";
    }
  }
  /* Pone los efectos de un golpe o un conjuro. Devuelve lo que ha pasado, ya
     escrito: «queda envenenado», «es inmune a encantado»… */
  function addEffects(t, effects, { by, name, save = "", conc = "", secret = false }) {
    if (t.hp <= 0) return [];
    const out = [], got = [], g = rid(5), rolls = {};
    for (const e of effects) {
      const w = condWord(e.id);
      if (e.size !== undefined && sizeRank(t.size) > e.size) { out.push(`es demasiado grande para quedar ${w}`); continue; }
      if (e.notUndead && /muerto viviente|undead/i.test(`${t.sizeType || ""} ${t.type || ""}`)) continue;
      if (e.hp && t.hp > e.hp) continue;
      if (e.run && !(((by && by.used) || {}).move >= e.run)) { out.push(`sin ${e.run} pies de carrerilla no queda ${w}`); continue; }
      if (immuneTo(t, e.id)) { out.push(`es inmune a ${w}`); continue; }
      const sv = e.save || save;
      if (e.save) {
        if (!rolls[e.save]) {
          const [ab, dc] = e.save.split(" "), r = rollSave(t, ab);
          rolls[e.save] = { passed: r.total >= +dc };
          out.push(`salvación de ${ABILITY_ES[ab]} ${r.total}`, r.total >= +dc ? "la supera" : "falla");
        }
        if (rolls[e.save].passed) continue;
      }
      const dc = sv.split(" ")[1], again = dc ? `${e.ability || sv.split(" ")[0]} ${dc}` : "";
      const order = doc.session.combat.on ? doc.session.combat.order : [];
      const of = e.who === "src" && by && order.includes(by.id) ? by.id : "";
      const at = of && e.at === "start" ? "start" : "";
      putCond(t, e, {
        by: by ? by.id : "", side: by ? by.kind : "", name, g, of, at, conc, secret,
        /* Puesto en mitad del turno que lo cuenta: ese no vale */
        hold: !at && !!e.n && currentTurn() === (of || t.id),
        again: e.again ? again : "", hitSave: e.hitSave ? again : "", hit: e.hit, need: e.need, dot: e.dot, next: e.next
      });
      got.push(`${w}${e.n && e.n < 600 ? ` (${durationText(e.n, { of, at })})` : ""}`);
    }
    if (got.length) out.push(`queda ${got.join(" y ")}`);
    return out;
  }
  /* Al recibir daño: el encantado vuelve en sí, el dormido se despierta, y
     quien puede repetir la salvación la repite */
  function hurtBreaks(c, by) {
    const info = c.condInfo || {};
    for (const id of [...c.conditions]) {
      if (!c.conditions.includes(id)) continue;                // se fue con su grupo
      const i = info[id];
      const ends = i ? i.hit === "any" || (i.hit === "side" && (!by || !i.side || by.kind === i.side)) : id === "encantado";
      if (ends) {
        const ids = groupOf(c, id);
        dropConds(c, ids);
        later(`${c.name} recibe daño y deja de estar ${words(ids)}`, i && i.secret);
      } else if (i && i.hitSave) saveAgain(c, id, i.hitSave, true);
    }
  }
  /* Repetir la salvación. Devuelve true si el estado ha cambiado */
  function saveAgain(c, id, save, onHit = false) {
    const i = { ...c.condInfo[id] };
    const [ab, dc] = save.split(" "), r = rollSave(c, ab), passed = r.total >= +dc;
    const ids = groupOf(c, id);
    const head = `${c.name}: salvación de ${ABILITY_ES[ab]} ${r.total}`;
    if (i.need && !onHit) {
      i.ok = (i.ok || 0) + (passed ? 1 : 0); i.ko = (i.ko || 0) + (passed ? 0 : 1);
      const done = passed ? i.ok >= i.need : i.ko >= i.need;
      if (!done) {
        c.condInfo = { ...c.condInfo, [id]: i };
        later(`${head} · ${passed ? "la supera" : "falla"} (${i.ok} a favor, ${i.ko} en contra)`, i.secret);
        return false;
      }
    }
    if (passed) {
      dropConds(c, ids);
      later(`${head} · la supera y deja de estar ${words(ids)}`, i.secret);
      return true;
    }
    if (i.next && !onHit) {
      dropConds(c, ids);
      const { next, need, ok, ko, dot, hold, of, at, ...rest } = i;
      putCond(c, next, { ...rest, again: next.again ? i.again : "", hit: next.hit });
      later(`${head} · falla y queda ${condWord(next.id)}`, i.secret);
      return true;
    }
    if (i.need && !onHit) c.condInfo = { ...c.condInfo, [id]: { ...i, again: "" } };   // ya no hay más intentos
    later(`${head} · falla y sigue ${words(ids)}`, i.secret);
    return false;
  }
  /* Los que duran lo que la concentración de otro, y las presas de quien ya
     no puede sujetar. Se mira después de cada cambio. */
  function looseEnds() {
    for (const c of doc.chars) {
      const info = c.condInfo;
      if (!info || !Object.keys(info).length) continue;
      const gone = [], free = [];
      for (const [id, i] of Object.entries(info)) {
        if (!c.conditions.includes(id)) { gone.push(id); continue; }
        const by = i.by ? findChar(i.by) : null;
        if (i.conc && (!by || by.concentration !== i.conc)) free.push(id);
        else if (i.by && (id === "agarrado" || (info.agarrado && info.agarrado.g === i.g)) && !i.conc
          && (!by || by.hp <= 0 || by.conditions.some(x => INCAP.includes(x)))) free.push(id);
      }
      if (gone.length || free.length) dropConds(c, [...gone, ...free]);
      if (free.length) later(`${c.name} deja de estar ${words(free)}`, info[free[0]].secret);
    }
  }
  /* Acabado el combate pasa el minuto: lo que se contaba por turnos se va */
  function combatOver() {
    for (const c of doc.chars) {
      const ids = Object.keys(c.condInfo || {}).filter(id => c.conditions.includes(id) && (c.condMeta || {})[id] && c.condMeta[id] <= 10);
      if (!ids.length) continue;
      const secret = c.condInfo[ids[0]].secret;
      dropConds(c, ids);
      later(`${c.name}: se le pasa ${words(ids)}`, secret);
    }
  }

  /* Lleva a unas fichas al otro lado de un acceso (otro mapa o el mismo) y
     las coloca juntas alrededor de la llegada, sin meter a nadie en un muro
     ni al otro lado de una pared. Devuelve cuántas han cruzado. */
  /* Un acceso lleva a algún sitio si apunta a otro mapa que exista, o a
     otra casilla del mismo */
  function portalLeads(map, p) {
    if (p.toMap && p.toMap !== map.id) return doc.maps.some(m => m.id === p.toMap);
    return p.toX !== null && p.toY !== null && (p.toX !== p.x || p.toY !== p.y);
  }

  function crossPortal(map, portal, list) {
    const dest = doc.maps.find(m => m.id === (portal.toMap || map.id)) || map;
    const tx = portal.toX === null ? portal.x : portal.toX;
    const ty = portal.toY === null ? portal.y : portal.toY;
    const spots = [...reachableCells(dest, { x: tx, y: ty }, 0, { budgetSquares: 8 }).entries()]
      .sort((a, b) => a[1] - b[1]).map(([k]) => k.split(",").map(Number));
    const gone = [];
    for (const c of list) {
      const prev = { mapId: c.mapId, mx: c.mx, my: c.my };
      c.mx = null;                          // que no se estorbe a sí misma
      const spot = spots.find(([x, y]) => !fits(dest, doc.chars, c, x, y));
      if (!spot) { Object.assign(c, prev); continue; }
      c.mapId = dest.id; c.mx = spot[0]; c.my = spot[1];
      gone.push(c);
    }
    if (!gone.length) return 0;
    const pcs = gone.filter(c => c.kind === "pc");
    if (pcs.length && dest.id !== map.id) doc.session.activeMapId = dest.id;
    if (pcs.length) doc.session.focusId = pcs[0].id;
    const names = gone.map(c => c.name);
    const list2 = names.length > 1 ? names.slice(0, -1).join(", ") + " y " + names[names.length - 1] : names[0];
    doc.log.push({ id: rid(6), ts: Date.now(), actor: "Mesa", kind: "event",
      text: `${list2} ${gone.length > 1 ? "cruzan" : "cruza"} por ${portal.label}` });
    return gone.length;
  }

  /* Pone la versión nueva de un conjuro en las fichas que ya lo tienen */
  function syncSpell(sp) {
    for (const c of doc.chars) {
      if (!(c.spellbook || []).some(x => x.id === sp.id)) continue;
      c.spellbook = c.spellbook.map(x => x.id === sp.id ? { ...sp } : x);
    }
  }

  function castSpell(client, op) {
    const caster = findChar(op.casterId);
    if (!caster) return "No existe esa ficha";
    if (client.role !== "dm" && caster.id !== client.charId) return "Esa ficha no es tuya";
    /* Se usa el conjuro guardado en la ficha, no el que diga el navegador */
    const sp = (caster.spellbook || []).find(x => x.id === op.spellId);
    if (!sp) return "Ese conjuro no está en su lista";
    const secret = client.role === "dm" && !!op.secret;
    const push = entry => doc.log.push({ id: rid(6), ts: Date.now(), actor: client.name, ...entry });

    /* Espacio de conjuro: primero se comprueba todo, y solo al final se gasta */
    const slot = sp.level > 0 ? Math.max(sp.level, Math.min(9, Math.trunc(Number(op.slot) || sp.level))) : 0;
    const extra = Math.max(0, slot - sp.level);
    const hasSlots = caster.slots.some(n => n > 0);
    if (sp.level > 0) {
      if (hasSlots && (caster.slots[slot - 1] || 0) - (caster.slotsUsed[slot - 1] || 0) <= 0) return `No le quedan espacios de nivel ${slot}`;
      if (!hasSlots && caster.kind === "pc") return "Apunta sus espacios de conjuro en la ficha";
    }
    /* Objetivos: los que existan; con un límite según el conjuro */
    const maxTargets = sp.targets + sp.targetsUp * extra;
    const targets = [...new Set(Array.isArray(op.targets) ? op.targets : [])]
      .map(findChar).filter(Boolean).slice(0, Math.max(1, maxTargets));
    const needsTarget = ["attack", "save", "auto", "heal", "sleep", "hit", "temp"].includes(sp.mode);
    if (needsTarget && !targets.length) return "Elige al menos un objetivo";
    /* Un conjuro que no llega no se lanza: ni gasta el espacio */
    if (["attack", "save", "auto", "sleep"].includes(sp.mode) && !(client.role === "dm" && op.force)) {
      const reach = spellReach(sp);
      for (const t of targets) {
        const bad = reachCheck(reach, feetApart(doc.maps, caster, t));
        if (bad && bad.out) return outOfReachText(sp.name, t.name, bad.feet, bad.need);
      }
    }

    if (sp.level > 0 && hasSlots) {
      const used = [...caster.slotsUsed];
      used[slot - 1] = (used[slot - 1] || 0) + 1;
      caster.slotsUsed = used;
    }


    /* Números del lanzador */
    const ability = caster.castAbility || "int";
    const mod = modOf(caster[ability]);
    const prof = caster.proficiency || 2;
    const dc = caster.spellDC || 8 + prof + mod;
    const atkBonus = caster.spellAtk || prof + mod;
    const tier = sp.scale ? cantripTier(caster.level || 1) : 1;

    /* Concentración: un conjuro nuevo con concentración quita el anterior */
    if (sp.conc) {
      if (caster.concentration && caster.concentration !== sp.name) {
        push({ kind: "event", secret, text: `${caster.name} deja de concentrarse en ${caster.concentration}` });
      }
      caster.concentration = sp.name;
    }

    const lvlText = sp.level === 0 ? "truco" : `nivel ${slot}`;
    /* Lo que el tablero dibuja: de quién sale, a quién llega y cómo (combatefx.js) */
    const fx = {
      k: { attack: sp.melee ? "melee" : "shot", auto: "shot", save: "area", hit: "melee", heal: "heal", temp: "temp", sleep: "sleep" }[sp.mode] || "buff",
      from: caster.id, to: [], t: sp.type, m: 1
    };
    if (fx.k === "area") Object.assign(fx, { s: sp.shape, z: Math.round(sp.size / 5), wave: ["cone", "line"].includes(sp.shape) || sp.size === 0 && targets.length === 1 });
    if (fx.k === "buff") fx.to = (targets.length ? targets : [caster]).map(t => ({ id: t.id }));
    const land = (t, hit = true, crit = false) => { if (fx.to.length < 20) fx.to.push({ id: t.id, hit, crit }); };
    const head = (text, extraFields = {}) => push({ kind: "attack", secret, fx, label: `${caster.name} · ${sp.name}`, text, ...extraFields });
    const effects = spellEffects(sp);
    const inflict = t => addEffects(t, effects, { by: caster, name: sp.name, save: `${sp.save || (effects[0] && effects[0].ability) || "con"} ${dc}`, conc: sp.conc ? sp.name : "", secret });
    const hurt = (t, amount, note) => {
      const r = applyHp(t, { damage: amount, by: caster });
      if (r.concentrationCheck) concentrationNote(t, r.concentrationCheck, push);
      return r;
    };
    let damage = sp.damage ? (sp.scale && !sp.scaleRays ? scaleDice(sp.damage, tier) : sp.damage) : "";
    if (damage && sp.upcast && sp.mode !== "heal") damage = addDice(damage, sp.upcast, extra);
    /* Arma espiritual y compañía: el modificador se suma al daño (no se duplica en un crítico) */
    if (damage && sp.dmgMod && mod) damage += signed(mod);
    const typeText = sp.type ? " " + sp.type : "";

    if (sp.mode === "attack") {
      const rays = sp.scaleRays ? tier : sp.rays + sp.raysUp * extra;
      head(`${sp.name} (${lvlText}): ${rays > 1 ? rays + " ataques" : "ataque"} de conjuro ${signed(atkBonus)}`);
      for (let i = 0; i < rays; i++) {
        const t = targets[i % targets.length];
        const atk = rollT(withBuffs(caster, "attack", "1d20" + signed(atkBonus)).formula, op.mode === "adv" || op.mode === "dis" ? op.mode : "normal");
        const hit = atk.crit || (!atk.fumble && atk.total >= (acOf(t) || 10));
        land(t, hit, atk.crit);
        let text = `${t.name}: ${atk.total}${atk.crit ? " · ¡CRÍTICO!" : atk.fumble ? " · pifia" : hit ? " · impacta" : " · falla"}`;
        if (hit && damage) {
          const d = rollT(atk.crit ? critDamage(damage) : damage);
          const r = hurt(t, d.total);
          text += ` · ${d.total} de daño${typeText}${r.dropped ? " y cae" : ""}`;
        }
        if (hit) for (const x of inflict(t)) text += ` · ${x}`;
        push({ kind: "event", secret, text, detail: detail(atk) });
      }
    } else if (sp.mode === "save") {
      /* Un solo dado de daño para todos, como manda el reglamento */
      const d = damage ? rollT(damage) : null;
      head(`${sp.name} (${lvlText}): salvación de ${ABILITY_ES[sp.save] || "Destreza"} CD ${dc}` +
        (d ? ` · ${d.total} de daño${typeText}${sp.half ? " (la mitad si la supera)" : ""}` : ""),
        d ? { total: d.total, detail: detail(d) } : {});
      for (const t of targets) {
        const sv = rollSave(t, sp.save || "dex");
        const passed = sv.total >= dc;
        land(t, !passed || !!(d && sp.half));
        let text = `${t.name}: salvación ${sv.total} · ${passed ? "la supera" : "falla"}`;
        if (d) {
          const amount = passed ? (sp.half ? Math.floor(d.total / 2) : 0) : d.total;
          if (amount) { const r = hurt(t, amount); text += ` · ${amount} de daño${r.dropped ? " y cae" : ""}`; }
        }
        if (!passed) for (const x of inflict(t)) text += ` · ${x}`;
        if (!passed && sp.failText) text += ` · ${sp.failText}`;
        push({ kind: "event", secret, text });
      }
    } else if (sp.mode === "auto") {
      const darts = sp.darts + extra;
      head(`${sp.name} (${lvlText}): ${darts} dardos que no fallan`);
      const per = new Map();
      for (let i = 0; i < darts; i++) {
        const t = targets[i % targets.length];
        land(t);
        per.set(t, (per.get(t) || 0) + rollT(sp.damage || "1d4+1").total);
      }
      for (const [t, amount] of per) {
        const r = hurt(t, amount);
        push({ kind: "event", secret, text: `${t.name}: ${amount} de daño${typeText}${r.dropped ? " y cae" : ""}` });
      }
    } else if (sp.mode === "hit") {
      /* El golpe ya ha entrado: el daño extra va directo y, si pide
         salvación, el estado solo a quien la falle */
      head(`${sp.name} (${lvlText}): ${damage || "efecto"}${typeText}${sp.save ? ` · salvación de ${ABILITY_ES[sp.save] || "Destreza"} CD ${dc}` : ""}`);
      for (const t of targets) {
        /* «Orco: salvación 12 · falla · 7 de daño trueno · queda derribado» */
        const parts = [];
        land(t);
        if (damage) { const d = rollT(damage); const r = hurt(t, d.total); parts.push(`${d.total} de daño${typeText}${r.dropped ? " y cae" : ""}`); }
        let passed = false;
        if (sp.save) {
          const sv = rollSave(t, sp.save);
          passed = sv.total >= dc;
          parts.unshift(`salvación ${sv.total}`, passed ? "la supera" : "falla");
        }
        if (!passed) parts.push(...inflict(t));
        if (!passed && sp.save && sp.failText) parts.push(sp.failText);
        push({ kind: "event", secret, text: `${t.name}: ${parts.join(" · ") || "sin efecto"}` });
      }
    } else if (sp.mode === "temp") {
      const formula = addDice(sp.temp || "5", sp.upcast, extra) + (sp.healMod ? signed(mod) : "");
      head(`${sp.name} (${lvlText}): ${formula} de vida temporal`);
      for (const t of targets) {
        const h = rollT(formula);
        land(t);
        applyHp(t, { temp: Math.max(1, h.total) });
        push({ kind: "event", secret, text: `${t.name} gana ${Math.max(1, h.total)} de vida temporal`, detail: detail(h) });
      }
    } else if (sp.mode === "heal") {
      const formula = addDice(sp.heal || "1d8", sp.upcast, extra) + (sp.healMod ? signed(mod) : "");
      head(`${sp.name} (${lvlText}): cura ${formula}`);
      for (const t of targets) {
        const h = rollT(formula);
        land(t);
        const r = applyHp(t, { heal: Math.max(1, h.total) });
        push({ kind: "event", secret, text: `${t.name} recupera ${r.delta} de vida${r.revived ? " y vuelve en sí" : ""}`, detail: detail(h) });
      }
    } else if (sp.mode === "sleep") {
      const pool = rollT(damage || "5d8");
      head(`${sp.name} (${lvlText}): ${pool.total} puntos de sueño`, { total: pool.total, detail: detail(pool) });
      let left = pool.total;
      for (const t of [...targets].filter(t => t.hp > 0 && !t.conditions.includes("inconsciente")).sort((a, b) => a.hp - b.hp)) {
        if (t.hp > left) { push({ kind: "event", secret, text: `${t.name} resiste el sueño` }); continue; }
        left -= t.hp;
        land(t);
        const how = addEffects(t, [{ id: sp.cond || "inconsciente", n: sp.condRounds || 10, hit: "any" }], { by: caster, name: sp.name, conc: sp.conc ? sp.name : "", secret });
        push({ kind: "event", secret, text: t.conditions.includes(sp.cond || "inconsciente") ? `${t.name} se duerme` : `${t.name}: ${how.join(" · ")}` });
      }
    } else {
      head(`${sp.name} (${lvlText})${targets.length ? " sobre " + targets.map(t => t.name).join(", ") : ""}${sp.desc ? ": " + sp.desc : ""}`);
    }
    if (sp.conc) push({ kind: "event", secret, text: `${caster.name} se concentra en ${sp.name}` });
    return null;
  }

  function resolveAttack(client, op) {
    const attacker = findChar(op.attackerId);
    if (!attacker) return "No existe esa ficha";
    if (client.role !== "dm" && attacker.id !== client.charId) return "Esa ficha no es tuya";
    const a = normalizeAttack(op.attack);
    const target = op.targetId ? findChar(op.targetId) : null;
    let mode = ["adv", "dis"].includes(op.mode) ? op.mode : "normal";
    /* ¿Llega? Con los dos en el mismo mapa se mide. El DM puede saltárselo */
    const far = target && !(client.role === "dm" && op.force) ? reachCheck(attackReach(a, attacker), feetApart(doc.maps, attacker, target)) : null;
    if (far && far.out) return outOfReachText(a.name, target.name, far.feet, far.need);
    if (far && far.long && !a.save) mode = mode === "adv" ? "normal" : "dis";   // a distancia larga, desventaja
    const secret = client.role === "dm" && !!op.secret;
    const push = entry => doc.log.push({ id: rid(6), ts: Date.now(), actor: client.name, ...entry });

    /* Lo que el tablero dibuja. A distancia es lo que llega a más de tres casillas */
    const reach = Math.max(0, ...(a.range.match(/\d+/g) || []).map(Number));
    const fx = { k: a.save ? "area" : reach > 15 || /distancia|ranged/i.test(a.range) ? "shot" : "melee", from: attacker.id, to: target ? [{ id: target.id, hit: true, crit: false }] : [], t: a.type };
    if (a.save) Object.assign(fx, { s: a.shape, z: Math.round(a.size / 5), wave: a.shape !== "circle" });

    if (a.save) {
      const [ability, dcText] = a.save.split(" ");
      const dc = Number(dcText) || 10;
      const dmg = a.damage && a.damage !== "0" ? rollT(a.damage) : null;
      push({
        kind: "attack", secret, ...(target ? { fx } : {}), label: `${attacker.name} · ${a.name}`,
        text: `${a.name}: salvación de ${ABILITY_ES[ability] || ability.toUpperCase()} CD ${dc}${target ? " para " + target.name : ""}` +
          (dmg ? ` · ${dmg.total} de daño${a.type ? " " + a.type : ""}` : ""),
        total: dmg ? dmg.total : 0, detail: dmg ? detail(dmg) : ""
      });
      /* El objetivo tira su salvación: si la supera, la mitad del daño */
      /* Sin daño (un aliento que duerme, una mirada que asusta) se tira igual la
         salvación, para que la mesa sepa si el efecto entra */
      const inflict = () => addEffects(target, a.effects, { by: attacker, name: a.name, save: `${ability} ${dc}`, secret }).map(x => " · " + x).join("");
      if (target && !dmg) {
        const sv = rollSave(target, ability), passed = sv.total >= dc;
        push({ kind: "event", secret, text: `${target.name}: salvación ${sv.total} (${passed ? "la supera" : "falla"})${passed ? "" : inflict()}` });
      }
      if (target && dmg) {
        const sv = rollSave(target, ability);
        const passed = sv.total >= dc;
        const amount = passed ? (a.half ? Math.floor(dmg.total / 2) : 0) : dmg.total;
        const r = amount ? applyHp(target, { damage: amount, by: attacker }) : {};
        push({ kind: "event", secret, text: `${target.name}: salvación ${sv.total} (${passed ? "la supera" : "falla"}) · recibe ${amount} de daño${r.dropped ? " y cae" : ""}${passed ? "" : inflict()}` });
        if (r.concentrationCheck) concentrationNote(target, r.concentrationCheck, push);
      }
      return null;
    }

    const toHit = withBuffs(attacker, "attack", "1d20" + (a.atk >= 0 ? "+" : "") + a.atk);
    const atk = rollT(toHit.formula, mode);
    if (!atk) return "Ese ataque no tiene una fórmula válida";
    const ac = target ? acOf(target) : null;
    /* Sin objetivo no se sabe si entra: se tira el daño igual, para quien lo quiera */
    const hit = atk.crit || (!atk.fumble && ac !== null && atk.total >= ac);
    const lands = hit || (!target && !atk.fumble);

    /* Daño: el del arma, los efectos encendidos y lo que se haya pedido al
       atacar. Furtivo y castigo los calcula aquí la ficha, no el navegador, y
       el castigo solo gasta su espacio si el golpe entra. */
    const ex = op.extras || {};
    const extras = [];
    let formula = a.damage ? withBuffs(attacker, "damage", a.damage).formula : "";
    const dmgBuffs = a.damage ? withBuffs(attacker, "damage", "").names : [];
    if (lands && ex.sneak && canSneak(attacker)) { formula += "+" + sneakDice(attacker); extras.push("ataque furtivo"); }
    const smiteSlot = Math.trunc(Number(ex.smite) || 0);
    if (lands && smiteSlot >= 1 && smiteSlot <= 9 && canSmite(attacker) && attacker.kind === "pc") {
      if ((attacker.slots[smiteSlot - 1] || 0) - (attacker.slotsUsed[smiteSlot - 1] || 0) > 0) {
        const used = [...attacker.slotsUsed];
        used[smiteSlot - 1] = (used[smiteSlot - 1] || 0) + 1;
        attacker.slotsUsed = used;
        formula += "+" + smiteDice(smiteSlot, smiteFoe(target));
        extras.push(`castigo divino de nivel ${smiteSlot}`);
      } else extras.push(`sin espacios de nivel ${smiteSlot} para el castigo`);
    }
    const free = String(ex.extra || "").replace(/\s+/g, "").slice(0, 24);
    if (lands && free && rollT(free)) { formula += (/^[+-]/.test(free) ? "" : "+") + free; extras.push("daño extra " + free); }
    const dmg = lands && formula ? rollT(atk.crit ? critDamage(formula) : formula) : null;
    if (far && far.long) extras.push("a distancia larga, con desventaja");
    const notes = [...toHit.names.filter(n => !dmgBuffs.includes(n)), ...dmgBuffs, ...extras];

    if (target) Object.assign(fx.to[0], { hit, crit: hit && atk.crit });
    /* Al jugador no se le dice la CA, solo si ha entrado o no. */
    push({
      kind: "attack", secret, ...(target ? { fx } : {}), label: `${attacker.name} · ${a.name}`,
      text: `${a.name}${target ? " contra " + target.name : ""}: ${atk.total}` +
        (target ? (atk.crit ? " · ¡CRÍTICO!" : atk.fumble ? " · pifia" : hit ? " · impacta" : " · falla") : "") +
        (dmg ? ` · ${dmg.total} de daño${a.type ? " " + a.type : ""}` : ""),
      total: atk.total, crit: atk.crit, fumble: atk.fumble,
      detail: detail(atk) + (dmg ? "  |  daño " + detail(dmg) : "") + (notes.length ? "  |  " + notes.join(", ") : "")
    });

    if (dmg && target) {
      const r = applyHp(target, { damage: dmg.total, by: attacker });
      push({ kind: "event", secret, text: `${target.name} ${r.dropped ? "cae" : "encaja el golpe"}` });
      if (r.concentrationCheck) {
        push({ kind: "event", text: `${target.name} tiene que superar una salvación de Constitución CD ${r.concentrationCheck} o pierde la concentración en ${target.concentration}` });
      }
    }
    if (hit && target && a.effects.length) {
      const got = addEffects(target, a.effects, { by: attacker, name: a.name, secret });
      if (got.length) push({ kind: "event", secret, text: `${target.name}: ${got.join(" · ")}` });
    }
    return null;
  }

  /* ---------- Turnos ----------
     Al cerrarse un turno se repiten las salvaciones que tocan y caducan los
     estados que se contaban por él; al empezar otro se devuelven acción,
     acción adicional, reacción y movimiento, y hacen daño los que queman. */
  function tick(id, when) {
    for (const c of doc.chars) {
      const over = [];
      for (const cond of Object.keys(c.condMeta || {})) {
        const i = (c.condInfo || {})[cond] || {};
        if ((i.of || c.id) !== id || (i.at || "end") !== when) continue;
        if (i.hold) { c.condInfo = { ...c.condInfo, [cond]: { ...i, hold: false } }; continue; }
        const left = Number(c.condMeta[cond]) - 1;
        if (left <= 0) over.push(cond); else c.condMeta = { ...c.condMeta, [cond]: left };
      }
      if (over.length) {
        const secret = ((c.condInfo || {})[over[0]] || {}).secret;
        dropConds(c, over);
        later(`${c.name}: se le pasa ${words(over)}`, secret);
      }
    }
  }
  function endTurn(c) {
    if (!c) return;
    const done = new Set();
    if (c.hp > 0) {
      for (const id of [...c.conditions]) {
        const i = (c.condInfo || {})[id];
        if (!i || !i.again || i.hold || !c.conditions.includes(id) || (i.g && done.has(i.g))) continue;
        if (i.g) done.add(i.g);
        /* Lo que acaba de empezar («segundo fallo: inconsciente») se cuenta
           desde el turno que viene */
        if (saveAgain(c, id, i.again)) for (const k of Object.keys(c.condInfo)) if (i.g && c.condInfo[k].g === i.g) c.condInfo[k].hold = true;
      }
    }
    tick(c.id, "end");
  }
  /* 1d4 de fuego, 6d6 de veneno… Con inmunidad no le hace nada, con
     resistencia la mitad y con vulnerabilidad el doble. */
  function sting(c, formula, type, say, secret) {
    const r = roll(formula), key = fold(type);
    const has = field => fold(String(c[field] || "").split(";")[0]).includes(key) || (key === "fuego" && /fire/i.test(String(c[field] || "")));
    const dmg = has("immunities") ? 0 : has("resistances") ? Math.floor(r.total / 2) : has("vulnerabilities") ? r.total * 2 : r.total;
    const res = applyHp(c, { damage: dmg });
    doc.log.push({ id: rid(6), ts: Date.now(), actor: "Mesa", kind: "event", text: `${say(dmg)}${res.dropped ? " y cae" : ""}`, detail: detail(r), ...(secret ? { secret: true } : {}) });
    if (res.concentrationCheck) {
      doc.log.push({ id: rid(6), ts: Date.now(), actor: "Mesa", kind: "event",
        text: `${c.name} tiene que superar una salvación de Constitución CD ${res.concentrationCheck} o pierde la concentración en ${c.concentration}` });
    }
  }
  function startTurn(c, forward = true) {
    if (!c) return;
    c.used = { action: false, bonus: false, reaction: false, move: 0 };
    /* Volver atrás un turno no quema otra vez */
    if (!forward) return;
    if (c.hp > 0 && (c.conditions || []).includes("en_llamas") && !((c.condInfo || {}).en_llamas || {}).dot) {
      sting(c, "1d4", "fuego", n => `${c.name} arde: ${n} de fuego`);
    }
    for (const id of [...(c.conditions || [])]) {
      const i = (c.condInfo || {})[id];
      if (!i || !i.dot || c.hp <= 0) continue;
      const [formula, type] = i.dot.split(" ");
      sting(c, formula, type, n => id === "en_llamas" ? `${c.name} arde: ${n} de fuego` : `${c.name} sufre ${n} de ${type} por estar ${condWord(id)}`, i.secret);
    }
    tick(c.id, "start");
  }

  /* ---------- Deshacer ---------- */
  const history = [];
  const HISTORY_MAX = 20;
  const HISTORY_MAX_BYTES = 32 * 1024 * 1024;
  let historyBytes = 0;
  /* Operaciones que no se deshacen: ruido de red, biblioteca o solo sesiones */
  const NO_HISTORY_OPS = new Set([
    "ping", "aim.set", "chat", "log.add", "request.done", "undo", "voice.set",
    "library.set", "library.remove", "library.open", "client.kick"
  ]);
  const clientBindings = () => [...clients].map(([token, cl]) => [token, cl.charId || null]);
  const sameBindings = (a, b) => a.length === b.length
    && a.every((x, i) => x[0] === b[i][0] && (x[1] || null) === (b[i][1] || null));
  const NON_SNAPSHOT_OPS = new Set(["voice.set", "client.kick", "library.set", "library.remove"]);
  const bindingsBytes = bindings => bindings.reduce((total, [token, charId]) =>
    total + 8 + String(token || "").length + String(charId || "").length, 1);
  const docSnapshot = () => {
    if (cachedDocRef === doc && cachedDocText !== null) return { text: cachedDocText, bytes: cachedDocBytes };
    const text = JSON.stringify({ ...doc, library: [], openBooks: [] });
    /* Contar caracteres evita recorrer la partida entera en cada operación */
    return { text, bytes: text.length };
  };
  function snapshotState(withBytes = true) {
    /* Sin la biblioteca: deshacer no la toca, y con cuadernos largos era
       lo que más pesaba al copiar la partida a cada cambio */
    const snap = docSnapshot();
    const bindings = clientBindings();
    return { text: snap.text, bindings, docBytes: snap.bytes,
      bytes: withBytes ? snap.bytes + bindingsBytes(bindings) : snap.bytes };
  }
  function remember(entry) {
    history.push(entry);
    historyBytes += entry.bytes;
    while (history.length > HISTORY_MAX || (historyBytes > HISTORY_MAX_BYTES && history.length > 1)) {
      const old = history.shift();
      historyBytes = Math.max(0, historyBytes - old.bytes);
    }
  }
  function restoreBindings(bindings) {
    let changed = false;
    const claimed = new Set();
    const inSnapshot = new Set();
    const touched = new Set();
    for (const [token, charId] of bindings || []) {
      inSnapshot.add(token);
      const cl = clients.get(token);
      if (!cl) continue;
      const old = cl.charId || null;
      const next = charId && findChar(charId) && !claimed.has(charId) ? charId : null;
      if (next) claimed.add(next);
      if (old !== next) {
        if (old) touched.add(old);
        if (next) touched.add(next);
        cl.charId = next;
        changed = true;
      }
    }
    for (const [token, cl] of clients) {
      if (inSnapshot.has(token) || !cl.charId) continue;
      if (!findChar(cl.charId) || claimed.has(cl.charId)) {
        touched.add(cl.charId);
        cl.charId = null;
        changed = true;
      }
    }
    const holders = new Map();
    for (const cl of clients.values()) if (cl.charId && findChar(cl.charId)) holders.set(cl.charId, cl.name);
    for (const c of doc.chars) {
      const holder = c.kind === "pc" ? holders.get(c.id) || "" : "";
      /* Solo se toca quien cambió de cliente o tiene uno vivo: si no,
         deshacer borraría el nombre de un jugador expulsado o ausente. */
      if (!touched.has(c.id) && !holder) continue;
      if ((c.claimedBy || "") !== holder) { c.claimedBy = holder; changed = true; }
    }
    return changed;
  }

  /* ---------- Operaciones ---------- */
  const LIST_FIELDS = ["attacks", "items", "features", "spellbook", "resources", "weapons", "inventory", "spells", "buffs",
    "attune", "coins", "armorTraining"];
  const PLAYER_LOCKED = new Set(["id", "kind", "hidden", "xp", "cr", "mapId", "mx", "my", "claimedBy"]);
  const coord = v => (typeof v === "number" || (typeof v === "string" && v.trim() !== "")) ? Math.trunc(Number(v)) : NaN;
  const findChar = id => doc.chars.find(c => c.id === id);
  /* Como al migrar: la primera aparición conserva el id y la siguiente estrena. */
  function claimId(item, taken) {
    if (typeof item.id !== "string" || !item.id || taken.has(item.id)) {
      let id = uid();
      while (taken.has(id)) id = uid();
      item.id = id;
    }
    taken.add(item.id);
    return item;
  }

  async function apply(client, op) {
    const dm = client.role === "dm";
    const owns = id => {
      const c = findChar(id);
      return c && c.kind === "pc" && c.id === client.charId;
    };

    switch (op.type) {
      /* Voz: solo se apunta quién tiene el micro abierto. El audio va de
         aparato a aparato; el servidor solo pasa los mensajes de arranque. */
      case "voice.set": {
        if (client.role === "screen") return "La pantalla no entra en la voz";
        client.voice = !!op.on;
        onPresence();
        return "SKIP_HISTORY";
      }
      case "char.patch": {
        const c = findChar(op.id);
        if (!c) return "No existe ese personaje";
        if (!dm && !owns(op.id)) return "Solo el DM puede tocar esa ficha";
        if (dm && op.fields && "id" in op.fields && op.fields.id !== c.id) return "El id de una ficha no se cambia";
        const patched = [];
        for (const [k, v] of Object.entries(op.fields || {})) {
          /* Los PX de un personaje los apunta su jugador; los de un monstruo, no */
          if (!dm && PLAYER_LOCKED.has(k) && !(k === "xp" && c.kind === "pc")) continue;
          if (k === "condInfo" || k === "__proto__" || k === "prototype" || k === "constructor") continue;
          c[k] = v;
          patched.push(k);
        }
        /* Se sanean los campos tocados (números, retrato y listas) para que un
           dato manipulado no se cuele en el HTML ni en los atributos */
        if (patched.length) {
          const clean = normalizeChar(c);
          for (const k of patched) c[k] = clean[k];
          if (patched.some(k => LIST_FIELDS.includes(k))) {
            for (const k of LIST_FIELDS) c[k] = clean[k];
          }
        }
        break;
      }
      case "char.add": {
        const list = Array.isArray(op.chars) ? op.chars : [op.char];
        if (!dm) {
          // cada jugador puede hacerse su propia ficha, una y de tipo personaje
          if (list.length !== 1 || !list[0] || list[0].kind === "monster") return "Solo el DM";
          const own = normalizeChar({ ...list[0], kind: "pc", claimedBy: client.name, hidden: false, mapId: "", mx: null, my: null });
          if (client.role !== "player") return "Solo los jugadores se hacen su ficha";
          claimId(own, new Set(doc.chars.map(c => String(c.id))));
          client.charId = own.id;
          doc.chars.push(own);
          onPresence();
          break;
        }
        const taken = new Set(doc.chars.map(c => String(c.id)));
        doc.chars.push(...list.map(c => claimId(normalizeChar(c), taken)));
        break;
      }
      case "char.remove": {
        if (!dm) return "Solo el DM";
        const ids = new Set(op.ids || [op.id]);
        doc.chars = doc.chars.filter(c => !ids.has(c.id));
        for (const cl of clients.values()) if (ids.has(cl.charId)) cl.charId = null;
        doc.session.combat.order = doc.session.combat.order.filter(id => !ids.has(id));
        break;
      }
      case "char.order":
        if (!dm) return "Solo el DM";
        doc.chars = reorderChars(doc.chars, op.ids);
        break;
      case "char.claim": {
        if (client.role !== "player") return "Solo un jugador puede quedarse con un personaje";
        const problem = takeChar(client, op.id);
        if (problem) return problem;
        onPresence();
        break;
      }
      /* El DM echa a alguien: su sesión deja de valer y su aparato vuelve a
         la entrada. Con la mesa cerrada, ya no puede volver a entrar. */
      case "client.kick": {
        if (!dm) return "Solo el DM";
        for (const [t, cl] of clients) {
          if (cl.id !== op.id) continue;
          if (cl === client) return "No puedes expulsarte a ti mismo";
          clients.delete(t);
          onKick(cl);
        }
        onPresence();
        break;
      }
      /* El DM suelta un personaje: quien lo llevara vuelve a elegir */
      case "char.release": {
        if (!dm) return "Solo el DM";
        const c = findChar(op.id);
        if (!c) return "No existe ese personaje";
        for (const cl of clients.values()) if (cl.charId === c.id) cl.charId = null;
        c.claimedBy = "";
        onPresence();
        break;
      }
      case "token.move": {
        const c = findChar(op.id);
        if (!c) return "No existe esa ficha";
        const x = coord(op.x), y = coord(op.y);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return "Esa casilla no es válida";
        let map;
        if (!dm) {
          if (!owns(op.id)) return "Esa ficha no es tuya";
          if (!doc.session.allowPlayerMove) return "El DM ha desactivado el movimiento";
          /* Un jugador solo mueve en el mapa activo: op.mapId no puede llevarlo a otro */
          map = doc.maps.find(m => m.id === doc.session.activeMapId);
          if (!map || c.mapId !== map.id) return "Tu ficha no está en este mapa";
          const seen = visibleCells(doc, map);
          if (!seen.has(cellKey(x, y))) return "No ves esa casilla";
        } else {
          map = doc.maps.find(m => m.id === (op.mapId || c.mapId || doc.session.activeMapId));
        }
        if (map) {
          const problem = fits(map, doc.chars, c, x, y);
          if (problem) return problem;
        }
        /* lo que cuesta el paso, para el contador de movimiento del turno */
        if (map && c.mx !== null && c.mapId === map.id) {
          c.used = { action: false, bonus: false, reaction: false, move: 0, ...(c.used || {}) };
          /* por el camino más barato: rodeando muros y pagando el doble en el
             terreno difícil, como lo pinta el mapa al arrastrar */
          c.used.move += pathCost(map, { x: c.mx, y: c.my }, { x, y }) * (map.feet || 5);
        }
        c.mapId = map ? map.id : (op.mapId || c.mapId || doc.session.activeMapId);
        c.mx = x; c.my = y;
        if (c.kind === "pc") doc.session.focusId = c.id;

        /* Notas del mapa: si alguien las pisa, al DM le salta el aviso */
        if (c.kind === "pc" && map) {
          const pin = (map.pins || []).find(p => p.x === c.mx && p.y === c.my);
          if (pin) {
            doc.session.alert = { id: rid(4), pinId: pin.id, text: pin.text, kind: pin.kind, party: pin.party, who: c.name, mapName: map.name, ts: Date.now() };
            pin.seen = true;
            if (pin.party) doc.log.push({ id: rid(6), ts: Date.now(), actor: "Mesa", kind: "note", text: `${c.name} encuentra algo: ${pin.text}` });
          }
        }

        /* Accesos: al pisar una escalera se cruza. Si el acceso pregunta
           quién va, no se cruza aquí: quien ha movido la ficha elige en su
           pantalla y manda «portal.cross». */
        const portal = map && (map.portals || []).find(p => p.auto && !p.ask && p.x === x && p.y === y && portalLeads(map, p));
        if (portal) crossPortal(map, portal, [c]);
        break;
      }

      /* Cruzar un acceso con varios a la vez. Lo pide quien acaba de pisarlo:
         el DM con cualquier ficha del mapa, un jugador con la suya y las de
         sus compañeros (la party viaja junta si así lo decide la mesa). */
      case "portal.cross": {
        const map = doc.maps.find(m => m.id === op.mapId);
        const portal = map && (map.portals || []).find(p => p.id === op.portalId);
        if (!portal || !portalLeads(map, portal)) return "Ese acceso no lleva a ningún sitio";
        if (!dm && !doc.session.allowPlayerMove) return "El DM ha desactivado el movimiento";
        const ids = [...new Set(Array.isArray(op.ids) ? op.ids : [])];
        const who = ids.map(findChar).filter(c => c && c.mapId === map.id && c.mx !== null && (dm || c.kind === "pc"));
        if (!who.length) return "Elige quién cruza";
        const onIt = c => occupied(c).some(([x, y]) => x === portal.x && y === portal.y);
        if (!who.some(onIt)) return "Alguien tiene que estar sobre el acceso";
        if (!dm && !who.some(c => c.id === client.charId && onIt(c))) return "Solo cruza quien lo pisa y quien elija ir con él";
        /* primero quien está encima, luego el resto en el orden elegido */
        who.sort((a, b) => onIt(b) - onIt(a));
        const moved = crossPortal(map, portal, who);
        if (!moved) return "No hay sitio al otro lado";
        break;
      }
      case "map.patch": {
        if (!dm && op.fields && Object.keys(op.fields).length === 1 && "explored" in op.fields) break;
        if (!dm) return "Solo el DM";
        const m = doc.maps.find(x => x.id === op.id);
        if (!m) return "No existe ese mapa";
        if (op.fields && "id" in op.fields && op.fields.id !== m.id) return "El id de un mapa no se cambia";
        const fields = { ...(op.fields || {}) };
        if ("imageId" in fields) fields.imageId = safeRef(fields.imageId);
        if ("walls" in fields) fields.walls = (Array.isArray(fields.walls) ? fields.walls : [])
          .map(normalizeWall).filter(w => w.points.length > 1).slice(0, MAX_WALLS);
        if ("fx" in fields) fields.fx = normalizeFx(fields.fx);
        if ("animate" in fields) fields.animate = fields.animate !== false;
        if ("atmos" in fields) fields.atmos = normalizeAtmos(fields.atmos);
        Object.assign(m, fields);
        if ("explored" in fields) seenCache = { mapId: null, seen: null, key: "", parts: null, remember: false };
        break;
      }
      case "map.add": {
        if (!dm) return "Solo el DM";
        const map = claimId(normalizeMap(op.map), new Set(doc.maps.map(m => String(m.id))));
        doc.maps.push(map);
        doc.session.activeMapId = map.id;
        break;
      }
      case "map.remove": {
        if (!dm) return "Solo el DM";
        if (doc.maps.length <= 1) return "Tiene que quedar al menos un mapa";
        doc.maps = doc.maps.filter(m => m.id !== op.id);
        doc.chars.forEach(c => { if (c.mapId === op.id) { c.mapId = ""; c.mx = null; c.my = null; } });
        if (doc.session.activeMapId === op.id) doc.session.activeMapId = doc.maps[0].id;
        break;
      }
      case "session.patch": {
        if (!dm) return "Solo el DM";
        const wasOn = !!(doc.session.combat && doc.session.combat.on);
        const fields = { ...(op.fields || {}) };
        if ("handoutId" in fields) fields.handoutId = safeRef(fields.handoutId);
        Object.assign(doc.session, fields);
        /* Al empezar un combate, nadie llega con el movimiento gastado de
           explorar, y el primero empieza su turno como los demás */
        const c = doc.session.combat;
        if (!wasOn && c && c.on && Array.isArray(c.order) && c.order.length) {
          for (const id of c.order) { const x = findChar(id); if (x) x.used = { action: false, bonus: false, reaction: false, move: 0 }; }
          startTurn(findChar(c.order[c.index] || c.order[0]));
        }
        if (wasOn && !(c && c.on)) combatOver();
        break;
      }
      case "bestiary.set":
        if (!dm) return "Solo el DM";
        doc.bestiary = (Array.isArray(op.list) ? op.list : []).map(normalizeBeast);
        break;
      case "face.set": {
        /* { mode: "photo" | "icon" } para todo el bestiario y/o
           { set: { idCriatura: "photo" | "icon" | "" } } para alguna. Los
           monstruos ya en la mesa cambian de cara con su criatura. */
        if (!dm) return "Solo el DM";
        const before = new Map(bestiaryOf(doc).map(b => [b.id, b.avatarId]));
        if (op.mode === "photo" || op.mode === "icon") doc.faceMode = op.mode;
        const choice = { ...(doc.faceChoice || {}) };
        for (const [id, v] of Object.entries(op.set || {})) { if (v === "photo" || v === "icon") choice[id] = v; else delete choice[id]; }
        doc.faceChoice = normalizeFaceChoice(choice);
        const after = new Map(bestiaryOf(doc).map(b => [b.id, b.avatarId]));
        for (const c of doc.chars) {
          if (c.kind !== "monster" || !c.monsterKey || !after.has(c.monsterKey)) continue;
          const was = before.get(c.monsterKey), now = after.get(c.monsterKey);
          if (was !== now && (c.avatarId === was || isStockAvatar(c.avatarId))) c.avatarId = now;
        }
        break;
      }
      case "portrait.set": {
        /* { set: { idCriatura: imagen | "" } }. Los monstruos que ya están en la
           mesa con la cara de antes estrenan la nueva. */
        if (!dm) return "Solo el DM";
        const before = { ...(doc.portraits || {}) };
        const next = { ...before };
        for (const [id, img] of Object.entries(op.set || {})) { if (img) next[id] = img; else delete next[id]; }
        doc.portraits = normalizePortraits(next);
        /* La cara que toca ahora (la foto nueva, o el icono si el DM los
           prefiere); «stock» es la de serie, para reconocer la de antes */
        const nowAll = new Map(bestiaryOf(doc).map(b => [b.id, b]));
        const stockAll = new Map(bestiaryOf({ bestiary: doc.bestiary }).map(b => [b.id, b]));
        for (const id of Object.keys(op.set || {})) {
          const now = nowAll.get(id), base = stockAll.get(id);
          const fresh = now ? now.avatarId : doc.portraits[id] || (base ? base.avatarId : "");
          for (const c of doc.chars) {
            if (c.kind !== "monster" || c.monsterKey !== id) continue;
            const old = String(c.avatarId || "");
            if (isStockAvatar(old) || old === before[id] || (base && old === base.avatarId)) c.avatarId = fresh;
          }
        }
        break;
      }
      case "log.add": {
        /* Solo los campos que pinta la mesa: lo demás que mande un aparato
           (un total como texto, fx, destinatarios...) no se guarda. */
        const raw = op.entry && typeof op.entry === "object" && !Array.isArray(op.entry) ? op.entry : {};
        const text = (v, n) => typeof v === "string" ? v.slice(0, n) : "";
        const entry = raw.kind === "roll"
          ? { kind: "roll", label: text(raw.label, 200), formula: text(raw.formula, 200),
              mode: ["adv", "dis"].includes(raw.mode) ? raw.mode : "normal",
              total: Number.isFinite(Number(raw.total)) ? Math.trunc(Number(raw.total)) : 0,
              detail: text(raw.detail, 1000), crit: !!raw.crit, fumble: !!raw.fumble,
              secret: !!raw.secret, dice: cleanDice(raw.dice) }
          : { kind: "event", text: text(raw.text, 1000), secret: !!raw.secret };
        Object.assign(entry, { id: rid(6), ts: Date.now(), actor: client.name, by: client.role, byClient: client.id });
        /* Un jugador no tira en secreto para nadie: lo que tira «al DM» lo
           ven el DM y él, como un susurro */
        if (!dm && entry.secret && entry.kind === "roll" && client.role === "player") {
          Object.assign(entry, { private: true, byClient: client.id, from: client.charId || "", to: [], names: ["DM"] });
        }
        if (!dm) entry.secret = false;
        doc.log.push(entry);
        if (doc.log.length > 150) doc.log = doc.log.slice(-150);
        break;
      }
      /* La party olvida dónde vio a cada criatura. Las que tenga delante las
         vuelve a apuntar observe() en esta misma vuelta. */
      case "foes.forget":
        if (!dm) return "Solo el DM";
        for (const c of doc.chars) if (c.kind === "monster") { c.discovered = false; c.lastSeen = null; }
        break;
      case "log.clear":
        if (!dm) return "Solo el DM";
        doc.log = [];
        logEpoch++;
        break;
      case "spell.cast":
        return withDice(client, () => castSpell(client, op));
      case "attack.resolve":
        return withDice(client, () => resolveAttack(client, op));

      case "hp.apply": {
        const c = findChar(op.id);
        if (!c) return "No existe esa ficha";
        /* Cada jugador apunta la vida de su personaje; la de los demás, el DM */
        if (!dm && !owns(op.id)) return "Solo el DM puede tocar esa ficha";
        /* Sin nada que sumar ni restar no se apunta nada: antes salía
           «gana undefined de vida temporal» en el registro */
        if (!(Number(op.damage) > 0) && !(Number(op.heal) > 0) && !(Number(op.temp) > 0)) return null;
        const r = applyHp(c, op);
        const verb = op.damage ? `recibe ${op.damage} de daño` : op.heal ? `recupera ${r.delta} de vida` : `gana ${op.temp} de vida temporal`;
        doc.log.push({
          id: rid(6), ts: Date.now(), actor: client.name, kind: "event",
          text: `${c.name} ${verb}${op.note ? " (" + op.note + ")" : ""}${r.dropped ? " y cae" : ""}${r.revived ? " y vuelve en sí" : ""}`,
          secret: !dm && c.kind === "monster" ? false : !!op.secret
        });
        if (r.concentrationCheck) {
          doc.log.push({ id: rid(6), ts: Date.now(), actor: "Mesa", kind: "event",
            text: `${c.name} tiene que superar una salvación de Constitución CD ${r.concentrationCheck} o pierde la concentración en ${c.concentration}` });
        }
        break;
      }

      case "token.moveMany": {
        if (!dm) return "Solo el DM puede mover varias fichas";
        for (const mv of op.moves || []) {
          const c = findChar(mv.id);
          if (!c) continue;
          const x = coord(mv.x), y = coord(mv.y);
          if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
          const mp = doc.maps.find(m => m.id === (mv.mapId || c.mapId || doc.session.activeMapId));
          if (mp && fits(mp, doc.chars, c, x, y)) continue;   // el que no cabe se queda donde está
          c.mapId = mp ? mp.id : (mv.mapId || c.mapId);
          c.mx = x; c.my = y;
        }
        break;
      }

      case "shape.add": {
        if (client.role === "screen") return "La pantalla no dibuja";
        if (!dm) return "Solo el DM";
        const m = doc.maps.find(x => x.id === (op.mapId || doc.session.activeMapId));
        if (!m) return "No existe ese mapa";
        if (!op.shape || typeof op.shape !== "object") return "Falta la figura";
        const sh = normalizeShape({ ...op.shape, party: op.shape.party !== false });
        m.shapes = [...(m.shapes || []).slice(-39), sh];
        break;
      }
      case "shape.remove": {
        if (client.role === "screen") return "La pantalla no dibuja";
        if (!dm) return "Solo el DM";
        const m = doc.maps.find(x => x.id === (op.mapId || doc.session.activeMapId));
        if (!m) return "No existe ese mapa";
        m.shapes = (m.shapes || []).filter(x => x.id !== op.id);
        break;
      }
      case "shape.clear": {
        if (client.role === "screen") return "La pantalla no dibuja";
        if (!dm) return "Solo el DM";
        const m = doc.maps.find(x => x.id === (op.mapId || doc.session.activeMapId));
        if (!m) return "No existe ese mapa";
        m.shapes = [];
        break;
      }

      case "map.cells": {
        if (!dm) return "Solo el DM";
        const mp = doc.maps.find(x => x.id === (op.mapId || doc.session.activeMapId));
        if (!mp) return "No existe ese mapa";
        const cells = { ...(mp.cells || {}) };
        for (const [k, kind] of Object.entries(op.patch || {})) {
          if (!kind) delete cells[k]; else cells[k] = kind;
        }
        mp.cells = cells;
        break;
      }

      /* Muros, puertas y diagonales tramo a tramo. Antes se mandaba el mapa
         entero de muros a cada paso del ratón, y al arrastrar deprisa cada
         envío pisaba al anterior: solo quedaba el último tramo. */
      case "map.edges": {
        if (!dm) return "Solo el DM";
        const mp = doc.maps.find(x => x.id === (op.mapId || doc.session.activeMapId));
        if (!mp) return "No existe ese mapa";
        const edges = { ...(mp.edges || {}) };
        for (const [k, v] of Object.entries(op.patch || {})) {
          if (!/^\d+,\d+,(v|h|d|a)$/.test(k)) continue;
          if (!v) delete edges[k];
          else if (["wall", "door", "doorOpen", "window"].includes(v)) edges[k] = v;
        }
        mp.edges = edges;
        break;
      }

      /* Muros libres, trazados a mano o propuestos al cargar el plano */
      case "wall.add": {
        if (!dm) return "Solo el DM";
        const mp = doc.maps.find(x => x.id === (op.mapId || doc.session.activeMapId));
        if (!mp) return "No existe ese mapa";
        const w = normalizeWall(op.wall);
        if (w.points.length < 2) return null;
        if ((mp.walls || []).length >= MAX_WALLS) return "Este mapa ya tiene demasiados muros trazados";
        mp.walls = [...(mp.walls || []), w];
        break;
      }
      /* La goma: quita el trozo de muro libre que toca */
      case "wall.cut": {
        if (!dm) return "Solo el DM";
        const mp = doc.maps.find(x => x.id === (op.mapId || doc.session.activeMapId));
        if (!mp) return "No existe ese mapa";
        if (!Number.isFinite(+op.x) || !Number.isFinite(+op.y)) return null;
        mp.walls = cutWalls(mp.walls || [], +op.x, +op.y, Math.min(1, Math.max(0.1, +op.r || 0.3))).slice(0, MAX_WALLS);
        break;
      }
      /* La herramienta Puerta sobre un muro libre: puerta, abierta, sin puerta */
      case "wall.door": {
        if (!dm) return "Solo el DM";
        const mp = doc.maps.find(x => x.id === (op.mapId || doc.session.activeMapId));
        if (!mp) return "No existe ese mapa";
        if (!Number.isFinite(+op.x) || !Number.isFinite(+op.y)) return null;
        const next = doorAt(mp.walls || [], +op.x, +op.y, 0.3, 1, op.kind === "window" ? "window" : "door");
        if (next) mp.walls = next.slice(0, MAX_WALLS);
        break;
      }
      case "wall.remove": {
        if (!dm) return "Solo el DM";
        const mp = doc.maps.find(x => x.id === (op.mapId || doc.session.activeMapId));
        if (!mp) return "No existe ese mapa";
        mp.walls = (mp.walls || []).filter(w => w.id !== op.id);
        break;
      }

      /* Capas que pinta el DM: terreno difícil, salas y ver/ocultar a mano */
      case "map.layer": {
        if (!dm) return "Solo el DM";
        const mp = doc.maps.find(x => x.id === (op.mapId || doc.session.activeMapId));
        if (!mp) return "No existe ese mapa";
        const allowed = { rough: [1], rooms: [1], vis: ["show", "hide"] }[op.layer];
        if (!allowed) return "Capa desconocida";
        const layer = { ...(mp[op.layer] || {}) };
        for (const [k, v] of Object.entries(op.patch || {})) {
          if (!/^\d+,\d+$/.test(k)) continue;
          if (!v) delete layer[k];
          else if (allowed.includes(v)) layer[k] = v;
          /* Las salas llevan su número: así dos pegadas no se revelan juntas */
          else if (op.layer === "rooms" && Number.isInteger(v) && v > 0 && v < 100000) layer[k] = v;
        }
        mp[op.layer] = layer;
        break;
      }

      /* Dibujo a mano alzada. Lo de los jugadores lo ve siempre la party; lo
         del DM, según decida. Cada uno borra lo suyo, el DM borra todo. */
      case "drawing.add": {
        if (client.role === "screen") return "La pantalla no dibuja";
        if (!dm && doc.session.allowPlayerDraw === false) return "El DM ha desactivado el dibujo";
        const mp = doc.maps.find(x => x.id === (dm ? (op.mapId || doc.session.activeMapId) : doc.session.activeMapId));
        if (!mp) return "No existe ese mapa";
        const d = normalizeDrawing({ ...op.drawing, party: dm ? op.drawing && op.drawing.party !== false : true, by: client.name, byId: client.id });
        if (d.points.length < 2) return null;
        mp.drawings = [...(mp.drawings || []), d].slice(-150);
        break;
      }
      case "drawing.remove": {
        const mp = doc.maps.find(x => x.id === (dm ? (op.mapId || doc.session.activeMapId) : doc.session.activeMapId));
        if (!mp) return "No existe ese mapa";
        const d = (mp.drawings || []).find(x => x.id === op.id);
        if (!d) return null;
        if (!dm && d.byId !== client.id) return "Solo puedes borrar tus dibujos";
        mp.drawings = mp.drawings.filter(x => x.id !== op.id);
        break;
      }
      case "drawing.clear": {
        const mp = doc.maps.find(x => x.id === (dm ? (op.mapId || doc.session.activeMapId) : doc.session.activeMapId));
        if (!mp) return "No existe ese mapa";
        mp.drawings = (mp.drawings || []).filter(x => dm ? (op.mine ? x.byId !== client.id : false) : x.byId !== client.id);
        break;
      }

      case "pin.set": {
        if (!dm) return "Solo el DM";
        const m = doc.maps.find(x => x.id === (op.mapId || doc.session.activeMapId));
        if (!m) return "No existe ese mapa";
        const previous = (m.pins || []).find(p => p.id === op.pin.id);
        const pin = normalizePin({ ...op.pin, discovered: op.pin.discovered ?? (previous && previous.discovered) });
        const list = (m.pins || []).filter(p => p.id !== pin.id);
        m.pins = op.remove ? list : [...list, pin];
        break;
      }
      case "portal.set": {
        if (!dm) return "Solo el DM";
        const m = doc.maps.find(x => x.id === (op.mapId || doc.session.activeMapId));
        if (!m) return "No existe ese mapa";
        const portal = normalizePortal(op.portal);
        const list = (m.portals || []).filter(p => p.id !== portal.id);
        m.portals = op.remove ? list : [...list, portal];
        break;
      }

      case "sound.set": {
        if (!dm) return "Solo el DM";
        const m = doc.maps.find(x => x.id === op.mapId);
        if (!m || !op.sound) return "No existe ese mapa";
        const sound = normalizeSound(op.sound);
        const list = (m.sounds || []).filter(x => x.id !== sound.id);
        m.sounds = op.remove ? list : [...list, sound].slice(-40);
        break;
      }
      /* Quién apunta a quién: la ventana de ataque abierta («win») o el
         objetivo que el DM deja marcado para el que tiene el turno («pick»).
         Sin «to», se quita. Un jugador solo apunta con su personaje. */
      case "aim.set": {
        const from = String(op.from || "").slice(0, 40);
        const to = [...new Set((Array.isArray(op.to) ? op.to : [op.to]).map(x => String(x || "").slice(0, 40)).filter(Boolean))].slice(0, 12);
        const src = op.src === "pick" ? "pick" : "win";
        if (!dm && !owns(from)) return "Solo apuntas con tu personaje";
        /* El jugador marca a su objetivo en su turno, y solo a quien tiene delante */
        if (!dm && src === "pick" && to.length) {
          const c = doc.session.combat;
          if (c.on && c.order.length && c.order[c.index] !== from) return "Podrás apuntar en tu turno";
          if (to.length > 1 || to[0] === from || to.some(id => { const t = findChar(id); return !t || t.hidden || (t.kind === "monster" && !t.discovered && !doc.session.revealAll); })) return "No ves a ese objetivo";
        }
        if (from && !findChar(from)) return "No existe ese personaje";
        if (to.some(id => !findChar(id))) return "No existe ese objetivo";
        const rest = (doc.session.aims || []).filter(a => !(a.src === src && (a.from === from || (src === "pick" && (dm || to.length)))));
        doc.session.aims = [...rest, ...to.map(id => ({ from, to: id, src, secret: dm && !!op.secret }))].slice(-24);
        return "SKIP_HISTORY";
      }
      case "ping": {
        const numCoord = v => (typeof v === "number" || (typeof v === "string" && v.trim() !== "")) ? Number(v) : NaN;
        const px = numCoord(op.x), py = numCoord(op.y);
        if (!Number.isFinite(px) || !Number.isFinite(py)) return null;
        const color = /^#[0-9a-f]{3,8}$/i.test(String(op.color || "")) ? String(op.color) : "#ffd27f";
        doc.session.ping = { x: px, y: py, mapId: dm ? (op.mapId || doc.session.activeMapId) : doc.session.activeMapId, ts: Date.now(), by: client.name, color };
        break;
      }

      case "chat": {
        const text = String(op.text || "").slice(0, 500).trim();
        if (!text) return null;
        /* Los destinatarios son identificadores de ficha, más "dm" para ti.
           Sin destinatarios, lo lee toda la mesa. */
        /* op.whisper es la forma antigua (susurrar solo al DM): se sigue
           entendiendo por si queda alguna pestaña sin recargar. */
        const asked = Array.isArray(op.to) ? op.to : (op.whisper ? ["dm"] : []);
        const to = [...new Set(asked.filter(x => x === "dm" || doc.chars.some(c => c.id === x && c.kind === "pc")))].slice(0, 12);
        doc.log.push({
          id: rid(6), ts: Date.now(), actor: client.name, byClient: client.id, kind: "chat",
          text, to, from: dm ? "dm" : (client.charId || ""), private: to.length > 0,
          names: to.map(x => x === "dm" ? "DM" : (findChar(x) || {}).name).filter(Boolean)
        });
        break;
      }

      case "request.set": {
        if (!dm) return "Solo el DM";
        doc.session.requests = op.clear ? [] : [
          ...(doc.session.requests || []).filter(r => r.id !== op.request.id),
          { id: op.request.id || rid(4), ids: op.request.ids || [], label: String(op.request.label || "").slice(0, 60), formula: String(op.request.formula || "1d20"), dc: Number(op.request.dc) || 0 }
        ];
        break;
      }
      case "request.done": {
        if (!dm && (!client.charId || op.charId !== client.charId)) return "Solo contestas por tu personaje";
        doc.session.requests = (doc.session.requests || [])
          .map(r => r.id !== op.id ? r : { ...r, ids: r.ids.filter(id => id !== op.charId) })
          .filter(r => r.ids.length);
        break;
      }

      case "combat.step": {
        if (!dm) return "Solo el DM";
        const c = { ...doc.session.combat };
        if (!c.on || !c.order.length) break;
        const ended = c.order[c.index];
        const dir = op.dir === -1 ? -1 : 1;
        if (dir === 1) endTurn(findChar(ended));               // volver atrás no gasta turnos
        for (let n = 0; n < c.order.length; n++) {
          let i = c.index + dir;
          if (i >= c.order.length) { i = 0; c.round++; }
          if (i < 0) { i = c.order.length - 1; c.round = Math.max(1, c.round - 1); }
          c.index = i;
          const who = findChar(c.order[i]);
          if (!doc.session.autoSkipDown || !who || who.hp > 0 || who.kind === "pc") break;
          /* Al caído se le salta, pero lo que duraba hasta su turno se acaba */
          if (dir === 1) { tick(who.id, "start"); tick(who.id, "end"); }
        }
        doc.session.combat = c;
        const now = findChar(c.order[c.index]);
        /* Al pasar el turno, el que acaba deja de apuntar y el objetivo que
           el DM marcó a mano se olvida: era para ese turno. El que empieza
           apunta solo a su enemigo más cercano (autoAim, en cada difusión). */
        doc.session.aims = (doc.session.aims || []).filter(a => !(a.src === "win" && a.from === ended) && a.src !== "pick");
        startTurn(now, dir === 1);
        if (now && now.kind === "pc") doc.session.focusId = now.id;
        break;
      }

      case "undo": {
        if (!dm) return "Solo el DM";
        const prev = history.pop();
        if (!prev) return "No queda nada que deshacer";
        historyBytes = Math.max(0, historyBytes - prev.bytes);
        /* La biblioteca no se deshace: escribir en un cuaderno no debe
           comerse el «deshacer» de la partida, ni deshacer la partida
           borrar lo escrito después */
        const { library, openBooks } = doc, artSet = doc.session.artSet;
        doc = JSON.parse(prev.text);
        doc.library = library;
        doc.openBooks = openBooks;
        doc.session.artSet = artSet;   // se elige en los ajustes de la campaña, no se deshace
        invalidateDocText();
        seenCache = { mapId: null, seen: null, key: "", parts: null, remember: false };
        logEpoch++;
        /* Deshacer también devuelve cada aparato a su personaje: si no, el
           jugador se queda sin ficha aunque la partida diga que la lleva. */
        if (restoreBindings(prev.bindings)) onPresence();
        return "SKIP_HISTORY";
      }

      case "library.set": {
        if (!dm) return "Solo el DM";
        const item = normalizeLibraryItem(op.item || {});
        const list = doc.library || [];
        const at = list.findIndex(x => x.id === item.id);
        if (at < 0 && list.length >= MAX_LIBRARY) return `La biblioteca ya tiene ${MAX_LIBRARY} libros`;
        doc.library = at < 0 ? [...list, item] : list.map(x => x.id === item.id ? item : x);
        break;
      }
      /* La biblioteca de conjuros: el DM retoca uno de serie o crea uno suyo.
         Con «sync», las fichas que ya lo tienen reciben el cambio. */
      case "spellLib.set": {
        if (!dm) return "Solo el DM";
        const sp = normalizeSpell(op.spell || {});
        const list = doc.spellLib || [];
        if (!list.some(x => x.id === sp.id) && list.length >= 400) return "La biblioteca de conjuros está llena";
        doc.spellLib = list.some(x => x.id === sp.id) ? list.map(x => x.id === sp.id ? sp : x) : [...list, sp];
        if (op.sync) syncSpell(sp);
        break;
      }
      case "spellLib.remove": {
        if (!dm) return "Solo el DM";
        doc.spellLib = (doc.spellLib || []).filter(x => x.id !== op.id);
        /* Al restaurar el de serie, quien lo tenga vuelve a la versión de serie */
        if (op.sync && op.restore) syncSpell(normalizeSpell({ ...op.restore, id: op.id }));
        break;
      }
      case "library.remove":
        if (!dm) return "Solo el DM";
        doc.library = (doc.library || []).filter(x => x.id !== op.id);
        doc.openBooks = (doc.openBooks || []).filter(id => id !== op.id);
        break;
      /* Qué libros ven los jugadores, de serie o del DM */
      case "library.open": {
        if (!dm) return "Solo el DM";
        const id = bookId(op.id), rest = (doc.openBooks || []).filter(x => x !== id);
        if (!id) return "Ese libro no existe";
        doc.openBooks = op.open ? [...rest, id].slice(-100) : rest;
        break;
      }
      case "doc.replace": {
        if (!dm) return "Solo el DM";
        const artSet = doc.session.artSet;   // es de la campaña, no de la copia que se carga
        doc = await absorbImages(migrate(op.doc));
        doc.session.artSet = artSet;
        invalidateDocText();
        seenCache = { mapId: null, seen: null, key: "", parts: null, remember: false };
        logEpoch++;
        break;
      }
      default:
        return "Operación desconocida: " + op.type;
    }
    return null;
  }


  /* ---------- Entrada y lotes de operaciones ---------- */
  /* ---------- Sesiones ----------
     Una sesión no se borra al cortarse la conexión: un móvil que se bloquea
     diez minutos tiene que volver a su sitio sin pasar por la entrada. Lo que
     sí cambia es si está conectada («online»), y eso es lo que manda:

     - Un personaje lo bloquea quien lo lleva y está conectado. Si esa sesión
       está desconectada, otro aparato puede recuperarlo (el mismo jugador que
       ha cambiado de móvil) y la sesión vieja se queda sin él.
     - No puede haber dos personas conectadas con el mismo nombre: el nombre
       es lo que se lee en el registro y en la charla.
     - El DM puede liberar cualquier personaje. */
  const online = c => !!c.online;
  /* Para bloquear un personaje o un nombre se cuenta también quien acaba de
     irse hace unos segundos: recargar la página no debe dejar el hueco libre. */
  const RELOAD_GRACE = 8000;
  /* «waiting»: está en el launcher con su personaje elegido, esperando al DM */
  const active = c => online(c) || !!c.waiting || Date.now() - (c.seen || 0) < RELOAD_GRACE;
  const holder = (charId, except = null) =>
    [...clients.values()].find(cl => cl !== except && cl.charId === charId && cl.role === "player");
  const sameName = (a, b) => a.trim().toLocaleLowerCase("es") === b.trim().toLocaleLowerCase("es");

  function takeChar(client, charId) {
    const c = findChar(charId);
    if (!c || c.kind !== "pc") return "Ese personaje ya no está en la mesa";
    const other = holder(charId, client);
    if (other && active(other)) return `${c.name} ya lo lleva ${other.name} en otro aparato. Si eres tú, sal allí primero o pide al DM que lo libere.`;
    for (const cl of clients.values()) if (cl !== client && cl.charId === charId) cl.charId = null;
    client.charId = charId;
    c.claimedBy = client.name;
    invalidateDocText();
    return null;
  }

  function hello() {
    return {
      title: doc.session.title,
      locked: !!doc.session.locked,
      players: doc.chars.filter(c => c.kind === "pc").map(c => {
        const h = holder(c.id);
        const busy = h && active(h);
        return {
          id: c.id, name: c.name, className: c.className, race: c.race, level: c.level, color: c.color,
          avatarId: c.avatarId, taken: !!busy, takenBy: busy ? h.name : "", ready: !!busy && !!h.waiting && !online(h)
        };
      })
    };
  }

  /* Devuelve { error, status } o { client, token }. Con checkPin a false (la
     versión de prueba, todo en el mismo navegador) no se pide el código. */
  function join(body = {}, { checkPin = true } = {}) {
    const role = ROLES.includes(body.role) ? body.role : "player";
    if (checkPin && role === "dm" && String(body.pin || "").trim() !== pin) return { error: "El código del DM no coincide", status: 403 };
    const name = String(body.name || "").replace(/\s+/g, " ").trim().slice(0, 24)
      || (role === "dm" ? "DM" : role === "screen" ? "Pantalla" : "Invitado");
    /* Mesa cerrada: no entra nadie nuevo salvo el DM (con su código). Quien
       ya estaba dentro sigue, porque conserva su sesión. */
    if (doc.session.locked && role !== "dm") return { error: "La mesa está cerrada: pide al DM que la abra para entrar.", status: 403 };
    if (role !== "screen") {
      const clash = [...clients.values()].find(cl => active(cl) && cl.role !== "screen" && sameName(cl.name, name)
        && !(role === "dm" && cl.role === "dm"));
      if (clash) return { error: `Ya hay alguien conectado como «${clash.name}». Elige otro nombre.`, status: 409 };
    }
    const client = { id: rid(4), name, role, charId: null, online: false, seen: 0 };
    if (role === "player" && body.charId) {
      const problem = takeChar(client, body.charId);
      if (problem) return { error: problem, status: 409 };
    }
    const token = rid(16);
    clients.set(token, client);
    return { client, token };
  }

  /* La conexión de una sesión se abre o se cierra */
  function setOnline(client, value) {
    client.online = !!value;
    if (!value) client.voice = false;
    client.seen = Date.now();
  }

  /* Sesiones que nadie usa desde hace mucho: fuera */
  function purge(maxAgeMs = 30 * 24 * 3600 * 1000) {
    const now = Date.now();
    for (const [t, c] of clients) if (!online(c) && now - (c.seen || 0) > maxAgeMs) clients.delete(t);
  }

  /* Lo que se guarda en disco para que reiniciar el servidor no eche a nadie */
  const saveClients = () => [...clients.entries()].map(([t, c]) => [t, { id: c.id, name: c.name, role: c.role, charId: c.charId, seen: c.seen || Date.now(), ...(c.free ? { free: true } : {}) }]);
  function loadClients(list) {
    for (const [t, c] of Array.isArray(list) ? list : []) {
      if (!t || !c || !ROLES.includes(c.role)) continue;
      clients.set(t, { ...c, charId: c.charId && findChar(c.charId) ? c.charId : null, online: false, waiting: false });
    }
  }

  /* Aplica un lote. Si una operación falla, las anteriores ya se aplicaron y
     hay que repartirlas igual: por eso se devuelve cuántas entraron. */
  async function run(client, ops) {
    const mayRemember = ops.some(o => o && !NO_HISTORY_OPS.has(o.type));
    const before = mayRemember ? snapshotState() : null;
    if (ops.some(o => o && !NON_SNAPSHOT_OPS.has(o.type))) invalidateDocText();
    let rememberable = false;
    let applied = 0;
    const dirty = ops.flatMap(opDirty);
    for (const k of dirty) pendingDirty.add(k);
    markDirty(dirty);
    try {
      for (const op of ops) {
        /* Una operación mal formada no tumba el lote: lo ya aplicado se reparte */
        let err;
        try { err = op && typeof op === "object" ? await apply(client, op) : "Operación no válida"; }
        catch { err = "Operación no válida: " + String(op && op.type).slice(0, 40); }
        if (err === "SKIP_HISTORY") { applied++; afterNotes = []; continue; }
        if (err) { flushNotes(); return { error: err, applied }; }
        if (op && !NO_HISTORY_OPS.has(op.type)) rememberable = true;
        looseEnds();
        flushNotes();
        applied++;
      }
      return { error: null, applied };
    } finally {
      /* La foto se guarda al final y solo si algo cambió de verdad: una
         operación rechazada, una expulsión o un lote que no toca nada no
         gastan un «deshacer». */
      if (before && rememberable) {
        const after = snapshotState(false);
        cachedDocRef = doc;
        cachedDocText = after.text;
        cachedDocBytes = after.docBytes;
        if (after.text !== before.text || !sameBindings(after.bindings, before.bindings)) remember(before);
      }
      /* Otra vez al terminar: una foto pedida durante el lote no debe darlo por resumido. */
      markDirty(dirty);
      syncGen++;
    }
  }

  /* ---------- Apuntado automático ----------
     En combate, quien tiene el turno apunta a su enemigo vivo más cercano
     (un personaje a un monstruo y al revés), y la flecha cambia de objetivo
     según se mueven las fichas. Se recalcula en cada difusión, así que sigue
     a los movimientos sin que nadie lo pida. Manda lo que se elige a mano:
     con la ventana de ataque abierta o un objetivo marcado por el DM, no se
     añade nada. Un personaje solo apunta a lo que la party tiene a la vista. */
  function autoAim() {
    const s = doc.session, c = s.combat;
    const kept = (s.aims || []).filter(a => a.src !== "auto");
    let auto = null;
    const me = c && c.on && c.order.length ? findChar(c.order[c.index]) : null;
    if (me && me.hp > 0 && me.mx !== null && !kept.some(a => a.from === me.id || a.src === "pick")) {
      const seen = me.kind === "pc" && !s.revealAll && seenCache.mapId === me.mapId ? seenCache.seen : null;
      const mine = occupied(me);
      const cx = me.mx + Math.sqrt(mine.length) / 2, cy = me.my + Math.sqrt(mine.length) / 2;
      let best = null;
      for (const o of doc.chars) {
        if (o.id === me.id || o.kind === me.kind || o.hp <= 0 || o.mx === null || o.mapId !== me.mapId || o.hidden) continue;
        const cells = occupied(o);
        if (seen && !cells.some(([x, y]) => seen.has(cellKey(x, y)))) continue;
        /* Casillas de hueco entre las dos fichas (como cuenta el 5e), y a
           igualdad, la que esté más a mano de verdad */
        let gap = Infinity;
        for (const [ax, ay] of mine) for (const [bx, by] of cells) gap = Math.min(gap, Math.max(Math.abs(ax - bx), Math.abs(ay - by)));
        const side = Math.sqrt(cells.length) / 2;
        const d = gap * 1000 + Math.hypot(o.mx + side - cx, o.my + side - cy);
        if (!best || d < best.d) best = { id: o.id, d };
      }
      if (best) auto = { from: me.id, to: best.id, src: "auto", secret: false };
    }
    const before = (s.aims || []).find(a => a.src === "auto");
    if ((before && before.from) === (auto && auto.from) && (before && before.to) === (auto && auto.to)) return;
    s.aims = auto ? [...kept, auto] : kept;
  }

  /* Prepara una difusión: recorta el registro, apunta lo que la party ha
     visto y sube la revisión. Después, snapshot(client) da lo de cada uno. */
  function advance() {
    if (doc.log.length > 150) doc.log = doc.log.slice(-150);
    /* Otra vez: una foto entre run() y advance() pudo darlo por resumido. */
    if (pendingDirty.size) { markDirty([...pendingDirty]); pendingDirty.clear(); }
    const seen = observe();
    if (seen.pinDiscovered) markDirty(["mapMarks"], ["dm", "party"]);
    if (seen.seenChanged || seen.exploredGrew) markDirty(["mapWalls", "mapCells", "mapMarks", "mapVisible"], ["party"]);
    if (seen.exploredGrew) markDirty(["mapExplored:*"], ["dm", "party"]);
    autoAim();
    syncGen++;
    rev++;
    return rev;
  }

  /* Alguien acaba de conectarse: se le da la visibilidad de ahora */
  function refresh() {
    observe();
    partyCache = null;
    markDirty(["mapMarks", "mapExplored:*"], ["dm"]);
    markDirty(["mapWalls", "mapCells", "mapMarks", "mapExplored:*", "mapVisible"], ["party"]);
    syncGen++;
  }

  /* Quién está conectado ahora mismo */
  const presence = () => [...clients.values()].filter(online)
    .map(c => ({ id: c.id, name: c.name, role: c.role, charId: c.charId, voice: !!c.voice }));

  return {
    get doc() { return doc; },
    set doc(d) { doc = d; invalidateDocText(); logEpoch++; partyCache = null; seenCache = { mapId: null, seen: null, key: "", parts: null, remember: false }; fringeCache = { mapId: null, seen: null, key: "", parts: null, fringe: null }; pendingDirty.add("*"); markDirty(["*"]); syncGen++; },
    get pin() { return pin; },
    set pin(v) { pin = String(v || ""); },
    get rev() { return rev; },
    clients,
    hello, join, run, advance, refresh, presence, setOnline, purge, saveClients, loadClients,
    snapshot: redact, syncFor
  };
}
