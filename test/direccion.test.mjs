/* La dirección fija con dominio propio: lo que se pega, lo que se guarda, por
   qué no funciona y el recorrido completo con un cloudflared de mentira */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { spawn } from "node:child_process";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fixedReady, keyRefused, LOCAL_PORT, LOCAL_SERVICE, mergeFixed, parseHost, parseKey, readFixed, refusedTwice, verdictOf, whyNot, writeFixed } from "../servidor/direccion.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const KEY = Buffer.from(JSON.stringify({ a: "0".repeat(32), t: "11111111-2222-3333-4444-555555555555", s: Buffer.from("no es un secreto de verdad").toString("base64") })).toString("base64");
const wait = ms => new Promise(r => setTimeout(r, ms));
let tmp;
before(async () => { tmp = await mkdtemp(path.join(tmpdir(), "mesa-dir-")); });
after(() => rm(tmp, { recursive: true, force: true }));

test("la clave se puede pegar sola o con la orden entera, y la dirección de cualquier manera", () => {
  for (const x of [KEY, `  ${KEY}\n`, `cloudflared.exe service install ${KEY}`, `docker run cloudflare/cloudflared:latest tunnel --no-autoupdate run --token ${KEY}`]) assert.equal(parseKey(x), KEY);
  for (const x of ["", "eyJ", "a".repeat(80), Buffer.from('{"a":"x","otra":"cosa que no es la clave de un túnel"}').toString("base64")]) assert.equal(parseKey(x), "");
  for (const x of ["mesa.ejemplo.com", " https://Mesa.Ejemplo.com/ ", "http://mesa.ejemplo.com:80/?a=1"]) assert.equal(parseHost(x), "mesa.ejemplo.com");
  assert.equal(parseHost("mesa.dragón.es"), "mesa.xn--dragn-3ta.es");
  for (const x of ["", "mesa", "192.168.1.3", "localhost", "a.trycloudflare.com", "mi mesa.com", "-a.com", "https://"]) assert.equal(parseHost(x), "", x);
});

test("se guarda aparte y se puede cambiar la dirección sin volver a pegar la clave", async () => {
  const datos = path.join(tmp, "guardar");
  assert.equal(readFixed(datos), null);
  const uno = mergeFixed(null, { host: "mesa.ejemplo.com", token: KEY });
  assert.deepEqual(uno.fixed, { host: "mesa.ejemplo.com", key: KEY, auto: true });
  await writeFixed(datos, uno.fixed);
  assert.deepEqual(mergeFixed(readFixed(datos), { host: "otra.ejemplo.com", token: "", auto: false }).fixed, { host: "otra.ejemplo.com", key: KEY, auto: false });
  assert.match(mergeFixed(null, { host: "mesa.ejemplo.com" }).error, /Falta la clave/);
  assert.match(mergeFixed(uno.fixed, { host: "mesa.ejemplo.com", token: "mal" }).error, /no parece/);
  assert.match(mergeFixed(uno.fixed, { host: "nada" }).error, /no vale/);
  await writeFixed(datos, null);
  assert.equal(readFixed(datos), null);
});

test("cada fallo tiene su explicación", async () => {
  assert.equal(verdictOf({ status: 200, id: "yo" }, "yo"), "lista");
  assert.equal(verdictOf({ status: 200, id: "otro" }, "yo"), "otra");
  assert.equal(verdictOf({ status: 200 }, "yo"), "sin ruta");
  assert.equal(verdictOf({ status: 530 }, "yo"), "sin ruta");
  assert.equal(verdictOf({ status: 502 }, "yo"), "sin mesa");
  assert.equal(verdictOf({ status: 302 }, "yo"), "permiso");
  for (const v of ["otra", "sin nombre", "sin ruta", "sin mesa", "permiso"]) assert.ok(whyNot(v, "mesa.ejemplo.com"));
  assert.ok(whyNot("sin mesa").includes(LOCAL_SERVICE));
  assert.ok(keyRefused('ERR Register tunnel error from server side error="Unauthorized: Invalid tunnel secret"'));
  /* Lo que contestó Cloudflare de verdad a una clave inventada */
  const real = '2026-12-22T16:32:44Z ERR Register tunnel error from server side error="Failed to get tunnel" connIndex=0 event=0 ip=198.41.200.13';
  assert.ok(keyRefused(real));
  assert.equal(refusedTwice([real.replace("Register tunnel error from server side", "failed to serve incoming request"), real]), false);
  assert.ok(refusedTwice([real, real]));
  assert.ok(!keyRefused("INF Registered tunnel connection"));

  let t = 0;
  const con = respuestas => ({ now: () => t, pause: async ms => { t += ms; }, probe: async () => respuestas.length > 1 ? respuestas.shift() : respuestas[0] });
  assert.equal(await fixedReady("x", "yo", con(["sin nombre", "sin ruta", "lista"])), "lista");
  assert.equal(await fixedReady("x", "yo", con(["sin mesa"])), "sin mesa");
  assert.equal(await fixedReady("x", "yo", con([null])), "lista", "si esta red no deja comprobarlo, se enseña");
  assert.equal(await fixedReady("x", "yo", { ...con(["lista"]), joined: () => false }), "sin conectar");
});

