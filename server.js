/* Mesa · servidor de partida
   Node 18+, sin dependencias. Sirve la aplicación, guarda el estado en disco
   y mantiene al día a todos los dispositivos conectados.

   node server.js [--port 8080] [--pin 123456] [--data ./data] [--fotos ./fotos] [--cert cert.pem --key key.pem] [--internet] [--sin-novedades]

   Con --internet (o MESA_INTERNET=1) abre además un túnel de Cloudflare: una
   dirección https pública que sirve desde cualquier sitio, sin VPN y sin
   tocar el router. Necesita el programa «cloudflared» instalado o junto a
   este archivo.

   También se puede abrir y cerrar desde el launcher, sin reiniciar.

   Con --sin-novedades (o MESA_SIN_NOVEDADES=1) no pregunta a GitHub si hay
   una versión nueva: Mesa no sale a internet para nada.

   Con --cert y --key (o MESA_CERT y MESA_KEY) sirve por HTTPS, que es lo que
   necesitan los móviles para instalar Mesa como aplicación.
*/
"use strict";

import { createServer } from "node:http";
import { createServer as createSecureServer } from "node:https";
import { readFile, writeFile, mkdir, rename, access, stat } from "node:fs/promises";
import { existsSync, createReadStream, statSync, readFileSync, readdirSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { gzip, brotliCompress, constants as zlibConstants } from "node:zlib";
import { promisify } from "node:util";
import { networkInterfaces } from "node:os";
import { spawn } from "node:child_process";
import { promises as dns } from "node:dns";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { migrate, setBaseFaces } from "./public/js/schema.js";
import { CATALOG } from "./public/js/catalog.js";
import { nameIndex, matchName } from "./public/js/nombres.js";
import "./public/js/spells.js";   // antes de migrar: los conjuros escritos a mano se buscan ahí
import { createCampaigns } from "./public/js/campanas.js";
import { createUpdater } from "./servidor/actualizador.js";
import { createRelay, isRelay } from "./servidor/relevo.js";
import { addressReady } from "./servidor/tunel.js";
import { folderId } from "./servidor/ventana.js";
import { fixedReady, KEY_REFUSED, keyRefused, LOCAL_PORT, mergeFixed, readFixed, refusedTwice, whyNot, writeFixed } from "./servidor/direccion.js";
import { packGame, unpackGame } from "./public/js/paquete.js";
import { clientKey, loopback } from "./servidor/quien.js";
import { launch, plan } from "./servidor/desinstalar.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(HERE, "public");

/* ---------- Argumentos ---------- */
const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.indexOf("--" + name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
};
const PORT = Number(process.env.PORT || arg("port", 8080));
const DATA = path.resolve(HERE, arg("data", "data"));
const IMAGES = path.join(DATA, "images");
const STATE_FILE = path.join(DATA, "mesa.json");             // la partida única de antes de las campañas: solo se lee
const INDEX_FILE = path.join(DATA, "campanas.json");         // qué campañas hay, cuál está en directo y el código del DM
const GAMES = path.join(DATA, "campanas");                   // una carpeta por campaña
const TRASH = path.join(DATA, "papelera");
const CERT = process.env.MESA_CERT || arg("cert", "");
const KEY = process.env.MESA_KEY || arg("key", "");
/* La aplicación de escritorio arranca este servidor como hijo suyo y le habla
   por el canal de Node (escritorio/principal.js) */
/* Abierta desde el icono, sin instalar: el pase con el que entra su ventana */
const WINDOW_PASS = process.env.MESA_VENTANA || "";
let windowQuit = false;
const IN_APP = process.env.MESA_APP === "1" && typeof process.send === "function";
const INTERNET = argv.includes("--internet") || process.env.MESA_INTERNET === "1";
const QUIET_NEWS = argv.includes("--sin-novedades") || process.env.MESA_SIN_NOVEDADES === "1";
const APP_VERSION = JSON.parse(readFileSync(path.join(HERE, "package.json"), "utf8")).version;
/* Fotos de serie de las criaturas: una carpeta con una imagen por criatura,
   con su nombre («Goblin.png», «Dragón rojo adulto.jpg»). No se sube a git:
   cada DM pone las suyas. */
const FOTOS = path.resolve(HERE, process.env.MESA_FOTOS || arg("fotos", "fotos"));
const FACE_EXT = /\.(png|jpe?g|webp|gif)$/i;

/* Qué foto lleva cada criatura. Se mira de nuevo solo si ha cambiado la
   carpeta, así que basta con soltar fotos y recargar sin reindexar en cada
   petición. */
const catalogIndex = nameIndex(CATALOG);
let faces = { fotos: {}, sinCriatura: [] }, facesMtime = -1;
function scanFaces() {
  let mtime = -2;
  try { mtime = statSync(FOTOS).mtimeMs; } catch { /* sin carpeta: iconos */ }
  if (mtime === facesMtime) return faces;
  facesMtime = mtime;
  const fotos = {}, sinCriatura = [];
  let files = [];
  if (mtime >= 0) {
    try { files = readdirSync(FOTOS).filter(f => FACE_EXT.test(f) && !f.startsWith(".")); } catch { /* sin carpeta */ }
  }
  for (const f of files.sort()) {
    const b = matchName(f, catalogIndex);
    if (b && !fotos[b.id]) fotos[b.id] = f; else if (!b) sinCriatura.push(f);
  }
  faces = { fotos, sinCriatura };
  setBaseFaces(fotos);
  return faces;
}
scanFaces();

/* ---------- Estado ----------
   Las reglas viven en public/js/engine.js y las campañas en
   public/js/campanas.js; aquí solo hay red y disco. */
const rid = n => randomBytes(n).toString("hex");
const gameFile = id => path.join(GAMES, id, "mesa.json");
const readJSON = async file => {
  let raw;
  try { raw = await readFile(file, "utf8"); } catch (e) { if (e.code === "ENOENT") return null; throw e; }
  return JSON.parse(raw);
};
/* Primero a un temporal y luego se le cambia el nombre: si se va la luz a
   mitad, el archivo bueno sigue entero */
async function writeSafe(file, text) {
  await mkdir(path.dirname(file), { recursive: true });
  /* Un temporal propio por escritura: dos guardados a la vez no se pisan */
  const tmp = file + "." + rid(4) + ".tmp";
  await writeFile(tmp, text, "utf8");
  await rename(tmp, file);
}
const exists = f => access(f).then(() => true, () => false);
const storage = {
  readIndex: () => readJSON(INDEX_FILE),
  writeIndex: index => writeSafe(INDEX_FILE, JSON.stringify(index, null, 1)),
  readGame: id => readJSON(gameFile(id)),
  writeGame: (id, data) => writeSafe(gameFile(id), JSON.stringify(data, null, 1)),
  readLegacy: () => readJSON(STATE_FILE).catch(() => null),
  async dropGame(id) {
    await mkdir(TRASH, { recursive: true });
    if (await exists(path.join(GAMES, id))) await rename(path.join(GAMES, id), path.join(TRASH, id));
  },
  async undropGame(id) {
    if (await exists(path.join(TRASH, id))) await rename(path.join(TRASH, id), path.join(GAMES, id));
  }
};
const table = createCampaigns({
  rid, storage, absorbImages: d => absorbLegacyImages(d),
  pin: process.env.MESA_PIN || arg("pin", "") || String(randomBytes(4).readUInt32BE() % 900000 + 100000),
  onPresence: game => broadcastPresence(game),
  /* Al expulsar a alguien se le corta el flujo: su aparato vuelve a la entrada */
  onKick: (game, client) => { if (client.res) { try { client.res.end(); } catch {} client.res = null; } },
  /* La sesión se ha terminado o el DM ha abierto otra campaña: se avisa y se corta */
  onClose: (game, client, why) => {
    send(client, "closed", { why });
    if (client.res) { try { client.res.end(); } catch {} client.res = null; }
    game.engine.setOnline(client, false);
  },
  onLobby: () => lobbySoon()
});

const MAX_BODY = 24 * 1024 * 1024;   // 24 MB: cabe un plano grande
const IMG_TYPES = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" };
/* Sonido ambiente: se guarda y se sirve igual que las imágenes */
const AUDIO_TYPES = { "audio/mpeg": "mp3", "audio/mp3": "mp3", "audio/ogg": "ogg", "audio/wav": "wav", "audio/x-wav": "wav",
  "audio/wave": "wav", "audio/webm": "webm", "audio/mp4": "m4a", "audio/x-m4a": "m4a", "audio/aac": "aac", "audio/flac": "flac" };
/* Documentos de la biblioteca del DM: un manual en PDF pesa mucho más que un plano */
const DOC_TYPES = { "application/pdf": "pdf", "text/plain": "txt", "text/markdown": "md", "application/json": "json" };
const MAX_DOC = 160 * 1024 * 1024;
const MAX_PACK = 420 * 1024 * 1024;   // una campaña entera con sus planos, retratos y libros
const UPLOAD_TYPES = { ...IMG_TYPES, ...AUDIO_TYPES, ...DOC_TYPES };

async function boot() {
  await mkdir(IMAGES, { recursive: true });
  await table.boot();
  await table.saveAll();
}

/* ---------- Difusión ---------- */
/* Las operaciones que llegan juntas se reparten de una vez, como mucho 50 ms
   después de la primera. El temporizador no se reinicia con cada una: con
   operaciones seguidas, los demás aparatos siguen viendo los cambios. */
function push(game) {
  table.save(game);
  if (game.pushTimer) return;
  game.pushTimer = setTimeout(() => {
    game.pushTimer = null;
    const engine = game.engine, rev = engine.advance();
    for (const c of engine.clients.values()) {
      if (!c.res || c.res.writableEnded) continue;
      if (c.syncProto !== 2) {
        send(c, "state", { rev, doc: engine.snapshot(c) });
        continue;
      }
      const payload = engine.syncFor(c, c.slowKnown || {});
      c.slowKnown = payload.allSlowVersions || payload.slowVersions;
      send(c, "state", payload);
    }
  }, 50);
}
/* Un evento y no un comentario: el navegador esconde los comentarios, y sin
   ellos una página no sabe que su conexión ha muerto (public/js/conexion.js) */
const beat = res => setInterval(() => { try { res.write("event: latido\ndata: {}\n\n"); } catch {} }, 10000);
function send(client, event, payload) {
  if (!client.res || client.res.writableEnded) return;
  try {
    client.res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
  } catch { /* se limpia al cerrarse */ }
}
function broadcastPresence(game) {
  const msg = `event: presence\ndata: ${JSON.stringify(game.engine.presence())}\n\n`;
  for (const c of game.engine.clients.values()) {
    if (!c.res || c.res.writableEnded) continue;
    try { c.res.write(msg); } catch { /* se limpia al cerrarse */ }
  }
}

/* ---------- El launcher en directo ----------
   Quien está en el launcher ve al momento qué campaña empieza, quién ha
   cogido cada personaje y, si es el DM, cómo va una actualización. */
/* Páginas abiertas en este mismo ordenador, para saber si la ventana sigue ahí */
const herePages = new Set();
const seeHere = (req, res) => { if (!fromHere(req)) return; herePages.add(res); res.on("close", () => herePages.delete(res)); };
const watchers = new Set();     // { res, key, token, last }
let lobbyTimer = null;
function lobbySoon() {
  if (lobbyTimer) return;
  lobbyTimer = setTimeout(() => {
    lobbyTimer = null;
    /* El mismo contenido base sirve para todos los testigos de la tanda */
    const shared = { dm: null, pub: null };
    for (const w of watchers) lobbyTo(w, shared);
    tellGames();
  }, 120);
}
function lobbyBase(key, dm) {
  const out = { ...table.lobby(key), version: APP_VERSION, addresses: lanAddresses(), publicUrl, tunnel: { ...tunnel, fixed: !!fixed } };
  if (dm) { out.fixed = fixed ? { host: fixed.host, auto: fixed.auto } : null; out.update = updater.view(); out.pin = table.pin; }
  return out;
}
function lobbyPayload(key, shared) {
  const dm = table.isDM(key);
  if (!shared) return lobbyBase(key, dm);
  const slot = dm ? "dm" : "pub";
  if (!shared[slot]) shared[slot] = lobbyBase(key, dm);
  return shared[slot];
}
function lobbyTo(w, shared) {
  const mine = table.find(w.token);
  const text = JSON.stringify({ ...lobbyPayload(w.key, shared), me: mine ? { campaign: mine.game.meta.id, charId: mine.client.charId } : null });
  if (text === w.last || w.res.writableEnded) return;
  w.last = text;
  try { w.res.write(`event: lobby\ndata: ${text}\n\n`); } catch { /* se limpia al cerrarse */ }
}
/* Y dentro de cada partida, el DM sabe si está en directo o preparando */
function tellGames() {
  for (const game of table.games.values()) {
    const info = JSON.stringify({ id: game.meta.id, live: table.isLive(game), web: publicUrl });
    for (const c of game.engine.clients.values()) {
      if (c.role !== "dm" || !c.res || c.gameInfo === info) continue;
      c.gameInfo = info;
      send(c, "game", JSON.parse(info));
    }
  }
}

/* Las copias de la versión anterior llevaban los planos y los retratos dentro
   del propio archivo, en base64. Al entrar se sacan a la carpeta de imágenes:
   así el estado que viaja por la red se queda en unas pocas decenas de KB. */
async function absorbLegacyImages(d) {
  const save = async dataURL => {
    const [head, b64] = String(dataURL).split(",");
    const mime = (head.match(/data:([^;]+)/) || [])[1];
    const id = randomBytes(8).toString("hex") + "." + (IMG_TYPES[mime] || "png");
    await writeFile(path.join(IMAGES, id), Buffer.from(b64 || "", "base64"));
    return id;
  };
  for (const m of d.maps) {
    if (typeof m.image === "string" && m.image.startsWith("data:") && !m.imageId) m.imageId = await save(m.image);
    delete m.image;
  }
  for (const c of d.chars) {
    if (typeof c.avatar === "string" && c.avatar.startsWith("data:") && !c.avatarId) c.avatarId = await save(c.avatar);
    delete c.avatar;
  }
  return d;
}

/* ---------- HTTP ---------- */
const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp",
  ".svg": "image/svg+xml", ".ico": "image/x-icon", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json",
  ".mjs": "text/javascript; charset=utf-8", ".pdf": "application/pdf", ".txt": "text/plain; charset=utf-8", ".md": "text/markdown; charset=utf-8",
  ".gif": "image/gif", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".webm": "audio/webm", ".m4a": "audio/mp4", ".aac": "audio/aac", ".flac": "audio/flac"
};

