/* Conexión con la partida. El servidor manda el estado ya filtrado según quién
   seas, así que la vista solo tiene que pintar lo que le llega. */

import { toast } from "./util.js";
import { request, listen, onWake } from "./conexion.js";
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

/* La vista previa de la pestaña Party: pinta lo que le dan, sin conectarse ni
   guardar sesión. Sin testigo, nada de lo que haga llega a la partida. */
export function showDoc(doc) {
  store.session = store.session || { role: "screen", token: "", name: "" };
  store.doc = doc;
  store.online = true;
  emit("state", doc);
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

const post = (url, body, extra) => request(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), ...extra });
const must = ({ ok, status, data }, otherwise = "No se pudo completar") => {
  if (!ok) throw Object.assign(new Error(data.error || otherwise), { status });
  return data;
};
const call = async (url, body, extra) => must(await (body ? post(url, body, extra) : request(url, { cache: "no-store", ...extra })));
const http = {
  hello: () => call("api/hello"),
  join: async body => must(await post("api/join", body, { what: "No se ha podido entrar en la partida." }), "No se pudo entrar"),
  /* { ok, playable, campaign }, o null si el servidor no contesta. «ok» a
     false: ya no conoce esa sesión. «playable» a false: su campaña no está en
     directo. */
  ping(token) {
    const ask = () => request("api/ping?token=" + encodeURIComponent(token), { cache: "no-store", limit: 6000 })
      .then(({ data }) => data && typeof data.ok === "boolean" ? data : null, () => null);
    /* Tras un corte el navegador reutiliza conexiones que ya están muertas, y
       cada una se come la espera entera: se insiste sin aguardar a la anterior */
    return new Promise(done => {
      let going = 0, tries = 0, timer = null;
      const one = () => {
        going++;
        if (++tries < 4) timer = setTimeout(one, 1500);
        ask().then(a => { going--; if (a || !going) { clearTimeout(timer); done(a); } });
      };
      one();
    });
  },
  stream(token, on, slow) {
    /* Por POST, no en la URL: cientos de versiones reventaban el límite de cabeceras. */
    let shut = null, closed = false;
    /* hs ata el anuncio a esta conexión, no a otra pestaña de la sesión. */
    const hs = Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    const { error, ...events } = on;
    const open = knownInUrl => {
      if (closed) return;
      shut = listen("api/stream?token=" + encodeURIComponent(token) + "&sync=2&log=1&hs=" + hs + (knownInUrl ? "&slow=" + encodeURIComponent(knownInUrl) : ""),
        events, () => { if (!closed) error(); });
    };
    const entries = Object.entries(slow || {});
    if (!entries.length) open("");
    else post("api/sync-known", { token, slow, hs }, { limit: 5000 }).then(({ ok }) => {
      if (ok) return open("");
      const known = entries.map(([k, v]) => encodeURIComponent(k) + ":" + encodeURIComponent(v)).join(",");
      open(known.length <= 6000 ? known : "");
    }, () => open(""));
    const close = () => { closed = true; if (shut) shut(); };
    close.stale = () => !!shut && shut.stale();
    return close;
  },
  ops: (token, ops, batch) => post("api/op", { token, ops, batch }, { limit: 8000 + JSON.stringify(ops).length / 25 }),
  async image(token, blob) {
    const what = /^image/.test(blob.type || "image") ? "No se ha subido la imagen." : "No se ha subido el archivo.";
    const sent = await request("api/image?token=" + encodeURIComponent(token), { method: "POST", headers: { "Content-Type": blob.type || "image/webp" }, body: blob, what });
    return must(sent, "No se pudo subir la imagen").imageId;
  },
  wallData: async token => must(await request("api/wallmodel?token=" + encodeURIComponent(token), { limit: 60000 }), "No se pudo leer lo aprendido"),
  async saveWallData(token, fields) {
    must(await post("api/wallmodel", { token, ...fields }), "No se pudo guardar lo aprendido");
    return true;
  },
  rtc: async (token, to, data) => (await post("api/rtc", { token, to, data })).ok,
  leave() {},
  /* ---------- Launcher ---------- */
  launcher: key => call("api/launcher?key=" + encodeURIComponent(key || "")),
  launcherStream({ key, token }, on) {
    let shut = null, closed = false, timer = null, up = false;
    const open = () => {
      clearTimeout(timer);
      timer = null;
      shut = listen(`api/launcher/stream?key=${encodeURIComponent(key || "")}&token=${encodeURIComponent(token || "")}`,
        { lobby: info => { up = true; on.lobby(info); }, relevo: () => on.relay && on.relay() },
        () => {
          if (closed) return;
          up = false;
          timer = setTimeout(open, 1500);
          /* El flujo no dice por qué se ha cortado; una petición suelta, sí */
          http.ping("").then(() => { if (!closed && !up && on.lost) on.lost(); });
        });
    };
    open();
    const unwake = onWake(() => { if (timer || shut.stale()) { shut(); open(); } });
    return () => { closed = true; unwake(); clearTimeout(timer); shut(); };
  },
  dmLogin: pin => call("api/launcher/dm", { pin }),
  dmLogout: key => call("api/launcher/dm", { key, leave: true }),
  command: (key, body) => call("api/launcher/op", { ...body, key }),
  update: (key, body) => call("api/launcher/update", { ...body, key }),
  tunnel: (key, action, extra) => call("api/launcher/tunnel", { ...extra, key, action }),
  uninstall: (key, body) => call("api/launcher/uninstall", { ...body, key }, null, { what: "Mesa no se ha desinstalado." }),
  /* Una campaña entera puede pesar cientos de megas: sin límite de tiempo */
  exportGame: (key, { id, what = "todo", map = "" }) => call(`api/launcher/export?key=${encodeURIComponent(key)}&id=${encodeURIComponent(id)}&what=${what}&map=${encodeURIComponent(map)}`, null, { limit: 0 }),
  importGame: async (key, text, into = "") => must(await request(`api/launcher/import?key=${encodeURIComponent(key)}&into=${encodeURIComponent(into)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: text, limit: 0 })),
  release: token => call("api/leave", { token })
};

let transportP = null;
const transport = () => transportP || (transportP = DEMO ? import("./local.js").then(m => m.localTransport()).catch(e => { transportP = null; throw e; }) : Promise.resolve(http));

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
  uninstall: async (body = {}) => (await transport()).uninstall(dmKey(), body),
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
let again = null;          // el próximo intento de volver
let asking = false;
let waking = null;
let slowCache = null;
let slowVersions = {};
let slowToken = null;
/* El registro que ya tiene este aparato: el servidor solo manda lo nuevo */
let logCache = [];
let serverVersion = "";

export async function connect() {
  if (!store.session) return;
  waking = waking || onWake(awaken);
  const t = await transport();
  if (closeStream) closeStream();
  if (slowToken !== store.session.token) { slowToken = store.session.token; slowCache = null; slowVersions = {}; }
  closeStream = t.stream(store.session.token, {
    state(payload) {
      retry = 0;
      const back = !store.online;
      store.online = true;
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
      if (back) { emit("status", true); kick(); }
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
    async version({ version }) {
      if (serverVersion && serverVersion !== version) {
        /* Antes, lo que se quedó sin mandar mientras se reiniciaba */
        for (let i = 0; i < 50 && (batch || queue.length); i++) await new Promise(r => setTimeout(r, 100));
        location.reload();
        return;
      }
      serverVersion = version;
    },
    error: dropped
  }, slowVersions);
}

/* Se ha perdido el flujo: se avisa y se vuelve a intentar, cada vez más
   espaciado, hasta que se consiga */
function dropped() {
  store.online = false;
  aimed.clear();
  retry = Math.min(retry + 1, 8);
  if (retry >= 3) { slowVersions = {}; slowCache = null; }
  clearTimeout(again);
  again = setTimeout(reconnect, Math.min(4000, 400 * retry));
  emit("status", false);
}
export async function reconnect() {
  if (asking || !store.session) return;
  clearTimeout(again);
  again = null;
  asking = true;
  const alive = await (await transport()).ping(store.session.token);
  asking = false;
  if (!store.session) return;
  if (!alive) { if (closeStream) closeStream(); return dropped(); }
  // Si el servidor se reinició, el testigo ya no vale y hay que volver a entrar
  if (!alive.ok) {
    forgetSession();
    return goHome("Tu sesión ha terminado: el DM te ha sacado de la mesa o la partida ha empezado de cero.");
  }
  if (!alive.playable) return goHome(store.session.role === "screen" ? "" : "El DM ha terminado la sesión.");
  connect();
}
/* Al volver no se espera al siguiente intento, ni se da por buena una
   conexión que lleva callada demasiado */
const awaken = () => { if (again || (closeStream && closeStream.stale && closeStream.stale())) reconnect(); };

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
   lote va de camino espera y sale junto en el siguiente. Si no se sabe si ha
   llegado, se repite con el mismo número: el servidor no lo aplica dos veces. */
let batch = null;          // { id, ops, at, tries }
let sending = false;
const kick = () => {
  if (flushing || sending || !(batch || queue.length)) return;
  flushing = true;
  queueMicrotask(flush);
};

/* Lo que pone un valor o lleva trabajo (una ficha, un plano, unos muros) se
   guarda para la vuelta. Lo demás no: quien ve que no pasa nada pulsa cinco
   veces, y al volver serían cinco golpes o cinco turnos. */
const LATE_OK = new Set(["char.patch", "session.patch", "map.patch", "token.move", "token.moveMany", "portrait.set", "face.set",
  "library.set", "library.remove", "spellLib.set", "spellLib.remove", "bestiary.set", "sound.set", "pin.set", "portal.set", "request.set",
  "char.add", "map.add", "map.cells", "map.edges", "map.layer", "wall.add", "wall.cut", "wall.remove", "wall.door",
  "drawing.add", "drawing.remove", "shape.add", "shape.remove", "chat"]);
const QUIET = new Set(["aim.set", "ping", "voice.set"]);
const LATE = 60000;
let told = 0;
function tellOnce(text) {
  if (Date.now() - told < 4000) return;
  told = Date.now();
  toast(text, "bad");
}

export function op(type, extra = {}) {
  let o = { type, ...extra };
  if (guard) { o = guard(o); if (!o) return false; }
  if (!store.online && store.doc) {
    if (!LATE_OK.has(o.type)) {
      if (!QUIET.has(o.type)) tellOnce("Sin conexión: eso no se ha hecho. Repítelo cuando vuelva.");
      return false;
    }
    tellOnce("Sin conexión: el cambio se guardará cuando vuelva. No cierres Mesa.");
  }
  queue.push(o);
  kick();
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
  flushing = false;
  if (sending || !store.session || (!store.online && store.doc)) return;
  if (batch && Date.now() - batch.at > LATE) {
    const kept = batch.ops.filter(o => LATE_OK.has(o.type));
    if (kept.length < batch.ops.length && batch.ops.some(o => !QUIET.has(o.type))) toast("Lo último que hiciste antes del corte no llegó a guardarse.", "bad");
    batch = kept.length ? { ...batch, ops: kept, at: Date.now() } : null;
  }
  if (!batch) {
    if (!queue.length) return;
    batch = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 10), ops: queue, at: Date.now(), tries: 0 };
    queue = [];
  }
  sending = true;
  try {
    const { status, data } = await (await transport()).ops(store.session.token, batch.ops, batch.id);
    batch = null;
    if (status === 401) { forgetSession(); goHome(""); return; }
    if (status >= 400) toast(data.error || "No se pudo aplicar el cambio", "bad");
  } catch (err) {
    if (err.lost && ++batch.tries < 6) {
      /* Si de verdad no hay conexión, se nota ya; si la hay, se repite */
      await reconnect();
      setTimeout(kick, 1500);
      return;
    }
    batch = null;
    toast(err.message, "bad");
  } finally { sending = false; }
  kick();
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
