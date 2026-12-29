export const SYNC_PROTOCOL = 2;

const SLOW_KEYS = ["bestiary", "spellLib", "portraits", "faceChoice"];

const HOT_CHAR = new Set([
  "id", "kind", "name", "color", "avatarId", "claimedBy",
  "hp", "maxHp", "tempHp", "ac", "tempAc", "initiative", "speed", "size", "sizeType",
  "conditions", "condMeta", "concentration", "exhaustion", "inspiration",
  "deathOk", "deathFail", "slotsUsed", "hitDiceUsed", "resources", "buffs", "used",
  "condInfo", "hidden", "discovered", "lastSeen", "mapId", "mx", "my", "vision", "light", "reach",
  "wound", "hpPct", "damageTaken", "memory"
]);
export const isHotCharField = k => HOT_CHAR.has(k);

const HOT_MAP = new Set([
  "id", "name", "camera", "partyZoom",
  "playerZoom", "roomFrame", "revealAll",
  /* El ambiente (hora, tiempo, mar) se cambia en directo y pesa nada */
  "atmos", "animate"
]);
const MAP_SECTIONS = [
  ["mapWalls", new Set(["edges", "walls"])],
  ["mapCells", new Set(["cells", "rough"])],
  ["mapMarks", new Set(["shapes", "drawings", "pins", "portals", "sounds"])],
  ["mapVisible", new Set(["visible", "fringe", "hints"])]
];
export const MAP_SLOW_SECTIONS = ["mapGeo", ...MAP_SECTIONS.map(([k]) => k)];

const EXPLORED_BLOCK = 16;
function exploredSections(map) {
  const out = {};
  for (const k of map.explored || []) {
    const cut = typeof k === "string" ? k.indexOf(",") : -1;
    const x = cut > 0 ? Number(k.slice(0, cut)) : NaN;
    const y = cut > 0 ? Number(k.slice(cut + 1)) : NaN;
    const block = Number.isFinite(x) && Number.isFinite(y)
      ? Math.floor(x / EXPLORED_BLOCK) + "," + Math.floor(y / EXPLORED_BLOCK)
      : "?";
    const key = "mapExplored:" + block;
    if (!out[key]) out[key] = { id: map.id, cells: [] };
    out[key].cells.push(k);
  }
  return out;
}

function splitChar(c) {
  const hot = {}, sheet = {};
  for (const [k, v] of Object.entries(c)) (HOT_CHAR.has(k) ? hot : sheet)[k] = v;
  return [hot, sheet];
}

/* Una sección por libro: un cuaderno se guarda mientras se escribe, y así
   solo viaja ese y no la biblioteca entera */
const bookSections = doc => Object.fromEntries((doc.library || []).map(b => ["book:" + b.id, b]));
const bookOrder = doc => doc.library ? { bookOrder: doc.library.map(b => b.id) } : {};

export function splitSnapshot(doc) {
  const slow = bookSections(doc);
  for (const k of SLOW_KEYS) if (k in doc) slow[k] = doc[k];

  const chars = (doc.chars || []).map(c => {
    const [hot, sheet] = splitChar(c);
    /* Aunque quede vacía: si no viaja, el aparato conserva la copia vieja. */
    slow["sheet:" + c.id] = sheet;
    return hot;
  });

  const activeId = doc.session && doc.session.activeMapId;
  const maps = doc.maps || [];
  const activeMap = maps.find(m => m.id === activeId) || null;
  const active = [];
  for (const k of MAP_SLOW_SECTIONS) slow[k] = null;
  if (activeMap) {
    const hotMap = {};
    const fields = { mapGeo: {} };
    for (const [k] of MAP_SECTIONS) fields[k] = {};
    for (const [k, v] of Object.entries(activeMap)) {
      if (k === "explored") continue;
      if (HOT_MAP.has(k)) { hotMap[k] = v; continue; }
      const section = MAP_SECTIONS.find(([, keys]) => keys.has(k));
      fields[section ? section[0] : "mapGeo"][k] = v;
    }
    active.push(hotMap);
    for (const k of MAP_SLOW_SECTIONS) slow[k] = { id: activeMap.id, fields: fields[k] };
    Object.assign(slow, exploredSections(activeMap));
  }
  slow.inactiveMaps = maps.filter(m => m.id !== activeId);

  const session = { ...(doc.session || {}) };
  const sessionSlow = {};
  for (const k of ["notes", "creatorArt"]) {
    if (k in session) { sessionSlow[k] = session[k]; delete session[k]; }
  }
  slow.sessionSlow = sessionSlow;

  const hot = { ...doc, chars, maps: active, mapOrder: maps.map(m => m.id), ...bookOrder(doc), session };
  delete hot.library;
  for (const k of SLOW_KEYS) delete hot[k];
  return { hot, slow };
}