const json = (res, code, obj) => {
  const body = JSON.stringify(obj);
  res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(body);
};

function readBody(req, limit = MAX_BODY) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0, done = false;
    const fail = err => {
      if (done) return;
      done = true;
      chunks.length = 0;
      reject(err);
    };
    req.on("data", d => {
      if (done) return;
      size += d.length;
      if (size > limit) {
        /* Sin destruir la conexión: se drena y el cliente recibe un 413 legible. */
        const err = new Error("Archivo demasiado grande");
        err.status = 413;
        fail(err);
        return;
      }
      chunks.push(d);
    });
    req.on("end", () => { if (!done) { done = true; resolve(Buffer.concat(chunks)); } });
    req.on("aborted", () => fail(Object.assign(new Error("Petición interrumpida"), { status: 400 })));
    req.on("close", () => { if (!req.complete) fail(Object.assign(new Error("Petición interrumpida"), { status: 400 })); });
    req.on("error", fail);
  });
}
/* Las rutas que reciben un objeto esperan un objeto: un `null`, una lista o
   un número no pueden tumbar el manejador con un TypeError. */
async function readJSONBody(req, limit = MAX_BODY) {
  const raw = await readBody(req, limit);
  let body;
  try { body = JSON.parse(raw.toString() || "{}"); }
  catch { throw Object.assign(new Error("Petición no válida"), { status: 400 }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw Object.assign(new Error("Petición no válida"), { status: 400 });
  }
  return body;
}

/* La aplicación se pide entera cada vez que alguien entra o recarga. Con
   ETag, el navegador pregunta «¿ha cambiado?» y el servidor contesta 304 sin
   mandar nada; y lo que sí viaja, va comprimido (unos 360 KB de código se
   quedan en menos de 100). Se guarda comprimido en memoria mientras el
   archivo no cambie. */
/* Con dominio propio, Cloudflare guardaría estos archivos y podría dar los
   viejos después de actualizar Mesa: se le pide que no lo haga. */
const FRESH = { "Cache-Control": "no-cache", "Cloudflare-CDN-Cache-Control": "no-store" };
const COMPRESSIBLE = new Set([".html", ".js", ".mjs", ".css", ".json", ".svg", ".webmanifest", ".txt", ".md"]);
const gzipAsync = promisify(gzip);
const brotliAsync = promisify(brotliCompress);
const COMPRESS_CACHE_MAX = 24 * 1024 * 1024;
const compressCache = new Map();      // (archivo, etag, codificación) -> { file, enc, buf }
const compressJobs = new Map();       // la misma clave -> promesa en curso
let compressCacheBytes = 0;

function cacheCompressed(file, enc, key, buf) {
  for (const [k, v] of compressCache) {
    if (k !== key && v.file === file && v.enc === enc) {
      compressCache.delete(k);
      compressCacheBytes -= v.buf.length;
    }
  }
  if (compressCache.has(key)) {
    compressCacheBytes -= compressCache.get(key).buf.length;
    compressCache.delete(key);
  }
  if (buf.length > COMPRESS_CACHE_MAX) return;
  compressCache.set(key, { file, enc, buf });
  compressCacheBytes += buf.length;
  while (compressCacheBytes > COMPRESS_CACHE_MAX && compressCache.size) {
    const [oldKey, old] = compressCache.entries().next().value;
    compressCache.delete(oldKey);
    compressCacheBytes -= old.buf.length;
  }
}
function compressedStatic(file, etag, enc) {
  const key = `${file}\0${etag}\0${enc}`;
  const hit = compressCache.get(key);
  if (hit) {
    compressCache.delete(key);
    compressCache.set(key, hit);      // lo recién usado se queda
    return Promise.resolve(hit.buf);
  }
  let job = compressJobs.get(key);
  if (!job) {
    job = readFile(file)
      .then(buf => enc === "br"
        ? brotliAsync(buf, { params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 5 } })
        : gzipAsync(buf, { level: 6 }))
      .then(buf => { cacheCompressed(file, enc, key, buf); return buf; })
      .finally(() => { compressJobs.delete(key); });
    compressJobs.set(key, job);
  }
  return job;
}

