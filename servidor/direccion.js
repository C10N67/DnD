/* La dirección fija: un dominio propio en Cloudflare.

   El dueño del dominio crea en Cloudflare un túnel por DM y le da su dirección
   y su clave. Cada DM las pone en Mesa una vez. Cloudflare trae las visitas a
   la puerta LOCAL_PORT de este ordenador, que solo se abre hacia dentro: así
   la configuración de Cloudflare es siempre la misma, aunque Mesa tenga que
   usar otro puerto porque el 8080 esté ocupado.

   La clave da acceso al túnel. Se guarda en data/internet.json, no sale en
   ninguna respuesta ni en el registro, y no viaja al exportar una campaña. */

import { existsSync, readFileSync } from "node:fs";
import { chmod, mkdir, rename, rm, writeFile } from "node:fs/promises";
import { promises as dns } from "node:dns";
import https from "node:https";
import path from "node:path";

export const LOCAL_PORT = 47820;
export const LOCAL_SERVICE = `http://127.0.0.1:${LOCAL_PORT}`;

/* Cloudflare enseña la clave dentro de una orden («cloudflared service install
   eyJ…»): se admite pegarla entera */
export function parseKey(text) {
  for (const piece of String(text || "").match(/[A-Za-z0-9+/_=-]{40,}/g) || []) {
    try {
      const k = JSON.parse(Buffer.from(piece, "base64").toString("utf8"));
      if (k && typeof k.a === "string" && typeof k.t === "string" && typeof k.s === "string") return piece;
    } catch { /* no era eso */ }
  }
  return "";
}
export function parseHost(text) {
  const raw = String(text || "").trim();
  if (!raw || /\s/.test(raw)) return "";
  let host;
  try { host = new URL(/^[a-z]+:\/\//i.test(raw) ? raw : "https://" + raw).hostname.toLowerCase().replace(/\.$/, ""); } catch { return ""; }
  if (!/^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/.test(host)) return "";
  return /(^|\.)(trycloudflare\.com|local|localhost|lan|home|internal)$/.test(host) ? "" : host;
}

const fileIn = data => path.join(data, "internet.json");
export function readFixed(data) {
  try {
    const f = JSON.parse(readFileSync(fileIn(data), "utf8")), host = parseHost(f.host), key = parseKey(f.key);
    return host && key ? { host, key, auto: f.auto !== false } : null;
  } catch { return null; }
}
export async function writeFixed(data, fixed) {
  const file = fileIn(data);
  if (!fixed) return void await rm(file, { force: true });
  await mkdir(data, { recursive: true });
  await writeFile(file + ".tmp", JSON.stringify(fixed, null, 1), { encoding: "utf8", mode: 0o600 });
  await rename(file + ".tmp", file);
  if (existsSync(file)) await chmod(file, 0o600).catch(() => {});
}

/* Lo que manda el DM desde el launcher, sobre lo que ya hubiera */
export function mergeFixed(old, body) {
  const host = parseHost(body.host);
  if (!host) return { error: "Esa dirección no vale. Tiene que ser como mesa.tudominio.com" };
  const typed = String(body.token || "").trim();
  const key = typed ? parseKey(typed) : old ? old.key : "";
  if (!key) return { error: typed ? "Esa clave no parece de Cloudflare. Es un texto largo que empieza por «eyJ»" : "Falta la clave del túnel" };
  return { fixed: { host, key, auto: body.auto !== false } };
}

/* ¿Dice cloudflared que la clave no vale? No se arregla reintentando.
   «Failed to get tunnel» es lo que contesta Cloudflare si no conoce el túnel. */
export const keyRefused = text => /failed to get tunnel|invalid tunnel secret|token is not valid|unauthorized|tunnel (not found|.*has been deleted)/i.test(text);
/* Con cloudflared aún en marcha se espera a que lo repita: uno suelto puede ser
   un tropiezo de Cloudflare */
export const refusedTwice = log => log.filter(l => /register tunnel error/i.test(l) && keyRefused(l)).length >= 2;
export const KEY_REFUSED = "Cloudflare no reconoce la clave de la dirección fija. Cópiala otra vez desde Cloudflare.";

const WHY = {
  otra: () => "Esa clave ya se está usando en otro ordenador con Mesa. Cada DM necesita su propio túnel y su clave.",
  "sin nombre": host => `La dirección ${host} todavía no existe. En Cloudflare, el túnel necesita una ruta con ese nombre.`,
  "sin ruta": host => `La dirección ${host} no lleva a este túnel. Revisa en Cloudflare la ruta del túnel.`,
  "sin mesa": () => `Cloudflare llega a este ordenador, pero no a Mesa. En la ruta del túnel, el servicio tiene que ser ${LOCAL_SERVICE}`,
  permiso: () => "Cloudflare pide identificarse antes de entrar. Quita la aplicación de Access de esa dirección o tus jugadores no podrán pasar."
};
export const whyNot = (verdict, host) => WHY[verdict] ? WHY[verdict](host) : "";

export function verdictOf({ status, id }, mine) {
  if (status === 200 && id) return id === mine ? "lista" : "otra";
  if (status === 502 || status === 503 || status === 504) return "sin mesa";
  if (status === 301 || status === 302 || status === 401 || status === 403) return "permiso";
  return "sin ruta";
}
/* Se entra por la dirección de verdad y se mira si contesta esta Mesa */
async function visit(host, mine) {
  const found = await dns.lookup(host).then(() => true, e => e.code === "ENOTFOUND" ? false : null);
  if (found === false) return "sin nombre";
  return new Promise(done => {
    const req = https.get({ host, path: "/api/hello", timeout: 8000, headers: { "Cache-Control": "no-cache" } }, res => { res.resume(); done(verdictOf({ status: res.statusCode, id: res.headers["x-mesa"] }, mine)); });
    req.on("timeout", () => req.destroy());
    req.on("error", () => done(null));
  });
}

/* «lista», «sin conectar», «parada» o por qué no: ver WHY. Una ruta recién
   creada tarda un momento, así que un «no» solo cuenta si se mantiene. */
export async function fixedReady(host, mine, { alive = () => true, joined = () => true, limit = 45000, probe = visit, pause = ms => new Promise(r => setTimeout(r, ms)), now = Date.now } = {}) {
  let start = now(), good = 0, last = null, up = false;
  while (alive()) {
    if (!joined()) {
      if (now() - start >= limit) return "sin conectar";
      await pause(300);
      continue;
    }
    if (!up) { up = true; start = now(); }
    const v = await probe(host, mine);
    if (v) last = v;
    good = v === "lista" ? good + 1 : 0;
    if (good >= 2) return "lista";
    if (now() - start >= limit) return last && last !== "lista" ? last : "lista";     // sin respuesta alguna, no se puede saber: se enseña
    await pause(good ? 300 : 2500);
  }
  return "parada";
}
