/* Conexión con la partida. El servidor manda el estado ya filtrado según quién
   seas, así que la vista solo tiene que pintar lo que le llega. */

import { toast } from "./util.js";
import { mergeSync, applyVersionDelta, mergeLog } from "./sync.js";

/* Una sesión por papel, no una sola para todo el navegador. Si no, al abrir la
   pantalla de la party desde el mismo ordenador se reutilizaba la sesión del
   DM y la tele entraba como DM. */
const SESSION_KEY = "mesa.sessions";
const ROLE_ORDER = ["dm", "player", "screen"];

export const store = {
  session: null,      // { token, id, role, charId, name }
  doc: null,
  presence: [],
  online: false
};

const listeners = { state: [], presence: [], status: [], rtc: [] };
export const onState = fn => listeners.state.push(fn);
export const onRtc = fn => listeners.rtc.push(fn);
export const onPresence = fn => listeners.presence.push(fn);
export const onStatus = fn => listeners.status.push(fn);
const emit = (kind, payload) => listeners[kind].forEach(fn => fn(payload));

function allSessions() {
  try {
    const raw = JSON.parse(localStorage.getItem(SESSION_KEY) || "{}");
    return raw && typeof raw === "object" ? raw : {};
  } catch { return {}; }
}

export function savedSession(role) {
  const all = allSessions();
  if (role) return all[role] || null;
  for (const r of ROLE_ORDER) if (all[r]) return all[r];
  return null;
}

export function saveSession(s) {
  store.session = s;
  const all = allSessions();
  all[s.role] = s;
  localStorage.setItem(SESSION_KEY, JSON.stringify(all));
}

/* Salir: se olvida esta sesión y se vuelve al menú, sin el ?role pegado en la
   dirección para que se puedan elegir los tres papeles otra vez. */
export function leave() {
  forgetSession();
  location.href = "./";
}

export function forgetSession(role) {
  const which = role || (store.session && store.session.role);
  const all = allSessions();
  if (which) delete all[which]; 
  localStorage.setItem(SESSION_KEY, JSON.stringify(all));
  if (!role || !store.session || store.session.role === which) store.session = null;
}

/* ---------- Transporte ----------
   Lo normal es hablar con el servidor de Node por HTTP. En la versión de
   prueba (GitHub Pages, o ?demo) no hay servidor: el mismo motor corre en el
   navegador y lo comparten todas las pestañas (local.js). Las vistas no
   notan la diferencia. */
export const DEMO = (() => {
  try {
    const q = new URLSearchParams(location.search).get("demo");
    if (q === "0") localStorage.removeItem("mesa.demo");
    if (q !== null && q !== "0") localStorage.setItem("mesa.demo", "1");
    return location.hostname.endsWith(".github.io") || localStorage.getItem("mesa.demo") === "1";
  } catch { return location.hostname.endsWith(".github.io"); }
})();