const staticMiss = e => ["ENOENT", "ENOTDIR", "ENAMETOOLONG", "ERR_INVALID_ARG_VALUE"].includes(e.code);

async function serveStatic(req, res, file) {
  let st;
  try { st = await stat(file); }
  catch (e) {
    if (staticMiss(e)) { res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }); return res.end("No está aquí"); }
    throw e;
  }
  if (!st.isFile()) { res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }); return res.end("No está aquí"); }
  const ext = path.extname(file);
  const etag = `"${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`;
  const headers = {
    "Content-Type": MIME[ext] || "application/octet-stream",
    ...FRESH,
    ETag: etag,
    Vary: "Accept-Encoding"
  };
  if (path.basename(file) === "sw.js") headers["Service-Worker-Allowed"] = "/";
  if (req.headers["if-none-match"] === etag) { res.writeHead(304, headers); return res.end(); }

  const ae = String(req.headers["accept-encoding"] || "");
  const enc = COMPRESSIBLE.has(ext) ? (encodingAllowed(ae, "br") ? "br" : encodingAllowed(ae, "gzip") ? "gzip" : "") : "";
  if (enc) {
    let body;
    try { body = await compressedStatic(file, etag, enc); }
    catch (e) {
      if (staticMiss(e)) { res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }); return res.end("No está aquí"); }
      throw e;
    }
    res.writeHead(200, { ...headers, "Content-Encoding": enc, "Content-Length": body.length });
    return res.end(req.method === "HEAD" ? undefined : body);
  }
  res.writeHead(200, { ...headers, "Content-Length": st.size });
  if (req.method === "HEAD") return res.end();
  sendFile(res, file);
}
/* Negociación mínima de Accept-Encoding: respeta q=0 aunque venga con pesos */
function encodingAllowed(header, name) {
  let allowed = false;
  for (const part of header.split(",")) {
    const [token, ...params] = part.trim().toLowerCase().split(";");
    if (token !== name) continue;
    let q = 1;
    for (const param of params) {
      const [k, v = ""] = param.split("=");
      if (k.trim() === "q") {
        const n = Number(v.trim());
        if (Number.isFinite(n)) q = n;
      }
    }
    allowed = q > 0;
  }
  return allowed;
}
/* Un archivo que no se puede leer (borrado, o cogido por el antivirus) corta
   esa descarga, no Mesa entera */
const sendFile = (res, file) => createReadStream(file).on("error", () => res.destroy()).pipe(res);

/* La sesión de un testigo, esté en la campaña que esté */
const clientOf = token => (table.find(token) || {}).client;

/* Quién llama, para contar intentos fallidos. Detrás del túnel todo llega
   desde este mismo ordenador, así que se usa la cabecera que pone Cloudflare,
   pero solo si quien conecta es este ordenador: en la red local cualquiera
   puede inventarse esa cabecera y saltarse la espera cambiando de valor. */
const pinFails = new Map();
const PIN_WAIT = "Demasiados intentos con el código del DM. Espera unos minutos.";
const pinBlocked = who => { const t = pinFails.get(who); return !!t && t.n >= 5 && Date.now() - t.since < 10 * 60 * 1000; };
function pinFailed(who) {
  const old = pinFails.get(who);
  const t = old && Date.now() - old.since < 10 * 60 * 1000 ? old : { n: 0, since: Date.now() };
  t.n++;
  pinFails.set(who, t);
  if (pinFails.size > 512) for (const [k, v] of pinFails) if (Date.now() - v.since >= 10 * 60 * 1000) pinFails.delete(k);
}
/* ¿Se pide desde este mismo ordenador? Lo que entra por el túnel también llega
   de 127.0.0.1, pero trae las cabeceras de Cloudflare y otro nombre. */
function fromHere(req) {
  const h = req.headers;
  return loopback(req) && !h["cf-connecting-ip"] && !h["cf-ray"] && !h["x-forwarded-for"]
    && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(String(h.host || ""));
}

function creatorArt() {
  const out = {};
  const root = path.join(PUBLIC, "art", "creador", "fotos");
  for (const kind of ["clase", "especie", "trasfondo"]) {
    const dir = path.join(root, kind);
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir)) {
      const m = /^([a-z0-9_-]+)\.(webp|jpe?g|png|avif)$/i.exec(f);
      if (m && !out[`${kind}/${m[1]}`]) out[`${kind}/${m[1]}`] = `art/creador/fotos/${kind}/${f}`;
    }
  }
  return out;
}

