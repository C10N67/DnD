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
  game: null,                    // solo el DM: { id, live }
  presence: [],
  online: false
};

const listeners = { state: [], presence: [], status: [], rtc: [], game: [] };
export const onState = fn => listeners.state.push(fn);
export const onRtc = fn => listeners.rtc.push(fn);
export const onPresence = fn => listeners.presence.push(fn);
export const onStatus = fn => listeners.status.push(fn);
/* Solo el DM: { id, live }, si esta campaña está en directo o se prepara */
export const onGame = fn => listeners.game.push(fn);
const emit = (kind, payload) => listeners[kind].forEach(fn => fn(payload));

/* ---------- Sesiones ----------
   Dos sitios. En la pestaña (sessionStorage), la partida en la que está: al
   recargar vuelve a ella sin pasar por el launcher, y el DM puede tener una
   campaña en cada pestaña. En el aparato (localStorage), un asiento por
   campaña y papel, para volver otro día al mismo personaje. */
const TAB_KEY = "mesa.tab";
const read = (box, key) => { try { const v = JSON.parse(box().getItem(key) || "null"); return v && typeof v === "object" ? v : null; } catch { return null; } };
const write = (box, key, v) => { try { if (v) box().setItem(key, JSON.stringify(v)); else box().removeItem(key); } catch { /* modo privado */ } };
const local = () => localStorage, tab = () => sessionStorage;
const seatKey = s => `${s.campaign || ""}/${s.role}`;

function allSessions() {
  const raw = read(local, SESSION_KEY) || {};
  /* Hasta la 2.30 había una sesión por papel, sin campaña */
  for (const r of ROLE_ORDER) if (raw[r] && raw[r].token) { raw["/" + r] = raw[r]; delete raw[r]; }
  return raw;
}
export const tabSession = role => { const s = read(tab, TAB_KEY); return s && s.token && (!role || s.role === role) ? s : null; };
export function savedSeat(campaign, role) {
  const all = allSessions();
  return all[`${campaign}/${role}`] || all["/" + role] || null;
}
export function saveSeat(s) {
  const all = allSessions();
  delete all["/" + s.role];
  all[seatKey(s)] = s;
  write(local, SESSION_KEY, all);
}
export function forgetSeat(s) {
  if (!s) return;
  const all = allSessions();
  for (const [k, v] of Object.entries(all)) if (v && v.token === s.token) delete all[k];
  write(local, SESSION_KEY, all);
}

/* Entrar en la partida con esta sesión: la pestaña se queda con ella */
export function useSession(s) {
  store.session = s;
  write(tab, TAB_KEY, s);
  if (s.role !== "screen") saveSeat(s);
}

/* Salir: esta pestaña vuelve al launcher, sin el ?role pegado en la
   dirección. El asiento se conserva: el personaje sigue elegido. */
export function leave() {
  write(tab, TAB_KEY, null);
  location.href = "./";
}

/* La sesión ya no vale: se olvida del todo */
export function forgetSession() {
  if (store.session) forgetSeat(store.session);
  write(tab, TAB_KEY, null);
  store.session = null;
}
/* De vuelta al launcher; la tele, a esperar la siguiente sesión */
const goHome = why => {
  const tv = store.session && store.session.role === "screen";
  try { if (why) sessionStorage.setItem("mesa.notice", why); } catch {}
  write(tab, TAB_KEY, null);
  const to = tv ? "./?role=screen" : "./";
  if (new URL(to, location.href).href === location.href) location.reload(); else location.href = to;
};