test("guardar, abrir, reconocerse por la puerta local y olvidar", { skip: process.platform === "win32" }, async () => {
  const datos = path.join(tmp, "datos"), falso = path.join(tmp, "cloudflared"), visto = path.join(tmp, "visto.json");
  const PORT = 26500 + Math.floor(Math.random() * 1500);
  await writeFile(falso, `#!/usr/bin/env node
require("fs").writeFileSync(${JSON.stringify(visto)}, JSON.stringify({ args: process.argv.slice(2), clave: process.env.TUNNEL_TOKEN || "" }));
if (require("fs").existsSync(${JSON.stringify(path.join(tmp, "rechaza"))})) for (let i = 0; i < 2; i++) console.error('ERR Register tunnel error from server side error="Failed to get tunnel" connIndex=0');
if (require("fs").existsSync(${JSON.stringify(path.join(tmp, "sale"))})) { console.error("Provided Tunnel token is not valid."); process.exit(1); }
setInterval(() => {}, 1000);
`);
  await chmod(falso, 0o755);
  let salida = "";
  const h = spawn(process.execPath, [path.join(ROOT, "server.js"), "--port", String(PORT), "--data", datos, "--pin", "123456", "--sin-novedades"], { env: { ...process.env, MESA_CLOUDFLARED: falso, MESA_RELEVO: "", MESA_APP: "", MESA_ID: "" } });
  h.stdout.on("data", d => { salida += d; }); h.stderr.on("data", d => { salida += d; });
  /* Con las cabeceras que haga falta: fetch no deja poner Host */
  const pide = (p, { body, headers = {}, port = PORT } = {}) => new Promise((r, no) => {
    const q = http.request({ host: "127.0.0.1", port, path: p, method: body ? "POST" : "GET", headers: { Host: "localhost:" + port, ...headers } }, x => { if (p === "/js/main.js") { x.resume(); return r(x.headers); } let t = ""; x.on("data", d => { t += d; }); x.on("end", () => r({ status: x.statusCode, id: x.headers["x-mesa"], texto: t, ...JSON.parse(t || "{}") })); });
    q.on("error", no); q.end(body ? JSON.stringify(body) : undefined);
  });
  const until = async fn => { for (let i = 0; i < 100; i++) { try { const x = await fn(); if (x) return x; } catch {} await wait(80); } throw new Error("se acabó el tiempo\n" + salida); };
  try {
    await until(async () => (await pide("/api/hello")).id);
    const { key } = await pide("/api/launcher/dm", { body: { pin: "123456" } });
    const guarda = (mas = {}, headers) => pide("/api/launcher/tunnel", { headers, body: { key, action: "save", host: "mesa.ejemplo.com", token: KEY, ...mas } });
    assert.equal((await guarda({ key: "" })).status, 403);
    for (const c of [{ "cf-connecting-ip": "1.2.3.4" }, { Host: "mesa.ejemplo.com" }, { Host: "192.168.1.4:8080" }]) assert.equal((await guarda({}, c)).status, 403, JSON.stringify(c));
    assert.equal((await guarda({ token: "mal" })).status, 400);
    assert.equal((await guarda()).status, 200);
    const cf = await until(async () => JSON.parse(await readFile(visto, "utf8")));
    assert.deepEqual(cf.args, ["tunnel", "--no-autoupdate", "run"]);
    assert.equal(cf.clave, KEY);

    /* La puerta fija es la misma Mesa, y solo existe en este ordenador */
    const fuera = await until(() => pide("/api/hello", { port: LOCAL_PORT }));
    assert.equal(fuera.id, (await pide("/api/hello")).id);

    assert.equal((await pide("/js/main.js", { port: LOCAL_PORT }))["cloudflare-cdn-cache-control"], "no-store", "tras actualizar no se sirven archivos viejos");

    const dm = await pide("/api/launcher?key=" + key), otro = await pide("/api/launcher");
    assert.deepEqual(dm.fixed, { host: "mesa.ejemplo.com", auto: true });
    assert.equal(dm.tunnel.state, "opening");
    assert.equal(otro.fixed, undefined);
    for (const x of [dm.texto, otro.texto, salida]) assert.ok(!x.includes(KEY), "la clave no sale nunca");
    assert.ok(readFileSync(path.join(datos, "internet.json"), "utf8").includes(KEY));

    await writeFile(path.join(tmp, "rechaza"), "1");
    assert.equal((await guarda({ token: "" })).status, 200);
    const mal = await until(async () => { const x = await pide("/api/hello"); return x.tunnel.state === "failed" && x; });
    assert.match(mal.tunnel.error, /no reconoce la clave/);

    /* Y si cloudflared se cierra solo por eso, tampoco se reintenta */
    await rm(path.join(tmp, "rechaza"));
    await writeFile(path.join(tmp, "sale"), "1");
    assert.equal((await guarda({ token: "" })).status, 200);
    assert.match((await until(async () => { const x = await pide("/api/hello"); return x.tunnel.state === "failed" && x; })).tunnel.error, /no reconoce la clave/);

    assert.equal((await pide("/api/launcher/tunnel", { body: { key, action: "forget" } })).status, 200);
    assert.equal((await pide("/api/launcher?key=" + key)).fixed, null);
    assert.equal((await pide("/api/hello")).tunnel.state, "off");
    assert.equal(readFixed(datos), null);
  } finally { h.kill("SIGTERM"); await Promise.race([new Promise(r => h.once("exit", r)), wait(4000)]); h.kill("SIGKILL"); }
});