const handler = async (req, res) => {
  try {
    /* Un Host o una URL mal formados no pueden tumbar el proceso */
    const url = new URL(req.url, "http://" + String(req.headers.host || "localhost"));
    const p = url.pathname;
    res.setHeader("X-Content-Type-Options", "nosniff");
    /* Con las direcciones de red del DM: «localhost» no le sirve a nadie más */
    if (p === "/api/hello") {
      res.setHeader("X-Mesa", MESA_ID);
      if (fromHere(req)) res.setHeader("X-Mesa-Carpeta", folderId(DATA));
      const game = table.live() || [...table.games.values()].find(g => !g.meta.hidden);
      return json(res, 200, { ...(game ? game.engine.hello() : { title: "Mesa", players: [], locked: false }), ...lobbyPayload(""), version: APP_VERSION });
    }

    /* ---------- Launcher ---------- */
    if (p === "/api/launcher" && req.method === "GET") return json(res, 200, lobbyPayload(url.searchParams.get("key") || ""));

    if (p === "/api/launcher/stream") {
      res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" });
      res.write(": mesa\n\n");
      const w = { res, key: url.searchParams.get("key") || "", token: url.searchParams.get("token") || "", last: "" };
      watchers.add(w);
      seeHere(req, res);
      /* Con personaje elegido, el puesto queda guardado mientras siga aquí */
      const mine = table.find(w.token);
      if (mine && mine.client.role === "player") table.setWaiting(mine.client, true);
      lobbyTo(w);
      if (table.isDM(w.key)) updater.check().catch(() => {});
      const ping = beat(res);
      req.on("close", () => {
        clearInterval(ping);
        watchers.delete(w);
        if (mine) table.setWaiting(mine.client, false);
      });
      return;
    }

    /* El DM se identifica una vez y el launcher guarda su llave */
    if (p === "/api/launcher/dm" && req.method === "POST") {
      const body = await readJSONBody(req, 8192);
      if (body.key) { if (body.leave) table.logoutDM(body.key); return json(res, 200, { ok: table.isDM(body.key) }); }
      const who = clientKey(req);
      if (pinBlocked(who)) return json(res, 429, { error: PIN_WAIT });
      const key = table.loginDM(body.pin);
      if (!key) { pinFailed(who); return json(res, 403, { error: "El código del DM no coincide" }); }
      pinFails.delete(who);
      return json(res, 200, { key });
    }

    /* La ventana que abre el icono (servidor/ventana.js). El pase cambia en cada
       arranque y solo vale en este ordenador. */
    if (p === "/api/launcher/ventana" && req.method === "POST") {
      const body = await readJSONBody(req, 8192);
      if (!WINDOW_PASS || body.pass !== WINDOW_PASS || !fromHere(req)) return json(res, 403, { error: "Solo desde la ventana de Mesa" });
      if (body.action === "codigo") return json(res, 200, { pin: table.pin });
      if (body.action === "cerrar") windowQuit = true;
      const open = { partidas: DATA, fotos: FOTOS, registro: process.env.MESA_REGISTRO }[body.action];
      if (open) {
        if (body.action === "fotos") await mkdir(open, { recursive: true });
        const [bin, args] = process.platform !== "win32" ? ["xdg-open", [open]] : body.action === "registro" ? ["notepad.exe", [open]] : ["explorer.exe", [open]];
        const child = spawn(bin, args, { detached: true, stdio: "ignore" });
        child.on("error", () => {});
        child.unref();
      }
      const live = table.live();
      return json(res, 200, { ok: true, here: herePages.size, players: live ? [...live.engine.clients.values()].filter(c => c.role !== "dm" && c.online).length : 0, quit: windowQuit });
    }

    if (p === "/api/launcher/op" && req.method === "POST") {
      const body = await readJSONBody(req, 64 * 1024);
      const out = await table.command(body.key, body);
      if (out.error) return json(res, out.status || 400, { error: out.error });
      if (out.titled) push(table.games.get(out.id));
      return json(res, 200, { ok: true, ...out });
    }

    /* Llevarse una campaña entera (con sus mapas y retratos) y traerla */
    if (p === "/api/launcher/export" && req.method === "GET") {
      if (!table.isDM(url.searchParams.get("key"))) return json(res, 403, { error: "Solo el DM" });
      const game = table.games.get(url.searchParams.get("id") || "");
      if (!game) return json(res, 404, { error: "Esa campaña ya no existe" });
      const pack = await packGame({ doc: game.engine.doc, meta: game.meta, app: APP_VERSION, what: url.searchParams.get("what") || "todo", mapId: url.searchParams.get("map") || "",
        readImage: async id => { const f = path.join(IMAGES, path.basename(id)); return existsSync(f) ? { mime: MIME[path.extname(f)] || "application/octet-stream", b64: (await readFile(f)).toString("base64") } : null; } });
      return json(res, 200, pack);
    }
    if (p === "/api/launcher/import" && req.method === "POST") {
      if (!table.isDM(url.searchParams.get("key"))) return json(res, 403, { error: "Solo el DM" });
      let raw;
      try { raw = JSON.parse((await readBody(req, MAX_PACK)).toString("utf8")); }
      catch (e) { return json(res, e.status || 400, { error: e.status ? e.message : "Ese archivo no es una campaña de Mesa" }); }
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) return json(res, 400, { error: "Ese archivo no es una campaña de Mesa" });
      const got = await unpackGame(raw, { saveImage: async (id, mime, b64) => {
        const ext = UPLOAD_TYPES[mime];
        if (!ext) return "";
        /* La extensión la decide el tipo, no el archivo: un «.html» no entra */
        const name = /^[0-9a-f]{16}$/.test(id.split(".")[0]) && id.split(".")[1] === ext ? id : rid(8) + "." + ext;
        if (!existsSync(path.join(IMAGES, name))) await writeFile(path.join(IMAGES, name), Buffer.from(b64, "base64"));
        return name;
      } });
      if (got.error) return json(res, 400, { error: got.error });
      const out = await table.bring(got, url.searchParams.get("into") || "", absorbLegacyImages);
      if (out.error) return json(res, out.status || 400, { error: out.error });
      if (out.touched) push(table.games.get(out.id));
      return json(res, 200, { ok: true, ...out });
    }

    if (p === "/api/launcher/update" && req.method === "POST") {
      const body = await readJSONBody(req, 8192);
      if (!table.isDM(body.key)) return json(res, 403, { error: "Solo el DM" });
      if (body.action === "check") await updater.check(true);
      else if (body.action === "install") updater.install({ force: !!body.force }).catch(() => {});
      else if (body.action === "cancel") updater.cancel();
      else if (body.action === "seen") await updater.seen();
      return json(res, 200, { update: updater.view() });
    }

    /* Quitar Mesa de este ordenador. Sin «go» solo cuenta qué pasaría; las
       partidas se borran únicamente si se dice con todas las letras */
    if (p === "/api/launcher/uninstall" && req.method === "POST") {
      const body = await readJSONBody(req, 8192);
      if (!table.isDM(body.key)) return json(res, 403, { error: "Solo el DM" });
      if (!fromHere(req) || !IN_APP) return json(res, 403, { error: "Mesa se desinstala desde el ordenador donde está instalada" });
      if (process.platform !== "win32") return json(res, 400, { error: "Aquí Mesa es solo una carpeta: ciérrala y bórrala." });
      if (["downloading", "verifying", "installing", "restarting"].includes(updater.view().state)) return json(res, 409, { error: "Mesa se está actualizando. Espera a que termine." });
      const what = plan({ here: HERE, data: DATA, fotos: FOTOS, keep: body.games !== "borrar", program: process.versions.electron ? process.execPath : "" });
      if (what.error) return json(res, 409, { error: what.error });
      if (body.go) {
        await table.command(body.key, { type: "stop" });
        await table.saveAll();
        await launch(what);
        windowQuit = true;
      }
      return json(res, 200, { ok: true, folder: DATA, foreign: what.foreign });
    }

    /* Abrir o cerrar la dirección de internet sin reiniciar Mesa */
    if (p === "/api/launcher/tunnel" && req.method === "POST") {
      const body = await readJSONBody(req, 8192);
      if (!table.isDM(body.key)) return json(res, 403, { error: "Solo el DM" });
      if (secure) return json(res, 400, { error: "Mesa ya está en HTTPS con tu certificado: no hace falta el túnel" });
      const move = open => isRelay ? relay.ask({ what: "tunel", open }) : wantTunnel(open);      // el túnel es del guardián
      if (body.action === "save" || body.action === "forget") {
        /* La clave del dominio no debe cruzar la wifi sin cifrar */
        if (!fromHere(req)) return json(res, 403, { error: "La dirección fija se configura en el ordenador donde está abierta Mesa" });
        let next = null;
        if (body.action === "save") {
          const out = mergeFixed(fixed, body);
          if (out.error) return json(res, 400, { error: out.error });
          next = out.fixed;
        }
        await writeFixed(DATA, next);
        fixed = next;
        frontDoor();
        move(false);
        if (next && !oldGuard()) move(true);
        lobbySoon();
        return json(res, 200, { ok: true, restart: !!next && oldGuard() });
      }
      if (body.action === "open" && fixed && oldGuard()) return json(res, 409, { error: "Para usar la dirección fija, cierra Mesa y vuelve a abrirla" });
      move(body.action === "open");
      return json(res, 200, { ok: true });
    }

    if (p === "/api/leave" && req.method === "POST") {
      const body = await readJSONBody(req, 8192);
      return json(res, 200, { ok: table.leave(body.token) });
    }

    /* Las imágenes del creador que haya en public/art/creador/fotos/<clase|especie|trasfondo>/<id>.<webp|jpg|png>:
       la lista, para no pedir a ciegas las que no existen */
    if (p === "/api/creator-art") return json(res, 200, creatorArt());

    if (p === "/api/ping") {
      const who = table.find(url.searchParams.get("token") || "");
      return json(res, who ? 200 : 401, { ok: !!who, playable: !!who && table.canPlay(who.game, who.client), campaign: who ? who.game.meta.id : "" });
    }

    if (p === "/api/join" && req.method === "POST") {
      const body = await readJSONBody(req, 8192);
      /* Con la mesa abierta a internet, el código del DM no se puede probar
         a fuerza de intentos: cinco fallos y hay que esperar diez minutos. */
      const who = clientKey(req);
      if (body.role === "dm" && !table.isDM(body.dmKey) && pinBlocked(who)) return json(res, 429, { error: PIN_WAIT });
      const out = table.join(body);
      if (out.error) {
        if (out.status === 403 && body.role === "dm") pinFailed(who);
        return json(res, out.status || 403, { error: out.error });
      }
      if (body.role === "dm") pinFails.delete(who);
      out.client.res = null;
      return json(res, 200, { token: out.token, id: out.client.id, role: out.client.role, charId: out.client.charId, campaign: out.game.meta.id });
    }

    if (p === "/api/sync-known" && req.method === "POST") {
      const body = await readJSONBody(req, 1024 * 1024);
      const client = clientOf(body.token || "");
      if (!client) return json(res, 401, { error: "sesión caducada" });
      const known = {};
      if (body.slow && typeof body.slow === "object") {
        for (const [k, v] of Object.entries(body.slow).slice(0, 2000)) {
          if (k.length <= 128 && typeof v === "string" && /^[a-z0-9.]+$/.test(v)) known[k] = v;
        }
      }
      client.pendingSlowKnown = known;
      client.pendingSlowAt = Date.now();
      client.pendingSlowId = typeof body.hs === "string" ? body.hs.slice(0, 64) : "";
      return json(res, 200, { ok: true });
    }

    if (p === "/api/stream") {
      const who = table.find(url.searchParams.get("token") || "");
      if (!who) return json(res, 401, { error: "sesión caducada" });
      const { client, game } = who, engine = game.engine;
      if (!table.canPlay(game, client)) return json(res, 409, { error: "El DM todavía no ha iniciado esta campaña" });
      client.gameInfo = "";
      res.writeHead(200, {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no"
      });
      res.write(": mesa\n\n");
      if (client.res && client.res !== res) { try { client.res.end(); } catch {} }
      client.res = res;
      seeHere(req, res);
      engine.setOnline(client, true);
      engine.refresh();     // quien acaba de entrar recibe la visibilidad de ahora, no la de antes
      client.syncProto = url.searchParams.get("sync") === "2" ? 2 : 1;
      client.slowKnown = {};
      /* Conexión nueva: el registro vuelve a ir entero la primera vez */
      client.logDelta = url.searchParams.get("log") === "1";
      client.logSync = null;
      if (client.syncProto === 2) {
        const hs = url.searchParams.get("hs") || "";
        if (client.pendingSlowKnown && Date.now() - (client.pendingSlowAt || 0) < 60000
          && (!client.pendingSlowId || client.pendingSlowId === hs)) {
          client.slowKnown = client.pendingSlowKnown;
          client.pendingSlowKnown = null;
          client.pendingSlowId = "";
        } else if (client.pendingSlowKnown && Date.now() - (client.pendingSlowAt || 0) >= 60000) {
          client.pendingSlowKnown = null;
          client.pendingSlowId = "";
        }
        for (const part of String(url.searchParams.get("slow") || "").split(",").slice(0, 500)) {
          const cut = part.lastIndexOf(":");
          if (cut < 1) continue;
          let k, v;
          try { k = decodeURIComponent(part.slice(0, cut)); v = decodeURIComponent(part.slice(cut + 1)); }
          catch { continue; }
          if (k.length <= 128 && /^[a-z0-9.]+$/.test(v)) client.slowKnown[k] = v;
        }
        const first = engine.syncFor(client, client.slowKnown);
        client.slowKnown = first.allSlowVersions || first.slowVersions;
        send(client, "state", first);
      } else {
        send(client, "state", { rev: engine.rev, doc: engine.snapshot(client) });
      }
      send(client, "version", { version: APP_VERSION });
      broadcastPresence(game);
      lobbySoon();
      const ping = beat(res);
      req.on("close", () => {
        clearInterval(ping);
        /* Al reconectar, la conexión vieja puede cerrarse después de abrirse
           la nueva: solo cuenta si sigue siendo la suya. La sesión no se
           borra: un móvil bloqueado vuelve a su sitio al desbloquearse. */
        if (client.res !== res) return;
        client.res = null;
        engine.setOnline(client, false);
        broadcastPresence(game);
        table.save(game);
        lobbySoon();
      });
      return;
    }

    if (p === "/api/op" && req.method === "POST") {
      const body = await readJSONBody(req, 8 * 1024 * 1024);
      const ops = Array.isArray(body.ops) ? body.ops : [body.op];
      const out = await table.run(body.token || "", ops, typeof body.batch === "string" ? body.batch.slice(0, 40) : "");
      if (out.applied) push(out.game);
      if (out.error) return json(res, out.status || 400, { error: out.error });
      return json(res, 200, { ok: true, charId: out.client.charId });
    }

    /* Voz: los aparatos se presentan entre sí (oferta, respuesta, rutas de
       red) a través de aquí. El audio no pasa por el servidor. Solo se
       reenvía entre dos sesiones que tienen la voz abierta. */
    if (p === "/api/rtc" && req.method === "POST") {
      const body = await readJSONBody(req, 64 * 1024);
      const who = table.find(body.token || "");
      if (!who) return json(res, 401, { error: "sesión caducada" });
      const client = who.client;
      const target = [...who.game.engine.clients.values()].find(c => c.id === body.to);
      if (!client.voice || !target || !target.voice) return json(res, 409, { error: "Esa persona no está en la voz" });
      send(target, "rtc", { from: client.id, data: body.data });
      return json(res, 200, { ok: true });
    }

    if (p === "/api/image" && req.method === "POST") {
      const client = clientOf(url.searchParams.get("token") || "");
      if (!client) return json(res, 401, { error: "sesión caducada" });
      const mime = String(req.headers["content-type"] || "").split(";")[0];
      const ext = UPLOAD_TYPES[mime];
      if (!ext) return json(res, 415, { error: AUDIO_TYPES[mime] === undefined && mime.startsWith("audio/") ? "Formato de audio no admitido: usa MP3, OGG, WAV o M4A" : "Formato de archivo no admitido" });
      if (DOC_TYPES[mime] && client.role !== "dm") return json(res, 403, { error: "Solo el DM sube documentos" });
      const buf = await readBody(req, DOC_TYPES[mime] ? MAX_DOC : MAX_BODY);
      const id = randomBytes(8).toString("hex") + "." + ext;
      await writeFile(path.join(IMAGES, id), buf);
      return json(res, 200, { imageId: id, bytes: buf.length });
    }

    /* Traer de internet la foto de una criatura. La descarga el servidor (desde
       el navegador lo impide la propia web) y se la devuelve al DM, que la
       encuadra y la sube como cualquier retrato. Solo el DM, solo imágenes y
       como mucho 12 MB: no es un proxy para otra cosa. */
    if (p === "/api/fetch-image" && req.method === "GET") {
      const client = clientOf(url.searchParams.get("token") || "");
      if (!client || client.role !== "dm") return json(res, 403, { error: "Solo el DM" });
      let target;
      try { target = new URL(url.searchParams.get("url") || ""); } catch { return json(res, 400, { error: "Esa dirección no es válida" }); }
      if (!/^https?:$/.test(target.protocol)) return json(res, 400, { error: "La dirección tiene que empezar por http:// o https://" });
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 15000);
      try {
        const r = await fetch(target, { signal: ctrl.signal, redirect: "follow", headers: { Accept: "image/*" } });
        if (!r.ok) return json(res, 502, { error: `La web contestó ${r.status}: no deja descargar esa imagen` });
        const mime = String(r.headers.get("content-type") || "").split(";")[0].trim();
        if (!mime.startsWith("image/")) return json(res, 415, { error: "Esa dirección no es una imagen: copia la dirección de la imagen, no la de la página" });
        const buf = Buffer.from(await r.arrayBuffer());
        if (buf.length > 12 * 1024 * 1024) return json(res, 413, { error: "La imagen pesa demasiado (más de 12 MB)" });
        res.writeHead(200, { "Content-Type": mime, "Content-Length": buf.length, "Cache-Control": "no-store" });
        return res.end(buf);
      } catch (err) {
        return json(res, 502, { error: err.name === "AbortError" ? "La web tarda demasiado en contestar" : "No se pudo descargar la imagen" });
      } finally { clearTimeout(timer); }
    }

    if (p === "/fotos/indice.json") return json(res, 200, scanFaces());
    if (p.startsWith("/fotos/")) {
      const name = path.basename(decodeURIComponent(p.slice(7)));
      const file = path.join(FOTOS, name);
      const st = FACE_EXT.test(name) ? await stat(file).catch(e => { if (staticMiss(e)) return null; throw e; }) : null;
      if (!st || !st.isFile()) { res.writeHead(404); return res.end(); }
      res.writeHead(200, {
        "Content-Type": MIME[path.extname(name).toLowerCase()] || "application/octet-stream",
        "Content-Length": st.size,
        ...FRESH
      });
      return sendFile(res, file);
    }

    if (p.startsWith("/img/")) {
      const name = path.basename(p.slice(5));
      const file = path.join(IMAGES, name);
      const st = await stat(file).catch(e => { if (staticMiss(e)) return null; throw e; });
      if (!st || !st.isFile()) { res.writeHead(404); return res.end(); }
      res.writeHead(200, {
        "Content-Type": MIME[path.extname(name)] || "application/octet-stream",
        "Content-Length": st.size,
        "Cache-Control": "public, max-age=31536000, immutable"
      });
      return sendFile(res, file);
    }

    /* Estático */
    const rel = p === "/" ? "index.html" : decodeURIComponent(p).replace(/^\/+/, "");
    const file = path.join(PUBLIC, rel);
    if (!file.startsWith(PUBLIC + path.sep)) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("No está aquí");
    }
    return await serveStatic(req, res, file);
  } catch (err) {
    if (!res.headersSent) {
      const bad = err instanceof URIError || err.code === "ERR_INVALID_URL";
      const status = bad ? 400 : err.status || 500;
      if (status >= 500) console.error(err);
      const error = bad ? "Petición no válida" : status >= 500 ? "Error interno del servidor" : err.message;
      json(res, status, { error });
    } else res.end();
  }
};

