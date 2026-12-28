/* Mesa desde el icono, sin instalar: el acceso directo, el pase de la ventana y
   el recorrido completo con un navegador de mentira */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { execFileSync, spawn } from "node:child_process";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { lnk } from "../servidor/acceso.js";
import { findBrowser, folderId, keeper } from "../servidor/ventana.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const wait = ms => new Promise(r => setTimeout(r, ms));
let tmp;
before(async () => { tmp = await mkdtemp(path.join(tmpdir(), "mesa-ventana-")); });
after(() => rm(tmp, { recursive: true, force: true }));

test("el acceso directo lleva la ruta entera, también con acentos", () => {
  const b = lnk({ target: "C:\\Señor\\node.exe", args: '"C:\\Señor\\ventana.js"', dir: "C:\\Señor", icon: "C:\\Señor\\mesa.ico", name: "Mesa", minimized: true });
  assert.equal(b.readUInt32LE(0), 76);
  assert.equal(b.readUInt32LE(60), 7);
  /* Los elementos: Este equipo, C:\\, Señor y node.exe, con su nombre entero */
  const names = [];
  for (let q = 78; b.readUInt16LE(q); q += b.readUInt16LE(q)) {
    const it = b.subarray(q, q + b.readUInt16LE(q));
    if ((it[2] & 0xf0) !== 0x30) continue;
    const e = it.readUInt16LE(it.length - 2);
    assert.equal(it.readUInt32LE(e + 4), 0xbeef0004);
    assert.equal(e + it.readUInt16LE(e), it.length);
    names.push(it.subarray(e + 20, it.length - 4).toString("utf16le"));
  }
  assert.deepEqual(names, ["Señor", "node.exe"]);
  const info = 78 + b.readUInt16LE(76), size = b.readUInt32LE(info), at = info + b.readUInt32LE(info + 28);
  assert.equal(b.subarray(at, at + 34).toString("utf16le"), "C:\\Señor\\node.exe");
  let p = info + size;
  const next = () => { const n = b.readUInt16LE(p), s = b.subarray(p + 2, p + 2 + n * 2).toString("utf16le"); p += 2 + n * 2; return s; };
  assert.deepEqual([next(), next(), next(), next()], ["Mesa", "C:\\Señor", '"C:\\Señor\\ventana.js"', "C:\\Señor\\mesa.ico"]);
  assert.equal(b.length, p + 4);
});

test("se prefiere Edge, y Chrome si no está", () => {
  const env = { "ProgramFiles(x86)": "X86", ProgramFiles: "PF", LOCALAPPDATA: "LA" };
  const edge = path.join("X86", "Microsoft", "Edge", "Application", "msedge.exe"), chrome = path.join("PF", "Google", "Chrome", "Application", "chrome.exe");
  assert.equal(findBrowser(env, f => f === edge || f === chrome), edge);
  assert.equal(findBrowser(env, f => f === chrome), chrome);
  assert.equal(findBrowser(env, () => false), "");
});

test("se cierra solo cuando no queda nadie un rato seguido", () => {
  let t = 1000;
  const k = keeper({ grace: 10000, now: () => t }), nadie = { window: false, here: 0, players: 0 };
  assert.ok(k({ ...nadie, window: true }));
  assert.ok(k(nadie)); t += 9000; assert.ok(k(nadie));
  assert.ok(k({ ...nadie, here: 1 })); t += 9000;
  assert.ok(k(nadie)); t += 9000; assert.ok(k(nadie));
  assert.ok(k({ ...nadie, players: 2 })); t += 60000; assert.ok(k(nadie));
  t += 10000; assert.equal(k(nadie), false);
});