/* La llave del DM en este aparato: con ella el launcher no vuelve a pedir el código */
const DM_KEY = "mesa.dm";
export const dmKey = () => { try { return localStorage.getItem(DM_KEY) || ""; } catch { return ""; } };
export const setDMKey = k => { try { if (k) localStorage.setItem(DM_KEY, k); else localStorage.removeItem(DM_KEY); } catch {} };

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
  /* { ok, playable, campaign }, o null si el servidor no contesta. «ok» a
     false: ya no conoce esa sesión. «playable» a false: su campaña no está en
     directo. */
  async ping(token) {
    try { return await (await fetch("api/ping?token=" + encodeURIComponent(token))).json(); } catch { return null; }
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
      for (const k of ["closed", "game", "version"]) es.addEventListener(k, e => on[k] && on[k](JSON.parse(e.data)));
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
  leave() {},
  /* ---------- Launcher ---------- */
  launcher: key => call("api/launcher?key=" + encodeURIComponent(key || "")),
  launcherStream({ key, token }, on) {
    let es = null, closed = false, timer = null;
    const open = () => {
      es = new EventSource(`api/launcher/stream?key=${encodeURIComponent(key || "")}&token=${encodeURIComponent(token || "")}`);
      es.addEventListener("lobby", e => on.lobby(JSON.parse(e.data)));
      es.addEventListener("relevo", () => on.relay && on.relay());
      es.onerror = () => { es.close(); if (closed) return; on.lost && on.lost(); timer = setTimeout(open, 1500); };
    };
    open();
    return () => { closed = true; clearTimeout(timer); if (es) es.close(); };
  },
  dmLogin: pin => call("api/launcher/dm", { pin }),
  dmLogout: key => call("api/launcher/dm", { key, leave: true }),
  command: (key, body) => call("api/launcher/op", { ...body, key }),
  update: (key, body) => call("api/launcher/update", { ...body, key }),
  tunnel: (key, action, extra) => call("api/launcher/tunnel", { ...extra, key, action }),
  exportGame: (key, { id, what = "todo", map = "" }) => call(`api/launcher/export?key=${encodeURIComponent(key)}&id=${encodeURIComponent(id)}&what=${what}&map=${encodeURIComponent(map)}`),
  async importGame(key, text, into = "") {
    const res = await fetch(`api/launcher/import?key=${encodeURIComponent(key)}&into=${encodeURIComponent(into)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: text });
    return answer(res);
  },
  release: token => call("api/leave", { token })
};
async function answer(res) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || "No se pudo completar"), { status: res.status });
  return data;
}
async function call(url, body) {
  return answer(await fetch(url, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : { cache: "no-store" }));
}

let transportP = null;
const transport = () => transportP || (transportP = DEMO ? import("./local.js").then(m => m.localTransport()) : Promise.resolve(http));

/* Entrar en una campaña. Con «lobby», solo en su antesala: el personaje queda
   elegido y el launcher espera a que el DM empiece. No cambia de sesión. */
export async function join({ name, role, pin, charId, campaign, lobby = false }) {
  const data = await (await transport()).join({ name, role, pin, charId, campaign, lobby, dmKey: dmKey() });
  return { ...data, name };
}
export async function lobby() {
  return (await transport()).hello();
}
export async function ping(token) {
  return (await transport()).ping(token);
}
/* Las peticiones del launcher, con la llave del DM puesta */
export const launcher = {
  get: async () => (await transport()).launcher(dmKey()),
  /* Devuelve al momento cómo cerrarlo, aunque el transporte aún se esté cargando */
  stream(token, on) {
    let close = null, off = false;
    transport().then(t => { if (!off) close = t.launcherStream({ key: dmKey(), token }, on); });
    return () => { off = true; if (close) close(); };
  },
  async login(pin) { const { key } = await (await transport()).dmLogin(pin); setDMKey(key); return key; },
  async logout() { const k = dmKey(); setDMKey(""); if (k) await (await transport()).dmLogout(k).catch(() => {}); },
  command: async body => (await transport()).command(dmKey(), body),
  update: async (action, extra = {}) => (await transport()).update(dmKey(), { action, ...extra }),
  /* «open» o «close»: la dirección para jugar desde cualquier sitio. «save» y
     «forget»: la dirección fija, con dominio propio */
  tunnel: async (action, extra = {}) => (await transport()).tunnel(dmKey(), action, extra),
  exportGame: async opts => (await transport()).exportGame(dmKey(), opts),
  importGame: async (text, into) => (await transport()).importGame(dmKey(), text, into),
  release: async token => (await transport()).release(token),
  ops: async (token, ops) => {
    const { status, data } = await (await transport()).ops(token, ops);
    if (status >= 400) throw Object.assign(new Error(data.error || "No se pudo aplicar el cambio"), { status });
    return data;
  }
};

/* ---------- Flujo de estado ---------- */
let closeStream = null;
let retry = 0;
let slowCache = null;
let slowVersions = {};
let slowToken = null;
/* El registro que ya tiene este aparato: el servidor solo manda lo nuevo */
let logCache = [];
let serverVersion = "";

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
    /* El DM ha terminado la sesión o ha abierto otra campaña */
    closed({ why }) {
      closeStream && closeStream();
      goHome(store.session.role === "screen" ? "" : why === "moved" ? "El DM ha abierto otra campaña." : "El DM ha terminado la sesión.");
    },
    game(info) { store.game = info; emit("game", info); },
    /* Mesa se ha actualizado con la partida abierta: se carga el código nuevo */
    version({ version }) {
      if (serverVersion && serverVersion !== version) { location.reload(); return; }
      serverVersion = version;
    },
    error() {
      if (store.online) { store.online = false; emit("status", false); }
      retry = Math.min(retry + 1, 8);
      if (retry >= 3) { slowVersions = {}; slowCache = null; }
      setTimeout(async () => {
        // Si el servidor se reinició, el testigo ya no vale y hay que volver a entrar
        const alive = await t.ping(store.session.token);
        if (alive && !alive.ok) {
          forgetSession();
          return goHome("Tu sesión ha terminado: el DM te ha sacado de la mesa o la partida ha empezado de cero.");
        }
        if (alive && !alive.playable) return goHome(store.session.role === "screen" ? "" : "El DM ha terminado la sesión.");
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
  /* El objetivo marcado lo suelta el servidor al pasar el turno: se compara
     con lo que hay puesto y no solo con lo último que se mandó */
  const live = src !== "pick" || ((store.doc && store.doc.session.aims) || []).filter(a => a.src === "pick").map(a => a.to).join() === list.join();
  if (live && aimed.get(key) === sig) return;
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
    if (status === 401) { forgetSession(); goHome(""); return; }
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
  if (transportP && store.session && store.online) transportP.then(t => t.leave(store.session.token));
});

/* Atajos de uso frecuente */
export const patchChar = (id, fields) => op("char.patch", { id, fields });
export const patchSession = fields => op("session.patch", { fields });
export const patchMap = (id, fields) => op("map.patch", { id, fields });
export const addLog = entry => op("log.add", { entry });