const secure = !!(CERT && KEY);
const server = secure
  ? createSecureServer({ cert: readFileSync(path.resolve(CERT)), key: readFileSync(path.resolve(KEY)) }, handler)
  : createServer(handler);

/* ---------- Arranque ---------- */
/* Las direcciones de este ordenador en la red de casa. Se descartan las que
   no sirven a nadie: 169.254.x.x es un adaptador sin conexión (Windows se la
   pone sola) y las de máquinas virtuales. Primero va la típica del router. */
function lanIPs() {
  const out = [];
  for (const [name, list] of Object.entries(networkInterfaces())) {
    for (const net of list || []) {
      if (net.family !== "IPv4" && net.family !== 4) continue;
      if (net.internal || net.address.startsWith("169.254.")) continue;
      const virtual = /vmware|virtualbox|vbox|hyper-v|vethernet|wsl|docker|loopback|tailscale|zerotier|hamachi/i.test(name)
        || net.address.startsWith("192.168.56.");
      const rank = virtual ? 9 : net.address.startsWith("192.168.") ? 0 : net.address.startsWith("10.") ? 1
        : /^172\.(1[6-9]|2\d|3[01])\./.test(net.address) ? 2 : 5;
      out.push({ ip: net.address, rank });
    }
  }
  out.sort((x, y) => x.rank - y.rank);
  const real = out.filter(x => x.rank < 9);
  return (real.length ? real : out).map(x => x.ip);
}
let lanCache = null, lanCacheAt = 0;
function lanAddresses() {
  const now = Date.now();
  if (!lanCache || now - lanCacheAt > 5000) {
    lanCache = lanIPs().map(ip => `${secure ? "https" : "http"}://${ip}:${PORT}`);
    lanCacheAt = now;
  }
  return lanCache;
}
const forgetLan = () => { lanCache = null; lanCacheAt = 0; };
const lanIP = () => lanIPs()[0] || "";

