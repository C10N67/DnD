/* La aplicación de escritorio: dónde deja las cosas (escritorio/nucleo.js) y lo
   que el servidor hace por ella: cerrar guardando y abrir el túnel en caliente. */

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, readFile, writeFile, readdir, chmod } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:net";
import { fork } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buscarPartidas, codigoDM, comparar, copiaSeguridad, prepararJuego, puertoLibre, rutas, traerPartidas, version } from "../escritorio/nucleo.js";
import { IDIOMAS } from "../escritorio/textos.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const wait = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, ms = 15000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { try { const x = await fn(); if (x) return x; } catch {} await wait(60); }
  throw new Error("se acabó el tiempo");
}
let tmp;
before(async () => { tmp = await mkdtemp(path.join(tmpdir(), "mesa-esc-")); });
after(() => rm(tmp, { recursive: true, force: true }));

async function juego(dir, v, extra = {}) {
  const todo = { "package.json": JSON.stringify({ version: v }), "server.js": "// " + v, "public/index.html": v, "servidor/relevo.js": "", "servidor/actualizador.js": "", ...extra };
  for (const [f, t] of Object.entries(todo)) { await mkdir(path.dirname(path.join(dir, f)), { recursive: true }); await writeFile(path.join(dir, f), t); }
  return dir;
}
async function partidas(dir, pin, titulo = "x") {
  await mkdir(path.join(dir, "campanas", "a1"), { recursive: true });
  await mkdir(path.join(dir, "images"), { recursive: true });
  await writeFile(path.join(dir, "campanas.json"), JSON.stringify({ v: 1, pin, campaigns: [] }));
  await writeFile(path.join(dir, "campanas", "a1", "partida.json"), titulo);
  await writeFile(path.join(dir, "images", "0123.webp"), "img");
}

test("el juego se instala, se renueva solo con uno más nuevo y no pisa lo que Mesa haya actualizado", async () => {
  const casa = path.join(tmp, "casa1"), trae = await juego(path.join(tmp, "trae1"), "2.33.0", { "viejo.txt": "x" }), R = rutas(casa);
  assert.deepEqual(await prepararJuego({ trae, casa }), { hecho: "instalado", version: "2.33.0", antes: "" });
  assert.equal(version(R.juego), "2.33.0");
  assert.equal((await prepararJuego({ trae, casa })).hecho, "nada");

  /* Mesa se actualizó por su cuenta: el programa, más antiguo, no la devuelve atrás */
  await juego(R.juego, "2.40.0");
  assert.deepEqual(await prepararJuego({ trae, casa }), { hecho: "nada", version: "2.40.0" });

  /* Un instalador más nuevo sí manda, con copia de los datos y sin restos del anterior */
  await partidas(R.partidas, "111111", "mi campaña");
  await mkdir(path.join(R.partidas, "actualizaciones"), { recursive: true });
  const trae2 = await juego(path.join(tmp, "trae2"), "2.41.0");
  assert.equal((await prepararJuego({ trae: trae2, casa })).hecho, "renovado");
  assert.equal(existsSync(path.join(R.juego, "viejo.txt")), false);
  assert.equal(existsSync(path.join(R.partidas, "actualizaciones")), false);
  const copias = await readdir(R.copias);
  assert.equal(copias.length, 1);
  assert.match(copias[0], /-v2\.40\.0$/);
  assert.equal(readFileSync(path.join(R.copias, copias[0], "campanas", "a1", "partida.json"), "utf8"), "mi campaña");
  assert.equal(readFileSync(path.join(R.partidas, "campanas", "a1", "partida.json"), "utf8"), "mi campaña");
  assert.deepEqual((await readdir(casa)).sort(), ["juego", "partidas"]);
});

test("un juego a medias se repara, y reparar a mano también", async () => {
  const casa = path.join(tmp, "casa2"), trae = await juego(path.join(tmp, "trae3"), "2.33.0"), R = rutas(casa);
  await prepararJuego({ trae, casa });
  await rm(path.join(R.juego, "server.js"));
  assert.equal((await prepararJuego({ trae, casa })).hecho, "instalado");
  await writeFile(path.join(R.juego, "server.js"), "roto");
  assert.equal((await prepararJuego({ trae, casa, rehacer: true })).hecho, "renovado");
  assert.equal(readFileSync(path.join(R.juego, "server.js"), "utf8"), "// 2.33.0");
  await assert.rejects(prepararJuego({ trae: path.join(tmp, "nada"), casa }), /incompleto/);
});

