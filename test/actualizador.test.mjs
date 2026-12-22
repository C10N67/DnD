/* El actualizador de punta a punta: un Mesa de verdad en una carpeta aparte y
   un «GitHub» de mentira que ofrece una versión más nueva. */

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { cp, mkdtemp, mkdir, rm, readFile, writeFile, readdir } from "node:fs/promises";
import { createServer } from "node:http";
import { gzipSync } from "node:zlib";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cmpVersion } from "../servidor/actualizador.js";
import { readTar } from "../servidor/tar.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const BIG = /[\\/]public[\\/](sonidos|art|tex|vendor|icons|fonts)([\\/]|$)/;
const wait = ms => new Promise(r => setTimeout(r, ms));

function tarFile(name, body) {
  const h = Buffer.alloc(512);
  h.write(name.slice(0, 100), 0);
  h.write("0000644\0", 100); h.write("0000000\0", 108); h.write("0000000\0", 116);
  h.write(body.length.toString(8).padStart(11, "0") + "\0", 124);
  h.write("00000000000\0", 136); h.write("        ", 148); h.write("0", 156); h.write("ustar\0" + "00", 257);
  h.write([...h].reduce((a, b) => a + b, 0).toString(8).padStart(6, "0") + "\0 ", 148);
  return Buffer.concat([h, body, Buffer.alloc((512 - body.length % 512) % 512)]);
}
async function walk(dir, base = dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...await walk(f, base)); else out.push(path.relative(base, f).split(path.sep).join("/"));
  }
  return out;
}

let tmp, app, origin, originPort, child, tarball, latest = "99.0.0";
const PORT = 18000 + Math.floor(Math.random() * 1500);
const url = p => `http://127.0.0.1:${PORT}${p}`;
const post = async (p, body) => (await fetch(url(p), { method: "POST", body: JSON.stringify(body) })).json();

/* Lo que «hay en main»: esta misma aplicación con otra versión y los cambios que se pidan */
async function release(version, edits = {}) {
  latest = version;
  const parts = [];
  for (const f of await walk(app)) {
    if (f.startsWith("data/")) continue;
    let body = await readFile(path.join(app, f));
    if (f === "package.json") body = Buffer.from(JSON.stringify({ ...JSON.parse(body), version }));
    if (edits[f]) body = Buffer.from(edits[f](body.toString()));
    parts.push(tarFile("DnD-main/" + f, body));
  }
  parts.push(tarFile("DnD-main/public/novisimo.txt", Buffer.from("hola")));
  parts.push(tarFile("DnD-main/data/campanas.json", Buffer.from("{}")));       // nunca se debe tocar
  parts.push(tarFile("DnD-main/../fuera.txt", Buffer.from("mal")));
  tarball = gzipSync(Buffer.concat([...parts, Buffer.alloc(1024)]), { level: 1 });
}
async function until(fn, ms = 30000) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) { try { last = await fn(); if (last) return last; } catch {} await wait(150); }
  throw new Error("se acabó el tiempo");
}
async function boot() {
  child = spawn(process.execPath, ["server.js", "--port", String(PORT), "--pin", "4321"], { cwd: app, env: { ...process.env, MESA_ORIGEN: `http://127.0.0.1:${originPort}`, MESA_RELEVO: "" }, stdio: "pipe" });
  child.out = "";
  child.stdout.on("data", d => { child.out += d; });
  child.stderr.on("data", d => { child.out += d; });
  await until(async () => (await fetch(url("/api/launcher"))).ok);
}
async function halt() {
  if (!child || child.exitCode !== null) return;
  const gone = new Promise(r => child.once("exit", r));
  child.kill("SIGTERM");
  await gone;
}
const update = async key => (await (await fetch(url("/api/launcher?key=" + key))).json()).update;

before(async () => {
  tmp = await mkdtemp(path.join(tmpdir(), "mesa-act-"));
  app = path.join(tmp, "mesa");
  await mkdir(app);
  for (const f of ["server.js", "package.json", "servidor", "public"]) await cp(path.join(ROOT, f), path.join(app, f), { recursive: true, filter: s => !BIG.test(s) });
  origin = createServer((req, res) => {
    if (req.url === "/raw/package.json") return res.end(JSON.stringify({ version: latest }));
    if (req.url === "/raw/public/novedades.json") return res.end(JSON.stringify({ versiones: [{ version: latest, titulo: { es: "Nueva" }, cambios: [] }, { version: "0.0.1", cambios: [] }] }));
    if (req.url === "/tar") { res.writeHead(200, { "Content-Length": tarball.length }); return res.end(tarball); }
    res.writeHead(404); res.end("{}");
  });
  await new Promise(r => origin.listen(0, "127.0.0.1", r));
  originPort = origin.address().port;
});
after(async () => { await halt(); origin.close(); await rm(tmp, { recursive: true, force: true }); });

test("versiones y tar: se compara por números y nada se sale de la carpeta", () => {
  assert.equal(cmpVersion("2.31.0", "2.9.9"), 1);
  assert.equal(cmpVersion("2.31.0", "2.31.0"), 0);
  assert.equal(cmpVersion("2.3.0", "2.31.0"), -1);
  const files = readTar(Buffer.concat([tarFile("r/a.txt", Buffer.from("x")), tarFile("r/../../b", Buffer.from("x")), tarFile("r//c", Buffer.from("x")), Buffer.alloc(1024)]));
  assert.deepEqual(files.map(f => f.path), ["a.txt"]);
  assert.throws(() => readTar(tarFile("r/a.txt", Buffer.alloc(4000)).subarray(0, 1500)), /incompleta/);
});