/* ---------- Jugar por internet ----------
   Un túnel de Cloudflare («quick tunnel»): gratis, sin cuenta, sin abrir
   puertos en el router y con HTTPS, que además permite instalar Mesa como
   aplicación en los móviles. La dirección cambia cada vez que se arranca. */
let publicUrl = "";
/* Con dominio propio la dirección es siempre la misma (servidor/direccion.js) */
let fixed = readFixed(DATA);
/* Para reconocerse al entrar por la dirección. El proceso que toma el relevo lo hereda */
const MESA_ID = process.env.MESA_ID || (process.env.MESA_ID = randomBytes(9).toString("hex"));
/* La puerta por la que entra la dirección fija: solo desde este ordenador */
let door = null, doorTimer = null;
function frontDoor() {
  clearTimeout(doorTimer);
  if (!fixed || door || secure) return;
  const d = createServer(handler);
  d.on("error", () => { if (door === d) door = null; doorTimer = setTimeout(frontDoor, 3000); doorTimer.unref(); });
  d.listen(LOCAL_PORT, "127.0.0.1");
  door = d;
}
/* Recién actualizada desde una versión sin dirección fija, el túnel lo lleva
   todavía el proceso antiguo, que no la conoce */
let guardKnows = false;
const oldGuard = () => isRelay && !guardKnows;
const tellTunnel = () => relay.tell({ type: "tunel", publicUrl, tunnel, fija: true });
const setTunnel = (next, address = publicUrl) => {
  tunnel = next;
  publicUrl = address;
  forgetLan();
  lobbySoon();
  tellTunnel();
};
function findCloudflared() {
  const given = process.env.MESA_CLOUDFLARED;      // el que trae la aplicación de escritorio
  if (given && existsSync(given)) return given;
  const local = path.join(HERE, process.platform === "win32" ? "cloudflared.exe" : "cloudflared");
  return existsSync(local) ? local : "cloudflared";
}
/* Estado del túnel, que también ve el DM en «Cómo entran mis jugadores» */
let tunnel = { state: INTERNET ? "opening" : "off", error: "" };
/* El proceso de cloudflared y si el DM lo quiere abierto. Cada apertura lleva
   su número: lo que llegue tarde de una anterior se ignora. */