test("traer partidas: encuentra la carpeta, copia todo y guarda aparte las que había", async () => {
  const vieja = path.join(tmp, "DnD-main"), casa = path.join(tmp, "casa3"), R = rutas(casa);
  await partidas(path.join(vieja, "data"), "482193", "la de siempre");
  await mkdir(path.join(vieja, "data", "actualizaciones"), { recursive: true });
  await mkdir(path.join(vieja, "fotos"), { recursive: true });
  await writeFile(path.join(vieja, "fotos", "ogro.webp"), "ogro");
  const de = path.join(vieja, "data");
  assert.equal(await buscarPartidas(vieja), de);
  assert.equal(await buscarPartidas(de), de);
  assert.equal(await buscarPartidas(tmp), de, "también vale la carpeta que la contiene");
  assert.equal(await buscarPartidas(path.join(vieja, "fotos")), "");

  assert.deepEqual(await traerPartidas({ de, casa }), { aparte: "" });
  assert.equal(codigoDM(R.partidas), "482193");
  assert.equal(readFileSync(path.join(R.partidas, "images", "0123.webp"), "utf8"), "img");
  assert.equal(readFileSync(path.join(R.fotos, "ogro.webp"), "utf8"), "ogro");
  assert.equal(existsSync(path.join(R.partidas, "actualizaciones")), false);
  assert.ok(existsSync(path.join(de, "campanas.json")), "la carpeta antigua se queda como está");

  const otra = path.join(tmp, "otra");
  await partidas(path.join(otra, "data"), "999999", "otra");
  const { aparte } = await traerPartidas({ de: path.join(otra, "data"), casa });
  assert.equal(codigoDM(R.partidas), "999999");
  assert.equal(readFileSync(path.join(aparte, "campanas", "a1", "partida.json"), "utf8"), "la de siempre");

  await assert.rejects(traerPartidas({ de: R.partidas, casa }), /ya usa/);
  await assert.rejects(traerPartidas({ de: casa, casa }), /ya usa/);
  await assert.rejects(traerPartidas({ de: path.join(vieja, "fotos"), casa }), /no hay partidas/);
  assert.equal(codigoDM(R.partidas), "999999");
});

test("sin nada que copiar no se crea una copia vacía", async () => {
  assert.equal(await copiaSeguridad(path.join(tmp, "vacia"), "v1"), "");
  assert.equal(codigoDM(path.join(tmp, "vacia")), "");
});

test("el puerto ocupado se salta, aunque solo lo esté en este ordenador", async () => {
  const base = 21000 + Math.floor(Math.random() * 3000);
  const s = createServer();
  await new Promise(r => s.listen(base, "127.0.0.1", r));
  const p = await puertoLibre(base);
  assert.ok(p > base);
  await new Promise(r => s.close(r));
  assert.equal(await puertoLibre(base), base);
});

test("versiones y textos", () => {
  assert.equal(comparar("2.33.0", "2.9.9"), 1);
  assert.equal(comparar("v1.0.0", "1.0.0"), 0);
  assert.equal(comparar("", "0.0.1"), -1);
  assert.deepEqual(Object.keys(IDIOMAS.ES).sort(), Object.keys(IDIOMAS.EN).sort());
});

/* ---------- El servidor, como hijo de la aplicación ---------- */
test("una dirección que no llega a conectar no se enseña, y se dice por qué", { skip: process.platform === "win32" }, async () => {
  const falso = path.join(tmp, "cloudflared-mudo"), datos = path.join(tmp, "datos3");
  await writeFile(falso, `#!/usr/bin/env node
console.error("INF |  https://nunca-llega-a-conectar.trycloudflare.com  |\\nINF Cannot determine default configuration path. No file [config.yml]\\nERR Failed to dial a quic connection error=\\"timeout: no recent network activity\\"");
setInterval(() => {}, 1000);
`);
  await chmod(falso, 0o755);
  const h = servidor(datos, { MESA_CLOUDFLARED: falso, MESA_TUNEL_ESPERA: "1" });
  try {
    await until(async () => (await fetch(url("/api/hello"))).ok);
    const { key } = await post("/api/launcher/dm", { pin: codigoDM(datos) });
    await post("/api/launcher/tunnel", { key, action: "open" });
    const i = await until(async () => { const x = await (await fetch(url("/api/hello"))).json(); assert.equal(x.publicUrl, ""); return x.tunnel.error && x; }, 12000);
    assert.match(i.tunnel.error, /No se llega a Cloudflare/);
  } finally { h.send({ type: "cerrar" }); await Promise.race([h.fin, wait(5000)]); h.kill("SIGKILL"); }
});