test("abrir, entrar con el pase, no abrir dos y cerrar guardando", { skip: process.platform === "win32" }, async () => {
  const datos = path.join(tmp, "datos"), falso = path.join(tmp, "navegador"), visto = path.join(tmp, "visto.txt");
  const PORT = 28500 + Math.floor(Math.random() * 1000);
  await writeFile(falso, `#!/usr/bin/env node
require("fs").appendFileSync(${JSON.stringify(visto)}, JSON.stringify(process.argv.slice(2)) + "\\n");
setInterval(() => { if (require("fs").existsSync(${JSON.stringify(path.join(tmp, "cierra"))})) process.exit(0); }, 50);
`);
  await chmod(falso, 0o755);
  const env = { ...process.env, MESA_DATOS: datos, MESA_PUERTO: String(PORT), MESA_NAVEGADOR: falso, MESA_PERFIL: tmp, MESA_SIN_NOVEDADES: "1", MESA_RELEVO: "", MESA_APP: "", MESA_ID: "" };
  const abrir = () => { const p = spawn(process.execPath, [path.join(ROOT, "servidor", "ventana.js"), "--fondo"], { env, stdio: "ignore" }); p.fin = new Promise(r => p.once("exit", r)); return p; };
  const pide = (p, { body, headers = {} } = {}) => new Promise((r, no) => {
    const q = http.request({ host: "127.0.0.1", port: PORT, path: p, method: body ? "POST" : "GET", headers: { Host: "localhost:" + PORT, ...headers } }, x => { let t = ""; x.on("data", d => { t += d; }); x.on("end", () => r({ status: x.statusCode, carpeta: x.headers["x-mesa-carpeta"], ...JSON.parse(t || "{}") })); });
    q.on("error", no); q.end(body ? JSON.stringify(body) : undefined);
  });
  const vistos = () => existsSync(visto) ? readFileSync(visto, "utf8").trim().split("\n").map(JSON.parse) : [];
  const until = async fn => { for (let i = 0; i < 150; i++) { try { const x = await fn(); if (x) return x; } catch {} await wait(80); } throw new Error("se acabó el tiempo"); };
  const uno = abrir();
  try {
    const url = (await until(() => vistos()[0])).find(a => a.startsWith("--app=")).slice(6);
    const pass = /#ventana=([0-9a-f]{36})$/.exec(url)[1];
    const orden = (action, mas = {}) => pide("/api/launcher/ventana", { body: { pass, action }, ...mas });
    const { pin } = await orden("codigo");
    assert.match(pin, /^\d{6}$/);
    assert.ok((await pide("/api/launcher/dm", { body: { pin } })).key);
    assert.equal((await pide("/api/launcher/ventana", { body: { pass: "x", action: "codigo" } })).status, 403);
    for (const headers of [{ "cf-connecting-ip": "1.2.3.4" }, { Host: "192.168.1.3:8080" }]) {
      const x = await orden("codigo", { headers });
      assert.equal(x.status, 403); assert.equal(x.pin, undefined);
      assert.equal((await pide("/api/hello", { headers })).carpeta, undefined);
    }
    assert.equal((await pide("/api/hello")).carpeta, folderId(datos));

    /* Abrir otra vez el icono: otra ventana sobre el mismo servidor */
    assert.equal(await abrir().fin, 0);
    await until(() => vistos().length === 2);
    assert.equal(vistos()[1].find(a => a.startsWith("--app=")).slice(6), url);

    /* La página cuenta como ventana aunque el navegador ya no esté */
    const sse = http.get({ host: "127.0.0.1", port: PORT, path: "/api/launcher/stream", headers: { Host: "localhost:" + PORT } }, r => r.resume());
    sse.on("error", () => {});
    await until(async () => (await orden("gente")).here === 1);
    sse.destroy();
    await until(async () => (await orden("gente")).here === 0);

    /* Si el servidor se cae a media partida, vuelve solo en el mismo sitio */
    const hijo = () => execFileSync("pgrep", ["-P", String(uno.pid), "-f", "server.js"], { encoding: "utf8" }).trim();
    const antes = hijo();
    process.kill(+antes, "SIGKILL");
    await until(async () => hijo() !== antes && (await orden("gente")).ok);

    await orden("cerrar");
    await writeFile(path.join(tmp, "cierra"), "1");
    assert.equal(await Promise.race([uno.fin, wait(9000).then(() => "sigue")]), 0);
    assert.ok(existsSync(path.join(datos, "campanas.json")));
    assert.equal(existsSync(path.join(datos, "ventana.json")), false);
    assert.match(await readFile(path.join(datos, "registro.txt"), "utf8"), /cerrada/);
  } finally { uno.kill("SIGKILL"); await writeFile(path.join(tmp, "cierra"), "1"); }
});