let tunnelChild = null, tunnelRun = 0;
function wantTunnel(on) {
  if (on) {
    if (tunnel.state === "opening" || tunnel.state === "open") return;
    tunnelRun++;
    return openTunnel();
  }
  tunnelRun++;
  const old = tunnelChild;
  tunnelChild = null;
  setTunnel({ state: "off", error: "" }, "");
  if (old) { try { old.kill(); } catch {} }
}

/* La dirección de un túnel rápido es «palabras-sueltas.trycloudflare.com».
   «api.trycloudflare.com» NO lo es: es a quien se le pide el túnel, y sale
   en los mensajes de error. */
const QUICK_URL = /https:\/\/(?!api\.)[a-z0-9]+(?:-[a-z0-9]+)+\.trycloudflare\.com/i;

/* Segundos que se espera a que la dirección funcione (servidor/tunel.js) */
const TUNNEL_WAIT = Number(process.env.MESA_TUNEL_ESPERA ?? 900) * 1000;

function openTunnel(attempt = 1) {
  const bin = findCloudflared();
  const log = [];
  const run = tunnelRun, mine = () => run === tunnelRun;
  let child, address = "", joined = false;
  fixed = readFixed(DATA);                 // pudo cambiarla el proceso que tomó el relevo
  const own = fixed;
  setTunnel({ state: "opening", error: "" });
  try {
    /* 127.0.0.1 y no «localhost»: en Windows «localhost» puede ir por IPv6 y
       Mesa escucha en IPv4, y el túnel daría error 502 aunque abriera. */
    child = own
      /* La clave, por el entorno: en los argumentos la vería cualquier programa */
      ? spawn(bin, ["tunnel", "--no-autoupdate", "run"], { stdio: ["ignore", "pipe", "pipe"], windowsHide: true, env: { ...process.env, TUNNEL_TOKEN: own.key } })
      : spawn(bin, ["tunnel", "--no-autoupdate", "--url", `http://127.0.0.1:${PORT}`], { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  } catch { return tunnelMissing(); }
  tunnelChild = child;
  child.on("error", err => { if (!mine()) return; if (err.code === "ENOENT") tunnelMissing(); else tunnelFailed([err.message], attempt).catch(() => {}); });
  const alive = () => mine() && tunnelChild === child && child.exitCode === null && child.signalCode === null;
  const giveUp = error => { wantTunnel(false); setTunnel({ state: "failed", error }); console.log("\n  " + error + "\n"); };
  const seek = chunk => {
    if (!mine()) return;
    const text = String(chunk);
    for (const line of text.split(/\r?\n/)) if (line.trim()) { log.push(line.trim()); if (log.length > 40) log.shift(); }
    if (/registered tunnel connection|connection [0-9a-f-]+ registered/i.test(text)) joined = true;
    /* Tras un corte largo Cloudflare olvida los túneles rápidos: cloudflared lo
       intentaría sin fin con una dirección muerta. Al cerrarse se pide otra. */
    if (!own && publicUrl && refusedTwice(log)) return void child.kill();
    if (own) return void (!joined && refusedTwice(log) && giveUp(KEY_REFUSED));
    const m = text.match(QUICK_URL);
    if (m && !address) {
      address = m[0];
      if (!TUNNEL_WAIT) return announce();
      console.log("  Dirección de internet pedida. Cloudflare tarda unos minutos en activarla: saldrá aquí en cuanto funcione.");
      addressReady(new URL(address).hostname, { alive, joined: () => joined, limit: TUNNEL_WAIT }).then(how => {
        if (!alive()) return;
        if (how === "lista") return announce();
        if (how === "sin conectar") return void child.kill();      // «exit» cuenta por qué y reintenta
        giveUp("Cloudflare no ha activado la dirección. Es cosa suya y suele pasar solo: vuelve a intentarlo dentro de un rato.");
      });
    }
  };
  const announce = () => {
    setTunnel({ state: "open", error: "" }, address);
    console.log(`
  ─────────────────────────────────────────────────────────
  Por internet   ${publicUrl}
  Cualquiera con esta dirección puede entrar como jugador:
  pásala solo a tu grupo. ${own ? "Es siempre la misma." : "Cambia cada vez que abres Mesa."}
  ─────────────────────────────────────────────────────────
`);
  };
  child.stdout.on("data", seek);
  child.stderr.on("data", seek);
  if (own) {
    address = "https://" + own.host;
    fixedReady(own.host, MESA_ID, { alive, joined: () => joined }).then(how => {
      if (!alive()) return;
      if (how === "lista") return announce();
      if (how === "sin conectar") return void child.kill();
      giveUp(whyNot(how, own.host));
    });
  }
  child.on("exit", code => {
    if (!mine()) return;
    const had = publicUrl;
    setTunnel(had ? { state: "opening", error: "" } : tunnel, "");
    if (had) {
      console.log("  El túnel de internet se ha cerrado" + (code ? ` (código ${code})` : "") + ". Reintentando…");
      setTimeout(() => { if (mine()) openTunnel(1); }, 3000);
    } else tunnelFailed(log, attempt).catch(() => {});
  });
}
process.on("exit", () => { try { if (tunnelChild) tunnelChild.kill(); } catch {} });

/* No se abrió: se dice por qué, con lo que haya contado cloudflared, y se
   reintenta solo cuando tiene pinta de ser pasajero. */
/* ¿Es el DNS? Se pregunta por el mismo nombre al DNS de este ordenador (el
   del router o del operador, o el que imponga el antivirus) y a dos públicos.
   Si el de casa no lo da y los públicos sí, alguien lo está filtrando. */
const TUNNEL_HOST = "api.trycloudflare.com";
async function dnsCheck() {
  const local = await dns.lookup(TUNNEL_HOST, { family: 4 }).then(() => true, () => false);
  if (local) return "ok";
  const pub = new dns.Resolver({ timeout: 3000, tries: 1 });
  pub.setServers(["1.1.1.1", "8.8.8.8"]);
  const outside = await pub.resolve4(TUNNEL_HOST).then(list => list.length > 0, () => false);
  return outside ? "filtered" : "offline";
}

const DNS_HELP = `
  Tu conexión no deja buscar ${TUNNEL_HOST}: el DNS de este ordenador
  (el del router o del operador) no da su dirección, y los DNS públicos sí.
  Es un filtro de seguridad que bloquea los túneles de Cloudflare: la
  «navegación segura» del operador o del router, la protección web del
  antivirus o un bloqueador como AdGuard o NextDNS.

  Arreglo (Windows 11): Configuración → Red e Internet → Wi-Fi (o Ethernet)
  → Propiedades de hardware → Asignación de servidor DNS → Editar →
  Manual → IPv4: DNS preferido 1.1.1.1 y alternativo 1.0.0.1 → Guardar.
  Luego, en una ventana: ipconfig /flushdns  y vuelve a abrir Mesa.
  (Windows 10: Panel de control → Centro de redes → Cambiar configuración
  del adaptador → tu wifi → Propiedades → Protocolo IPv4 → Usar estas
  direcciones DNS.)

  Si así tampoco va, es el antivirus o el router: desactiva su protección
  web o «navegación segura» mientras jugáis, o prueba compartiendo datos
  desde el móvil para confirmarlo.
`;

/* No se abrió: se dice por qué, con lo que haya contado cloudflared, y se
   reintenta solo cuando tiene pinta de ser pasajero. */
async function tunnelFailed(log, attempt) {
  /* «Cannot determine default configuration path» sale siempre y no es un fallo */
  const text = log.filter(l => !/Cannot determine default config|\bSettings:/i.test(l)).join("\n");
  const run = tunnelRun;
  const errors = log.filter(l => /\b(ERR|error|failed)\b/i.test(l)).slice(-4);
  let why, help = "", retry = attempt < 4;
  if (fixed && keyRefused(text)) { why = KEY_REFUSED; retry = false; }
  else if (/429|too many requests/i.test(text)) why = "Cloudflare limita cuántos túneles rápidos se piden seguidos. Suele bastar con esperar un minuto.";
  else if (!fixed && /config|ingress|credentials/i.test(text)) why = "cloudflared ha encontrado un archivo de configuración propio (carpeta .cloudflared de tu usuario) que no deja abrir el túnel rápido. Renómbralo o bórralo y vuelve a probar.";
  else if (/lookup|no such host|getaddrinfo|name resolution/i.test(text)) {
    const verdict = await dnsCheck();
    if (verdict === "filtered") {
      why = "Tu DNS (el del router, el operador o el antivirus) bloquea los túneles de Cloudflare. Cambia el DNS a 1.1.1.1: " + (IN_APP ? "lo explica el registro del servidor, en el botón de la aplicación." : "la ventana del servidor explica cómo.");
      help = attempt === 1 ? DNS_HELP : "";
      retry = false;          // no se arregla solo: hace falta cambiar el DNS
    } else if (verdict === "offline") {
      why = "Este ordenador no consigue resolver nombres de internet: comprueba la conexión.";
    } else {
      why = "Este ordenador sí encuentra a Cloudflare, pero a cloudflared se lo impiden: suele ser el antivirus filtrando ese programa. Añade cloudflared a sus excepciones (o desactiva su protección web mientras jugáis).";
    }
  }
  else if (/dial tcp|i\/o timeout|timeout|connection refused|connectex|network is unreachable|tls|certificate|x509/i.test(text)) why = "No se llega a Cloudflare desde este ordenador. Suele ser el antivirus o el cortafuegos bloqueando cloudflared, una red que lo prohíbe (trabajo, universidad, residencia) o falta de conexión.";
  else why = "cloudflared se ha cerrado sin dar una dirección.";
  if (run !== tunnelRun) return;            // entre tanto lo han cerrado
  setTunnel({ state: retry ? "opening" : "failed", error: why });
  console.log(`
  No se ha podido abrir el túnel de internet (intento ${attempt} de 4).
  ${why}
${errors.length ? "\n  Lo que dice cloudflared:\n" + errors.map(l => "    " + l.slice(0, 280)).join("\n") + "\n" : ""}${help}`);
  if (retry) {
    const wait = [0, 5, 20, 60][attempt];
    console.log(`  Se vuelve a intentar en ${wait} segundos. Mesa sigue funcionando en tu wifi.\n`);
    setTimeout(() => { if (run === tunnelRun) openTunnel(attempt + 1); }, wait * 1000);
  } else {
    console.log(`  Mesa sigue funcionando en tu wifi. Cuando lo arregles, vuelve a abrir «Jugar por internet».
`);
  }
}
function tunnelMissing() {
  setTunnel({ state: "failed", error: "Falta el programa cloudflared en este ordenador." });
  console.log(`
  Para jugar por internet falta «cloudflared» (gratis, de Cloudflare):
    Windows   winget install --id Cloudflare.cloudflared
    Mac       brew install cloudflared
    Linux     https://github.com/cloudflare/cloudflared/releases
  O descárgalo y déjalo en esta misma carpeta. Mientras, Mesa sigue
  funcionando en tu wifi con la dirección de arriba.
`);
}

/* ---------- Versiones nuevas ----------
   El actualizador mira main, enseña las notas y, si el DM lo pide, instala.
   Al terminar, otro proceso con el código nuevo toma el relevo de este. */
const updater = createUpdater({
  here: HERE, data: DATA, version: APP_VERSION, enabled: !QUIET_NEWS,
  onChange: () => lobbySoon(),
  gameFiles: () => [...table.games.keys()].map(gameFile).filter(existsSync),
  saveAll: () => table.saveAll(),
  handOver: undo => handOver(undo)
});
const relay = createRelay({ script: path.join(HERE, "server.js"), args: argv, onMessage: m => { if (m && m.type === "tunel") { publicUrl = m.publicUrl; tunnel = m.tunnel; guardKnows = !!m.fija; forgetLan(); lobbySoon(); } },
  onAsk: m => { if (m.what === "tunel") wantTunnel(!!m.open); } });

/* Se guarda todo, se cierra la puerta y arranca la versión nueva en el mismo
   puerto. Los aparatos conectados vuelven a entrar solos: su sesión está en
   el disco. El túnel de internet no se cierra, así que la dirección no cambia. */
async function handOver(undo) {
  await table.saveAll();
  table.retire();
  for (const w of watchers) { try { w.res.write("event: relevo\ndata: {}\n\n"); w.res.end(); } catch {} }
  for (const g of table.games.values()) for (const c of g.engine.clients.values()) if (c.res) { try { c.res.end(); } catch {} }
  await new Promise(done => {
    server.close(done);
    if (server.closeAllConnections) setTimeout(() => server.closeAllConnections(), 300);
    setTimeout(done, 3000);
    clearTimeout(doorTimer);
    if (door) { door.close(); if (door.closeAllConnections) door.closeAllConnections(); door = null; }
  });
  tellTunnel();
  relay.takeOver(undo);
}

await boot();
setInterval(() => { for (const g of table.games.values()) g.engine.purge(); }, 3600 * 1000).unref();
server.listen(PORT, "0.0.0.0", () => {
  /* Ya en marcha, un fallo suelto se apunta pero no deja a todos sin partida.
     Antes no: si el puerto está ocupado hay que terminar. */
  for (const ev of ["uncaughtException", "unhandledRejection"]) process.on(ev, e => console.error("Fallo inesperado:", (e && e.stack) || e));
  relay.ready();
  const ip = lanIP();
  const scheme = secure ? "https" : "http";
  const on = table.live();
  console.log(`
  Mesa ${APP_VERSION} está en marcha${secure ? " (HTTPS)" : ""}.

  Tú (DM)        ${scheme}://localhost:${PORT}
  Tus jugadores  ${ip ? `${scheme}://${ip}:${PORT}` : "(este ordenador no está conectado a ninguna red)"}
  Código del DM  ${table.pin}

  ${on ? `En directo: ${on.engine.doc.session.title}` : "Ninguna campaña en directo: iníciala desde el launcher para que entren tus jugadores."}
  Los datos se guardan en ${DATA}
${Object.keys(faces.fotos).length ? `  Fotos propias de las criaturas: ${Object.keys(faces.fotos).length} en ${FOTOS}\n` : ""}  Para parar: Ctrl+C
`);
  frontDoor();
  if (INTERNET && !isRelay) openTunnel();
  else if (fixed && fixed.auto && !isRelay && !secure) wantTunnel(true);
  updater.start();
});

/* Al cerrar (Ctrl+C, o el sistema parando el proceso) se guarda lo último */
let closing = false;
for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, async () => {
    if (relay.busy(sig)) return;          // ya manda el proceso nuevo: él guarda
    if (closing) return;
    closing = true;
    try { await table.saveAll(); } catch (e) { console.error("No se pudo guardar:", e.message); }
    process.exit(0);
  });
}
/* La aplicación de escritorio pide cerrar con un mensaje: en Windows no hay
   señales y matar el proceso perdería lo último. Si la aplicación desaparece
   de golpe, también se guarda y se termina. */
if (IN_APP || isRelay) process.on("message", m => { if (m && m.type === "cerrar") process.emit("SIGTERM"); });
if (IN_APP && !isRelay) process.on("disconnect", () => process.emit("SIGTERM"));