export function sectionVersion(data) {
  const text = JSON.stringify(data) ?? "null";
  let a = 0x811c9dc5, b = 5381;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    a = Math.imul(a ^ ch, 0x01000193);
    b = (Math.imul(b, 33) ^ ch) | 0;
  }
  return (a >>> 0).toString(36) + "." + (b >>> 0).toString(36) + "." + text.length.toString(36);
}

export function slowVersions(slow) {
  const out = {};
  for (const [k, v] of Object.entries(slow)) out[k] = sectionVersion(v);
  return out;
}

function isDirty(dirty, key) {
  if (!dirty) return true;
  if (dirty.has("*") || dirty.has(key)) return true;
  const cut = key.indexOf(":");
  return cut > 0 && (dirty.has(key.slice(0, cut + 1) + "*") || dirty.has(key.slice(0, cut)));
}

function splitSnapshotFast(doc, cached, dirty) {
  const hasCache = !!(cached && cached.sections && cached.versions);
  const slow = bookSections(doc);
  for (const k of SLOW_KEYS) {
    if (k in doc) slow[k] = hasCache && !isDirty(dirty, k) && k in cached.versions ? cached.sections[k] : doc[k];
  }

  const chars = (doc.chars || []).map(c => {
    const sk = "sheet:" + c.id;
    if (hasCache && !isDirty(dirty, sk) && sk in cached.versions) {
      slow[sk] = cached.sections[sk];
      const hot = {};
      for (const k of HOT_CHAR) if (k in c) hot[k] = c[k];
      return hot;
    }
    const [hot, sheet] = splitChar(c);
    /* Aunque quede vacía: si no viaja, el aparato conserva la copia vieja. */
    slow[sk] = sheet;
    return hot;
  });

  const activeId = doc.session && doc.session.activeMapId;
  const maps = doc.maps || [];
  const activeMap = maps.find(m => m.id === activeId) || null;
  const active = [];
  for (const k of MAP_SLOW_SECTIONS) slow[k] = null;
  if (activeMap) {
    const hotMap = {};
    const fields = { mapGeo: {} };
    for (const [k] of MAP_SECTIONS) fields[k] = {};
    for (const [k, v] of Object.entries(activeMap)) {
      if (k === "explored") continue;
      if (HOT_MAP.has(k)) { hotMap[k] = v; continue; }
      const section = MAP_SECTIONS.find(([, keys]) => keys.has(k));
      fields[section ? section[0] : "mapGeo"][k] = v;
    }
    active.push(hotMap);
    for (const k of MAP_SLOW_SECTIONS) {
      slow[k] = hasCache && !isDirty(dirty, k) && k in cached.versions
        ? cached.sections[k]
        : { id: activeMap.id, fields: fields[k] };
    }
    if (hasCache && !isDirty(dirty, "mapExplored:*") && cached.activeMapId === activeMap.id) {
      for (const k of Object.keys(cached.sections)) {
        if (k.startsWith("mapExplored:")) slow[k] = cached.sections[k];
      }
    } else {
      Object.assign(slow, exploredSections(activeMap));
    }
  }
  slow.inactiveMaps = hasCache && !isDirty(dirty, "inactiveMaps") && "inactiveMaps" in cached.versions
    ? cached.sections.inactiveMaps
    : maps.filter(m => m.id !== activeId);

  const session = { ...(doc.session || {}) };
  const sessionSlow = {};
  for (const k of ["notes", "creatorArt"]) {
    if (k in session) { sessionSlow[k] = session[k]; delete session[k]; }
  }
  slow.sessionSlow = hasCache && !isDirty(dirty, "sessionSlow") && "sessionSlow" in cached.versions
    ? cached.sections.sessionSlow
    : sessionSlow;

  const hot = { ...doc, chars, maps: active, mapOrder: maps.map(m => m.id), ...bookOrder(doc), session };
  delete hot.library;
  for (const k of SLOW_KEYS) delete hot[k];
  return { hot, slow };
}