test("ve la versión nueva, la instala y sigue la partida donde estaba", { timeout: 90000 }, async () => {
  await release("99.0.0");
  await boot();
  assert.equal((await post("/api/launcher/dm", { pin: "0" })).key, undefined);
  const { key } = await post("/api/launcher/dm", { pin: "4321" });
  const seen = (await post("/api/launcher/update", { key, action: "check" })).update;
  assert.equal(seen.state, "new");
  assert.equal(seen.kind, "version");
  assert.deepEqual(seen.notes.map(n => n.version), ["99.0.0"], "solo las notas de lo que aún no tiene");
  assert.equal((await fetch(url("/api/launcher/update"), { method: "POST", body: JSON.stringify({ key: "x", action: "install" }) })).status, 403);

  const me = await post("/api/join", { role: "dm", name: "DM", pin: "4321" });
  await post("/api/op", { token: me.token, ops: [{ type: "char.add", char: { kind: "pc", name: "Aria", items: [{ name: "Daga" }] } }] });
  await post("/api/launcher/update", { key, action: "install" });
  await until(async () => (await (await fetch(url("/api/launcher"))).json()).version === "99.0.0");
  const after = await (await fetch(url("/api/launcher?key=" + key))).json();
  assert.equal(after.dm, true, "la llave del DM sigue valiendo");
  assert.deepEqual(after.campaigns[0].players.map(p => p.name), ["Aria"]);
  assert.equal(after.update.installed.to, "99.0.0");
  assert.equal((await (await fetch(url("/api/ping?token=" + me.token))).json()).ok, true, "quien estaba dentro sigue dentro");
  assert.ok((await readdir(path.join(app, "data", "copias"))).length === 1, "hay copia de seguridad");
  assert.equal(await readFile(path.join(app, "public", "novisimo.txt"), "utf8"), "hola");
  assert.ok(JSON.parse(await readFile(path.join(app, "data", "campanas.json"), "utf8")).campaigns, "los datos no los toca la descarga");
  assert.equal(child.exitCode, null, "la ventana sigue abierta");
});

test("un archivo importado no puede colar una página web entre las imágenes", async () => {
  const { key } = await post("/api/launcher/dm", { pin: "4321" });
  const bad = "aaaaaaaaaaaaaaaa.html", good = "bbbbbbbbbbbbbbbb.webp", b64 = Buffer.from("<script>1</script>").toString("base64");
  const res = await fetch(url("/api/launcher/import?into=&key=" + key), { method: "POST", body: JSON.stringify({ mesa: "mesa-campana", contenido: "todo",
    doc: { chars: [{ kind: "pc", name: "Mala", avatarId: bad }, { kind: "pc", name: "Buena", avatarId: good }], maps: [] },
    imagenes: { [bad]: { mime: "image/webp", b64 }, [good]: { mime: "image/webp", b64 }, "cccccccccccccccc.html": { mime: "text/html", b64 } } }) });
  const { id } = await res.json();
  const files = await readdir(path.join(app, "data", "images"));
  assert.ok(files.includes(good));
  assert.deepEqual(files.filter(f => !/\.webp$/.test(f)), []);
  await post("/api/launcher/op", { key, type: "remove", id });
});

test("si la versión nueva perdería algo, se para y lo cuenta", { timeout: 90000 }, async () => {
  /* Una versión que ya no sabe qué es el inventario */
  await release("99.1.0", { "public/js/schema.js": s => s.replace("export function migrate(raw) {", "export function migrate(raw) {\n  const d = migrate0(raw); d.chars.forEach(c => { delete c.items; }); return d;\n}\nfunction migrate0(raw) {") });
  const { key } = await post("/api/launcher/dm", { pin: "4321" });
  await post("/api/launcher/update", { key, action: "check" });
  await post("/api/launcher/update", { key, action: "install" });
  const up = await until(async () => { const u = await update(key); return u.state === "confirm" && u; });
  assert.deepEqual(up.report.games[0].lost, [{ part: "personajes", field: "items", n: 1, names: ["Aria"] }]);
  await post("/api/launcher/update", { key, action: "cancel" });
  assert.equal((await update(key)).state, "new");
  assert.equal(JSON.parse(await readFile(path.join(app, "package.json"), "utf8")).version, "99.0.0", "no se ha instalado nada");
});

test("si la versión nueva no arranca, vuelve la anterior sola", { timeout: 90000 }, async () => {
  await release("99.2.0", { "servidor/relevo.js": s => s + "\nthrow new Error('rota');\n" });
  const { key } = await post("/api/launcher/dm", { pin: "4321" });
  await post("/api/launcher/update", { key, action: "check" });
  await post("/api/launcher/update", { key, action: "install" });
  await until(() => /no ha arrancado/.test(child.out));
  const back = await until(async () => { const d = await (await fetch(url("/api/launcher?key=" + key))).json(); return d.version === "99.0.0" && d; });
  assert.equal(back.update.installed.failed, true);
  assert.deepEqual(back.campaigns[0].players.map(p => p.name), ["Aria"]);
  await halt();
});
