/* Mesa: llevar una campaña de una versión a otra.

   Un solo archivo .json con todo dentro: personajes, mapas, bestiario propio,
   biblioteca, conjuros y las imágenes y sonidos que usan. Se puede sacar la
   campaña entera, solo sus personajes o solo sus mapas.

   El archivo dice con qué versión de Mesa se hizo y qué versión de datos
   lleva. Al traerlo, compareDocs() mira campo a campo qué había y qué ha
   quedado: si algo no cabe en esta versión se cuenta, no se pierde en
   silencio. El actualizador usa la misma comparación antes de instalar
   (servidor/comprobar.js).

   Sin red ni disco: lo usan el servidor y la versión de prueba. */

import { migrate, emptyDoc } from "./schema.js";

export const PACK_KIND = "mesa-campana";
const CHARS_KIND = "mesa-personajes";
const IMAGE_ID = /^[0-9a-f]{16}\.[a-z0-9]{2,5}$/;

/* Las imágenes, sonidos y documentos subidos que usa una partida */
export function imagesOf(doc) {
  const found = new Set();
  const walk = v => {
    if (typeof v === "string") { if (IMAGE_ID.test(v)) found.add(v); }
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(doc);
  return [...found];
}
function renameImages(v, names) {
  if (typeof v === "string") return IMAGE_ID.test(v) && names.has(v) ? names.get(v) : v;
  if (Array.isArray(v)) return v.map(x => renameImages(x, names));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, renameImages(x, names)]));
  return v;
}

/* what: «todo», «personajes» o «mapas» (con mapId, solo ese) */
export async function packGame({ doc, meta = {}, app = "", what = "todo", mapId = "", readImage }) {
  let out = { ...doc, session: { ...doc.session, alert: null, ping: null, aims: [], requests: [] } };
  if (what === "personajes") out = { version: doc.version, chars: doc.chars.filter(c => c.kind !== "monster").map(c => ({ ...c, mapId: "", mx: null, my: null, claimedBy: "" })), maps: [], session: { title: doc.session.title }, log: [] };
  else if (what === "mapas") out = { version: doc.version, chars: [], maps: doc.maps.filter(m => !mapId || m.id === mapId), session: { title: doc.session.title }, log: [] };
  else out.chars = out.chars.map(c => ({ ...c, claimedBy: "" }));
  const images = {};
  for (const id of imagesOf(out)) {
    const img = await readImage(id);
    if (img) images[id] = img;
  }
  return {
    mesa: PACK_KIND, formato: 1, contenido: ["personajes", "mapas"].includes(what) ? what : "todo",
    app, datos: doc.version, exportado: new Date().toISOString(),
    meta: { scene: meta.scene, emblem: meta.emblem, tagline: meta.tagline }, doc: out, imagenes: images
  };
}

/* Abre un archivo: una campaña, unos mapas, unas fichas o una copia antigua */
export async function unpackGame(raw, { saveImage }) {
  if (!raw || typeof raw !== "object") return { error: "Ese archivo no es una campaña de Mesa" };
  const isPack = raw.mesa === PACK_KIND, isChars = raw.mesa === CHARS_KIND;
  let src = isPack || (!isChars && raw.doc) ? raw.doc : raw;
  const looksRight = src && typeof src === "object" && ["chars", "party", "maps", "map"].some(k => src[k]);
  if (!looksRight) return { error: "Ese archivo no es una campaña de Mesa" };
  const notes = [];
  const base = emptyDoc();
  const data = Number(raw.datos || src.version) || 0;
  if (data > base.version) notes.push({ level: "warn", kind: "newer", app: String(raw.app || "").slice(0, 20), data });

  if (isPack && raw.imagenes && typeof raw.imagenes === "object") {
    const names = new Map();
    let lost = 0;
    for (const [id, img] of Object.entries(raw.imagenes)) {
      let name = "";
      try { name = IMAGE_ID.test(id) && img && await saveImage(id, String(img.mime || ""), String(img.b64 || "")); } catch { name = ""; }
      if (!name) lost++;
      names.set(id, name || "");
    }
    lost += imagesOf(src).filter(id => !names.has(id)).length;
    if (lost) notes.push({ level: "warn", kind: "images", n: lost });
    src = renameImages(src, names);
  }
  if (isChars) src = { ...src, chars: (src.chars || []).map(c => { const { id, mapId, mx, my, claimedBy, ...rest } = c; return rest; }) };

  let doc;
  try { doc = migrate(src); } catch (e) { return { error: "Ese archivo está dañado: " + e.message }; }
  doc.chars.forEach(c => { c.claimedBy = ""; });
  const lost = compareDocs(src, doc);
  if (lost.length) notes.push({ level: "warn", kind: "lost", lost });
  const what = isPack ? raw.contenido : isChars ? "personajes" : "todo";
  return { kind: what || "todo", doc, meta: isPack && raw.meta ? raw.meta : {}, notes };
}