export function syncPayload(doc, known = {}, cached = null, dirty = null) {
  const { hot, slow } = cached && cached.sections && cached.versions
    ? splitSnapshotFast(doc, cached, dirty)
    : splitSnapshot(doc);
  let sections, versions;
  if (cached && cached.sections && cached.versions) {
    sections = {};
    versions = {};
    for (const [k, v] of Object.entries(slow)) {
      if (!isDirty(dirty, k) && k in cached.versions) {
        sections[k] = cached.sections[k];
        versions[k] = cached.versions[k];
      } else {
        sections[k] = v;
        versions[k] = sectionVersion(v);
      }
    }
  } else {
    sections = slow;
    versions = slowVersions(sections);
  }
  const changed = {};
  const delta = {};
  for (const [k, v] of Object.entries(sections)) {
    if (known[k] !== versions[k]) { changed[k] = { v: versions[k], data: v }; delta[k] = versions[k]; }
  }
  /* allSlowVersions no viaja: queda fuera de JSON.stringify a propósito. */
  const removed = Object.keys(known || {}).filter(k => !(k in versions));
  const payload = { sync: SYNC_PROTOCOL, doc: hot, slow: changed, slowVersions: delta, slowRemoved: removed };
  Object.defineProperty(payload, "allSlowVersions", { value: versions });
  return { payload, sections, versions };
}

export function applyVersionDelta(prev, payload) {
  const out = { ...(payload.slowReset ? {} : prev || {}), ...(payload.slowVersions || {}) };
  for (const k of payload.slowRemoved || []) delete out[k];
  return out;
}

const exploredMemo = new WeakMap();

export function mergeSync(cache, payload) {
  const slow = { ...(payload.slowReset ? {} : cache || {}) };
  let exploredChanged = !!payload.slowReset || !cache;
  for (const k of payload.slowRemoved || []) {
    delete slow[k];
    if (k.startsWith("mapExplored:")) exploredChanged = true;
  }
  for (const [k, entry] of Object.entries(payload.slow || {})) {
    slow[k] = entry.data;
    if (k.startsWith("mapExplored:")) exploredChanged = true;
  }
  const alive = new Set((payload.doc.chars || []).map(c => "sheet:" + c.id));
  for (const k of Object.keys(slow)) if (k.startsWith("sheet:") && !alive.has(k)) delete slow[k];
  const prevExplored = !exploredChanged && cache ? exploredMemo.get(cache) : null;
  const nextExplored = new Map();
  const hot = payload.doc;
  const chars = (hot.chars || []).map(c => ({ ...(slow["sheet:" + c.id] || {}), ...c }));
  const activeMaps = (hot.maps || []).map(m => {
    const fields = {};
    for (const k of MAP_SLOW_SECTIONS) {
      if (slow[k] && slow[k].id === m.id) Object.assign(fields, slow[k].fields);
    }
    /* Lo caliente manda sobre lo explorado juntado (servidor anterior). */
    let explored = prevExplored && prevExplored.get(m.id);
    if (!explored) {
      const blocks = Object.keys(slow)
        .filter(k => k.startsWith("mapExplored:") && slow[k] && slow[k].id === m.id)
        .sort((a, b) => {
          const pa = a.slice(12).split(",").map(Number), pb = b.slice(12).split(",").map(Number);
          return (pa[1] - pb[1]) || (pa[0] - pb[0]);
        });
      explored = blocks.flatMap(k => slow[k].cells || []);
    }
    nextExplored.set(m.id, explored);
    fields.explored = explored;
    return { ...fields, ...m };
  });
  exploredMemo.set(slow, nextExplored);
  const byId = new Map([...activeMaps, ...(slow.inactiveMaps || [])].map(m => [m.id, m]));
  const maps = (hot.mapOrder || []).map(id => byId.get(id)).filter(Boolean);
  for (const m of byId.values()) if (!maps.includes(m)) maps.push(m);
  const doc = {
    ...hot,
    chars,
    maps,
    session: { ...(slow.sessionSlow || {}), ...(hot.session || {}) }
  };
  delete doc.mapOrder;
  if (hot.bookOrder) doc.library = hot.bookOrder.map(id => slow["book:" + id]).filter(Boolean);
  delete doc.bookOrder;
  for (const k of SLOW_KEYS) if (k in slow) doc[k] = slow[k];
  return { doc, cache: slow };
}

/* El registro por partes: el servidor manda entero la primera vez (doc.log)
   y luego solo lo nuevo (logTail), con la primera entrada que sigue en pie
   (logFirst) para soltar las que se han caído por delante. */
export function mergeLog(cache, payload) {
  if (payload.doc && Array.isArray(payload.doc.log)) return payload.doc.log;
  if (!Array.isArray(payload.logTail)) return cache;
  const first = payload.logFirst || "";
  let kept = cache;
  if (!first) kept = [];
  else {
    const cut = cache.findIndex(e => e && e.id === first);
    if (cut > 0) kept = cache.slice(cut);
  }
  return payload.logTail.length ? [...kept, ...payload.logTail] : kept;
}