const http = {
  async hello() { return (await fetch("api/hello")).json(); },
  async join(body) {
    const res = await fetch("api/join", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "No se pudo entrar");
    return data;
  },
  /* true: sesión viva · false: el servidor ya no la conoce · null: no contesta */
  async ping(token) {
    try { return (await fetch("api/ping?token=" + encodeURIComponent(token))).ok; } catch { return null; }
  },
  stream(token, on, slow) {
    /* Por POST, no en la URL: cientos de versiones reventaban el límite de cabeceras. */
    let es = null, closed = false;
    /* hs ata el anuncio a esta conexión, no a otra pestaña de la sesión. */
    const hs = Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    const open = knownInUrl => {
      if (closed) return;
      es = new EventSource("api/stream?token=" + encodeURIComponent(token) + "&sync=2&log=1&hs=" + hs + (knownInUrl ? "&slow=" + encodeURIComponent(knownInUrl) : ""));
      es.addEventListener("state", e => on.state(JSON.parse(e.data)));
      es.addEventListener("presence", e => on.presence(JSON.parse(e.data)));
      es.addEventListener("rtc", e => on.rtc && on.rtc(JSON.parse(e.data)));
      es.onerror = () => { es.close(); if (!closed) on.error(); };
    };
    const entries = Object.entries(slow || {});
    if (!entries.length) open("");
    else {
      const ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
      const timer = ctl ? setTimeout(() => ctl.abort(), 5000) : null;
      fetch("api/sync-known", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, slow, hs }), signal: ctl ? ctl.signal : undefined })
        .then(res => {
          if (timer) clearTimeout(timer);
          if (res.ok) return open("");
          const known = entries.map(([k, v]) => encodeURIComponent(k) + ":" + encodeURIComponent(v)).join(",");
          open(known.length <= 6000 ? known : "");
        })
        .catch(() => { if (timer) clearTimeout(timer); open(""); });
    }
    return () => { closed = true; if (es) es.close(); };
  },
  async ops(token, ops) {
    const res = await fetch("api/op", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, ops }) });
    return { status: res.status, data: await res.json() };
  },
  async image(token, blob) {
    const res = await fetch("api/image?token=" + encodeURIComponent(token), {
      method: "POST", headers: { "Content-Type": blob.type || "image/webp" }, body: blob
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "No se pudo subir la imagen");
    return data.imageId;
  },
  async wallData(token) {
    const res = await fetch("api/wallmodel?token=" + encodeURIComponent(token));
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "No se pudo leer lo aprendido");
    return data;
  },
  async saveWallData(token, fields) {
    const res = await fetch("api/wallmodel", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, ...fields }) });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "No se pudo guardar lo aprendido");
    return true;
  },
  async rtc(token, to, data) {
    const res = await fetch("api/rtc", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, to, data }) });
    return res.ok;
  },
  leave() {}
};

let transportP = null;
const transport = () => transportP || (transportP = DEMO ? import("./local.js").then(m => m.localTransport()) : Promise.resolve(http));

export async function join({ name, role, pin, charId }) {
  const data = await (await transport()).join({ name, role, pin, charId });
  saveSession({ ...data, name });
  return data;
}

export async function lobby() {
  return (await transport()).hello();
}

export async function ping(token) {
  return (await transport()).ping(token);
}

/* ---------- Flujo de estado ---------- */
let closeStream = null;
let retry = 0;
let slowCache = null;
let slowVersions = {};
let slowToken = null;
/* El registro que ya tiene este aparato: el servidor solo manda lo nuevo */
let logCache = [];


export async function connect() {
  if (!store.session) return;
  const t = await transport();
  if (closeStream) closeStream();
  if (slowToken !== store.session.token) { slowToken = store.session.token; slowCache = null; slowVersions = {}; }
  closeStream = t.stream(store.session.token, {
    state(payload) {
      retry = 0;
      if (!store.online) { store.online = true; emit("status", true); }
      logCache = mergeLog(logCache, payload);
      if (payload.slowVersions) {
        const merged = mergeSync(slowCache, payload);
        slowCache = merged.cache;
        slowVersions = applyVersionDelta(slowVersions, payload);
        store.doc = merged.doc;
      } else {
        store.doc = payload.doc;
      }
      if (!Array.isArray(store.doc.log)) store.doc = { ...store.doc, log: logCache };
      /* «you» manda también cuando viene vacío: si el DM libera tu personaje
         o lo recuperas desde otro aparato, esta pestaña se queda sin él. */
      if (store.session.role === "player") store.session.charId = payload.doc.you || null;
      emit("state", store.doc);
    },
    rtc(msg) { emit("rtc", msg); },
    presence(list) {
      store.presence = list;
      emit("presence", store.presence);
    },
    error() {
      if (store.online) { store.online = false; emit("status", false); }
      retry = Math.min(retry + 1, 8);
      if (retry >= 3) { slowVersions = {}; slowCache = null; }
      setTimeout(async () => {
        // Si el servidor se reinició, el testigo ya no vale y hay que volver a entrar
        const alive = await t.ping(store.session.token);
        if (alive === false) {
          try { sessionStorage.setItem("mesa.notice", "Tu sesión ha terminado: el DM te ha sacado de la mesa o la partida ha empezado de cero."); } catch {}
          forgetSession(); location.reload(); return;
        }
        connect();
      }, Math.min(4000, 400 * retry));
    }
  }, slowVersions);
}