/* ---------- Qué se ha quedado por el camino ----------
   Compara lo guardado con lo que esta versión ha entendido. Devuelve una
   lista de { part, field, n, names }: «en Personajes, el campo X, en 3
   fichas». Lo que es de paso (avisos, quién está conectado) no cuenta. */
const PASSING = new Set(["version", "alert", "ping", "aims", "requests", "claimedBy", "image", "avatar", "themeColor", "hiddenFromParty", "party", "map",
  "resourceName", "resourceUses", "resourceMax", "activeMapId", "you"]);
const OLD_SLOTS = /^(slots|spellSlots|slotsUsed)\d$/;
const empty = v => v === undefined || v === null || v === "" || v === false || v === 0 || (Array.isArray(v) && !v.length) || (typeof v === "object" && !Object.keys(v).length);

export function compareDocs(before, after) {
  const found = new Map();
  const note = (part, field, name) => {
    const key = part + "|" + field;
    const it = found.get(key) || { part, field, n: 0, names: [] };
    it.n++;
    if (name && it.names.length < 6 && !it.names.includes(name)) it.names.push(name);
    found.set(key, it);
  };
  const lists = [["chars", "personajes"], ["maps", "mapas"], ["bestiary", "bestiario"], ["library", "biblioteca"], ["spellLib", "conjuros"]];
  for (const [key, part] of lists) {
    const a = Array.isArray(before[key]) ? before[key] : key === "chars" && Array.isArray(before.party) ? before.party : [];
    const b = Array.isArray(after[key]) ? after[key] : [];
    if (b.length < a.length) for (let i = b.length; i < a.length; i++) note(part, "", String((a[i] && (a[i].name || a[i].title)) || ""));
    const byId = new Map(b.filter(x => x && x.id).map(x => [String(x.id), x]));
    a.forEach((item, i) => {
      if (!item || typeof item !== "object") return;
      const now = byId.get(String(item.id)) || (b.length >= a.length ? b[i] : null);
      if (!now) return;
      const name = String(item.name || item.title || "");
      for (const [f, v] of Object.entries(item)) {
        if (PASSING.has(f) || OLD_SLOTS.test(f) || empty(v)) continue;
        if (now[f] === undefined) note(part, f, name);
        else if (Array.isArray(v) && Array.isArray(now[f]) && now[f].length < v.length) note(part, f, name);
        else if (Array.isArray(v) && Array.isArray(now[f])) v.forEach((x, j) => {
          if (x && typeof x === "object" && !Array.isArray(x) && now[f][j] && typeof now[f][j] === "object")
            for (const [g, w] of Object.entries(x)) if (!empty(w) && now[f][j][g] === undefined) note(part, `${f}.${g}`, name);
        });
        else if (!Array.isArray(v) && typeof v === "object" && now[f] && typeof now[f] === "object" && Object.keys(now[f]).length < Object.keys(v).length) note(part, f, name);
      }
    });
  }
  for (const [f, v] of Object.entries(before)) if (!PASSING.has(f) && !empty(v) && after[f] === undefined && !["pin", "clients", "session", "combat"].includes(f)) note("campana", f, "");
  for (const [f, v] of Object.entries(before.session || {})) if (!PASSING.has(f) && !empty(v) && (after.session || {})[f] === undefined) note("campana", f, "");
  return [...found.values()];
}
