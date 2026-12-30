/* La dirección fija con dominio propio: lo que se pega, lo que se guarda, por
   qué no funciona y el recorrido completo con un cloudflared de mentira */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { spawn } from "node:child_process";
import http from "node:http";
import net from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { brotliDecompressSync, gunzipSync } from "node:zlib";
import { clientKey, loopback } from "../servidor/quien.js";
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

test("pedir una carpeta como si fuera una imagen no tumba el servidor", async () => {
  const PORT = 24500 + Math.floor(Math.random() * 1500), base = "http://127.0.0.1:" + PORT;
  const h = spawn(process.execPath, [path.join(ROOT, "server.js"), "--port", String(PORT), "--data", path.join(tmp, "img"), "--sin-novedades"], { stdio: "ignore", env: { ...process.env, MESA_RELEVO: "", MESA_APP: "", MESA_ID: "" } });
  try {
    for (let i = 0; i < 100 && !(await fetch(base + "/api/hello").catch(() => null)); i++) await wait(80);
    for (const ruta of ["/img/", "/img/.", "/js/map.js%00", "/" + "a".repeat(300)]) assert.equal((await fetch(base + ruta)).status, 404, ruta);
    assert.equal((await fetch(base + "/api/hello")).status, 200);
  } finally {
    h.kill();
  }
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

test("la espera del código del DM no se salta inventando cabeceras en la red local", () => {
  const pide = (remoteAddress, headers = {}) => ({ socket: { remoteAddress }, headers });
  /* En la red local cuenta la dirección real, cambie lo que cambie la cabecera */
  for (let i = 0; i < 6; i++) assert.equal(clientKey(pide("192.168.1.50", { "x-forwarded-for": `198.51.100.${i}` })), "192.168.1.50");
  assert.equal(loopback(pide("192.168.1.50")), false);
  /* Por el túnel, que llega desde este ordenador, cada visitante cuenta aparte */
  for (const local of ["127.0.0.1", "::ffff:127.0.0.1", "::1"]) {
    assert.equal(loopback(pide(local)), true, local);
    assert.equal(clientKey(pide(local, { "cf-connecting-ip": "203.0.113.1" })), "203.0.113.1", local);
  }
  assert.equal(clientKey(pide("127.0.0.1", { "x-forwarded-for": "203.0.113.2, 10.0.0.1" })), "203.0.113.2");
  assert.equal(clientKey(pide("127.0.0.1")), "127.0.0.1");
});

test("un Host imposible o un JSON roto contestan 400 sin tumbar el servidor", async () => {
  const datos = path.join(tmp, "entrada"), PORT = 28200 + Math.floor(Math.random() * 1500);
  let salida = "";
  const h = spawn(process.execPath, [path.join(ROOT, "server.js"), "--port", String(PORT), "--data", datos, "--pin", "123456", "--sin-novedades"],
    { env: { ...process.env, MESA_RELEVO: "", MESA_APP: "", MESA_ID: "", MESA_SIN_NOVEDADES: "1" }, stdio: ["ignore", "pipe", "pipe"] });
  h.stdout.on("data", d => { salida += d; }); h.stderr.on("data", d => { salida += d; });
  const base = `http://127.0.0.1:${PORT}`;
  try {
    for (let i = 0; i < 100; i++) {
      try { if ((await fetch(base + "/api/hello")).ok) break; } catch {}
      await wait(60);
    }
    const hello = await fetch(base + "/api/hello");
    assert.equal(hello.status, 200, salida);
    assert.equal(hello.headers.get("x-content-type-options"), "nosniff");

    for (const ruta of ["/api/join", "/api/op", "/api/launcher/dm", "/api/leave"]) {
      for (const body of ["{", "null", "[]", "1", '"x"']) {
        const res = await fetch(base + ruta, { method: "POST", headers: { "Content-Type": "application/json" }, body });
        assert.equal(res.status, 400, `${ruta} ${body}`);
        assert.match((await res.json()).error, /no válida/i, `${ruta} ${body}`);
      }
    }
    assert.equal((await fetch(base + "/api/hello")).status, 200, "el servidor sigue en pie tras los cuerpos no válidos");
    const vacio = await fetch(base + "/api/leave", { method: "POST", headers: { "Content-Type": "application/json" }, body: "" });
    assert.equal(vacio.status, 200, "un cuerpo vacío se lee como objeto vacío");
    assert.deepEqual(await vacio.json(), { ok: false });
    assert.equal((await fetch(base + "/js/no-existe.js")).status, 404);

    const pideCrudo = (ruta, headers = {}) => new Promise((resolve, reject) => {
      const req = http.request({ host: "127.0.0.1", port: PORT, path: ruta, method: "GET", headers: { Host: "localhost:" + PORT, ...headers } }, r => {
        const trozos = [];
        r.on("data", d => trozos.push(d));
        r.on("end", () => resolve({ status: r.statusCode, headers: r.headers, body: Buffer.concat(trozos) }));
      });
      req.on("error", reject);
      req.end();
    });
    const original = await readFile(path.join(ROOT, "public/js/main.js"));
    const gz = await pideCrudo("/js/main.js", { "Accept-Encoding": "gzip" });
    assert.equal(gz.status, 200);
    assert.equal(gz.headers["content-encoding"], "gzip");
    assert.equal(gz.headers.vary, "Accept-Encoding");
    assert.equal(gz.headers["cache-control"], "no-cache");
    assert.equal(gz.headers["cloudflare-cdn-cache-control"], "no-store");
    assert.ok(gz.headers.etag);
    assert.deepEqual(gunzipSync(gz.body), original);

    const br = await pideCrudo("/js/main.js", { "Accept-Encoding": "gzip, br" });
    assert.equal(br.status, 200);
    assert.equal(br.headers["content-encoding"], "br");
    assert.equal(br.headers.vary, "Accept-Encoding");
    assert.equal(br.headers.etag, gz.headers.etag);
    assert.deepEqual(brotliDecompressSync(br.body), original);

    const brCero = await pideCrudo("/js/main.js", { "Accept-Encoding": "br;q=0, gzip" });
    assert.equal(brCero.status, 200);
    assert.equal(brCero.headers["content-encoding"], "gzip");
    assert.equal(brCero.headers.etag, gz.headers.etag);
    assert.deepEqual(gunzipSync(brCero.body), original);

    const sinCompresion = await pideCrudo("/js/main.js", { "Accept-Encoding": "br;q=0" });
    assert.equal(sinCompresion.status, 200);
    assert.equal(sinCompresion.headers["content-encoding"], undefined);
    assert.deepEqual(sinCompresion.body, original);

    const igual = await pideCrudo("/js/main.js", { "Accept-Encoding": "br", "If-None-Match": br.headers.etag });
    assert.equal(igual.status, 304);
    assert.equal(igual.headers.etag, br.headers.etag);
    assert.equal(igual.headers.vary, "Accept-Encoding");
    assert.equal(igual.body.length, 0);

    const status = await new Promise((resolve, reject) => {
      const sock = net.connect(PORT, "127.0.0.1", () => sock.write("GET /api/hello HTTP/1.1\r\nHost: a b\r\nConnection: close\r\n\r\n"));
      let data = "";
      sock.on("data", d => { data += d; });
      sock.on("end", () => resolve(Number((data.match(/^HTTP\/1\.1 (\d+)/) || [])[1])));
      sock.on("error", reject);
    });
    assert.equal(status, 400);
    assert.equal((await fetch(base + "/api/hello")).status, 200, "el servidor sigue en pie");
  } finally { h.kill("SIGTERM"); await Promise.race([new Promise(r => h.once("exit", r)), wait(4000)]); h.kill("SIGKILL"); }
});