test("la espera del código del DM no se salta inventando cabeceras en la red local", async () => {
  /* 127.0.0.2 como origen: para el servidor es otro equipo, no este ordenador */
  const datos = path.join(tmp, "pin"), PORT = 28000 + Math.floor(Math.random() * 1500);
  const h = spawn(process.execPath, [path.join(ROOT, "server.js"), "--port", String(PORT), "--data", datos, "--pin", "123456", "--sin-novedades"], { env: { ...process.env, MESA_RELEVO: "", MESA_APP: "", MESA_ID: "" } });
  const intenta = (host, headers = {}, localAddress) => new Promise((r, no) => {
    const q = http.request({ host, localAddress, port: PORT, path: "/api/launcher/dm", method: "POST", headers }, x => { x.resume(); x.on("end", () => r(x.statusCode)); });
    q.on("error", no); q.end(JSON.stringify({ pin: "000000" }));
  });
  try {
    for (let i = 0; ; i++) { try { await intenta("127.0.0.1", { "cf-connecting-ip": "203.0.113.1" }); break; } catch { if (i > 100) throw new Error("no arranca"); await wait(80); } }
    /* Desde la red local, cambiar la cabecera en cada intento no da intentos nuevos */
    const red = [];
    for (let i = 0; i < 6; i++) red.push(await intenta("127.0.0.1", { "x-forwarded-for": `198.51.100.${i}` }, "127.0.0.2"));
    assert.deepEqual(red, [403, 403, 403, 403, 403, 429]);
    /* Por el túnel sí cuenta cada visitante: el de antes ya espera, otro no */
    const tunel = [];
    for (let i = 0; i < 5; i++) tunel.push(await intenta("127.0.0.1", { "cf-connecting-ip": "203.0.113.1" }));
    assert.deepEqual(tunel, [403, 403, 403, 403, 429], "contando el intento de arranque");
    assert.equal(await intenta("127.0.0.1", { "cf-connecting-ip": "203.0.113.2" }), 403);
  } finally { h.kill("SIGTERM"); await Promise.race([new Promise(r => h.once("exit", r)), wait(4000)]); h.kill("SIGKILL"); }
});