const PORT = 24500 + Math.floor(Math.random() * 1500);
const url = p => `http://127.0.0.1:${PORT}${p}`;
const post = async (p, body) => { const r = await fetch(url(p), { method: "POST", body: JSON.stringify(body) }); return { status: r.status, ...(await r.json()) }; };
function servidor(datos, env = {}) {
  const hijo = fork(path.join(ROOT, "server.js"), ["--port", String(PORT), "--data", datos, "--sin-novedades"], { silent: true, env: { ...process.env, MESA_APP: "1", MESA_RELEVO: "", ...env } });
  hijo.fin = new Promise(r => hijo.once("exit", (c, s) => r(c ?? s)));
  hijo.stdout.resume(); hijo.stderr.resume();
  return hijo;
}

test("la aplicación pide cerrar y el servidor guarda antes de irse; si desaparece, también", async () => {
  const datos = path.join(tmp, "datos1");
  for (const cerrar of [h => h.send({ type: "cerrar" }), h => h.disconnect()]) {
    const h = servidor(datos);
    try {
      await until(async () => (await fetch(url("/api/hello"))).ok);
      const { key } = await post("/api/launcher/dm", { pin: codigoDM(datos) });
      assert.ok(key, "el código que lee la aplicación es el bueno");
      const titulo = "Recién creada " + Math.random();
      const { id } = await post("/api/launcher/op", { key, type: "create", title: titulo });
      cerrar(h);
      assert.equal(await Promise.race([h.fin, wait(8000).then(() => "sigue")]), 0);
      const guardado = (await readdir(path.join(datos, "campanas"), { recursive: true })).filter(f => f.startsWith(id) && f.endsWith(".json"));
      assert.ok((await Promise.all(guardado.map(f => readFile(path.join(datos, "campanas", f), "utf8")))).some(t => t.includes(titulo)));
    } finally { h.kill("SIGKILL"); }
  }
});

test("abrir y cerrar la dirección de internet sin reiniciar, solo el DM", { skip: process.platform === "win32" }, async () => {
  const falso = path.join(tmp, "cloudflared"), datos = path.join(tmp, "datos2");
  await writeFile(falso, `#!/usr/bin/env node
const n = require("fs"), f = ${JSON.stringify(path.join(tmp, "veces"))};
const v = n.existsSync(f) ? Number(n.readFileSync(f)) + 1 : 1; n.writeFileSync(f, String(v));
setTimeout(() => console.error("INF |  https://palabras-sueltas-" + v + ".trycloudflare.com  |"), 250);
setInterval(() => {}, 1000);
`);
  await chmod(falso, 0o755);
  const h = servidor(datos, { MESA_CLOUDFLARED: falso, MESA_TUNEL_ESPERA: "0" });
  const info = async () => (await fetch(url("/api/hello"))).json();
  try {
    await until(async () => (await info()).title);
    assert.equal((await info()).tunnel.state, "off");
    assert.equal((await post("/api/launcher/tunnel", { action: "open" })).status, 403);
    const { key } = await post("/api/launcher/dm", { pin: codigoDM(datos) });
    assert.equal((await post("/api/launcher/tunnel", { key, action: "open" })).status, 200);
    await post("/api/launcher/tunnel", { key, action: "open" });          // dos toques no abren dos
    assert.equal((await until(async () => { const i = await info(); return i.publicUrl && i; })).publicUrl, "https://palabras-sueltas-1.trycloudflare.com");
    assert.equal((await info()).tunnel.state, "open");
    await post("/api/launcher/tunnel", { key, action: "close" });
    assert.deepEqual([(await info()).publicUrl, (await info()).tunnel.state], ["", "off"]);
    /* Abrir y arrepentirse antes de que haya dirección: no aparece tarde */
    await post("/api/launcher/tunnel", { key, action: "open" });
    await post("/api/launcher/tunnel", { key, action: "close" });
    await wait(700);
    assert.deepEqual([(await info()).publicUrl, (await info()).tunnel.state], ["", "off"]);
    await post("/api/launcher/tunnel", { key, action: "open" });
    assert.ok(await until(async () => (await info()).publicUrl));
  } finally { h.send({ type: "cerrar" }); await Promise.race([h.fin, wait(5000)]); h.kill("SIGKILL"); }
});