let queue = [];
let flushing = false;

/* Las operaciones se agrupan: cien clics de daño no son cien peticiones. */
/* Un filtro para las operaciones antes de salir: el tutorial lo pone
   mientras enseña sus fichas de ejemplo, para que nada de lo que se haga con
   ellas llegue a la partida. Devuelve la operación (quizá cambiada) o null
   para no mandarla. */
let guard = null;
export function setOpGuard(fn) { guard = fn || null; }

/* Un lote detrás de otro: dos peticiones a la vez pueden llegar al revés
   (un muro puesto y quitado que acaba puesto). Lo que se pide mientras un
   lote va de camino espera y sale junto en el siguiente. Si uno se atasca
   (un móvil que pierde la red), a los pocos segundos se deja de esperarle. */
let inFlight = 0;
const busy = () => inFlight && Date.now() - inFlight < 5000;

export function op(type, extra = {}) {
  let o = { type, ...extra };
  if (guard) { o = guard(o); if (!o) return false; }
  queue.push(o);
  if (!flushing && !busy()) {
    flushing = true;
    queueMicrotask(flush);
  }
  return true;
}

/* Quién apunta a quién, para que se vea en los mapas: «to» es un id o una
   lista; vacío, deja de apuntar. Se manda solo si cambia. */
const aimed = new Map();
export function aimAt(from, to, { secret = false, src = "win" } = {}) {
  const list = (Array.isArray(to) ? to : [to]).filter(Boolean);
  const key = src + ":" + (src === "pick" ? "" : from), sig = JSON.stringify([from, list, !!secret]);
  if (aimed.get(key) === sig) return;
  aimed.set(key, sig);
  op("aim.set", { from: from || "", to: list, secret: !!secret, src });
}

async function flush() {
  const ops = queue;
  queue = [];
  flushing = false;
  if (!ops.length || !store.session) return;
  const mine = inFlight = Date.now();
  try {
    const { status, data } = await (await transport()).ops(store.session.token, ops);
    if (status === 401) { forgetSession(); location.reload(); return; }
    if (status >= 400) toast(data.error || "No se pudo aplicar el cambio", "bad");
  } catch {
    toast("Sin conexión con la partida", "bad");
  } finally {
    if (inFlight === mine) inFlight = 0;
    if (queue.length && !flushing && !busy()) { flushing = true; queueMicrotask(flush); }
  }
}

/* Mensajes de arranque de la voz, directos a otra sesión */
export async function sendRtc(to, data) {
  const t = await transport();
  if (!t.rtc || !store.session) return false;
  try { return await t.rtc(store.session.token, to, data); } catch { return false; }
}

/* Lo aprendido por la propuesta de muros: { model, lessons } */
export async function getWallData() {
  return (await transport()).wallData(store.session.token);
}
/* Guarda los campos que se pasen: { model }, { lessons } o los dos */
export async function saveWallData(fields) {
  return (await transport()).saveWallData(store.session.token, fields);
}

export async function uploadImage(blob) {
  return (await transport()).image(store.session.token, blob);
}

/* Al cerrar la pestaña, en la versión de prueba se avisa para que no se quede
   como conectada (por HTTP lo nota el servidor solo). */
addEventListener("pagehide", () => {
  if (transportP && store.session) transportP.then(t => t.leave(store.session.token));
});

/* Atajos de uso frecuente */
export const patchChar = (id, fields) => op("char.patch", { id, fields });
export const patchSession = fields => op("session.patch", { fields });
export const patchMap = (id, fields) => op("map.patch", { id, fields });
export const addLog = entry => op("log.add", { entry });
