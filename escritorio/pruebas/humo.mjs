/* Prueba la aplicación instalada, de verdad, como la usaría un DM:

     node escritorio/pruebas/humo.mjs <ruta a Mesa.exe> <carpeta de capturas> [argumentos]

   Abre la ventana, comprueba que entra como DM sin pedir nada, abre la
   dirección de internet, se actualiza a una versión de mentira, cierra, vuelve
   a abrir y mira que todo siga ahí. Con el instalador a mano, también la
   desinstala desde el launcher. Corre en Windows en cada cambio. */

import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { cp, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { promises as dns } from "node:dns";
import { createServer } from "node:http";
import https from "node:https";
import { tmpdir } from "node:os";
import path from "node:path";

const [exe, capturas, ...mas] = process.argv.slice(2);
const WIN = process.platform === "win32", PUERTO = 18480, CDP = 18481;
const wait = ms => new Promise(r => setTimeout(r, ms));
async function until(que, fn, ms = 30000) {
  const end = Date.now() + ms;
  let ultimo = "";
  while (Date.now() < end) { try { const x = await fn(); if (x) return x; } catch (e) { if (e.ya) throw e; ultimo = e.message; } await wait(150); }
  throw new Error(`Se acabó el tiempo: ${que}. ${ultimo}`);
}
const bien = que => console.log("  bien  " + que);
const api = async (p, body) => (await fetch(`http://127.0.0.1:${PUERTO}${p}`, body && { method: "POST", body: JSON.stringify(body) })).json();

/* Con espacios y acentos, como tantos usuarios de Windows */
const tmp = await mkdtemp(path.join(tmpdir(), "mesa-humo-"));
const casa = path.join(tmp, "Señor de las Mazmorras", "Mesa");
await mkdir(casa, { recursive: true });
await mkdir(capturas, { recursive: true });

/* ---------- Un GitHub de mentira con una versión nueva ---------- */
let tar = null, ultima = "0.0.1";
const origen = createServer((req, res) => {
  if (req.url === "/raw/package.json") return res.end(JSON.stringify({ version: ultima }));
  if (req.url === "/raw/public/novedades.json") return res.end(JSON.stringify({ versiones: [{ version: ultima, titulo: { es: "Nueva" }, cambios: [] }] }));
  if (req.url === "/tar" && tar) { res.writeHead(200, { "Content-Length": tar.length }); return res.end(tar); }
  res.writeHead(404); res.end("{}");
});
await new Promise(r => origen.listen(0, "127.0.0.1", r));

/* ---------- La ventana, por el protocolo de Chrome ---------- */
let abierta = null;
function abrir() {
  const p = spawn(exe, [...mas, `--remote-debugging-port=${CDP}`], { stdio: "inherit", env: { ...process.env, ELECTRON_RUN_AS_NODE: undefined, MESA_CASA: casa, MESA_PRUEBAS: "1", MESA_PUERTO: String(PUERTO), MESA_ORIGEN: `http://127.0.0.1:${origen.address().port}` } });
  p.fin = new Promise(r => p.once("exit", (c, s) => r(c ?? s)));
  return p;
}
async function pagina() {
  const t = await until("la ventana enseña Mesa", async () => (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(x => x.type === "page" && x.url.startsWith(`http://localhost:${PUERTO}/`)), 60000);
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((r, no) => { ws.onopen = r; ws.onerror = no; });
  let n = 0;
  const espera = new Map();
  ws.onmessage = m => { const d = JSON.parse(m.data); if (espera.has(d.id)) { espera.get(d.id)(d); espera.delete(d.id); } };
  const pide = (method, params = {}) => new Promise(r => { const id = ++n; espera.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
  return {
    js: async code => { const d = await pide("Runtime.evaluate", { expression: code, awaitPromise: true, returnByValue: true }); if (d.result.exceptionDetails) throw new Error(JSON.stringify(d.result.exceptionDetails)); return d.result.result.value; },
    foto: async nombre => { const d = await pide("Page.captureScreenshot", { format: "png" }); await writeFile(path.join(capturas, nombre + ".png"), Buffer.from(d.result.data, "base64")); },
    fin: () => ws.close()
  };
}
/* Como pulsar la X. En Windows, taskkill sin /F manda justo ese aviso */
async function cerrar(p) {
  if (WIN) execFileSync("taskkill", ["/PID", String(p.pid)]); else p.kill("SIGTERM");
  assert.equal(await Promise.race([p.fin, wait(25000).then(() => "sigue abierta")]), 0);
  await until("no queda el servidor", async () => { try { await api("/api/hello"); return false; } catch { return true; } });
}

try {
  let t0 = Date.now();
  abierta = abrir();
  let w = await pagina();
  bien(`se abre en ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  await until("el DM entra sin código", () => w.js(`!!document.querySelector('[data-act="new"]') && !document.querySelector("#pin")`));
  assert.equal(await w.js("typeof require + typeof process"), "undefinedundefined");
  await wait(2500);
  await w.foto("1-launcher");
  bien("entra como DM sin teclear el código");
  const pin = JSON.parse(readFileSync(path.join(casa, "partidas", "campanas.json"), "utf8")).pin;
  const { key } = await api("/api/launcher/dm", { pin });
  const { id } = await api("/api/launcher/op", { key, type: "create", title: "La mina perdida" });
  assert.ok(id);

  const otra = abrir();
  assert.notEqual(await Promise.race([otra.fin, wait(20000).then(() => "sigue")]), "sigue");
  bien("abrirla dos veces no arranca dos");

  /* Una dirección fija con una clave inventada: Cloudflare la rechaza de verdad */
  const falsa = Buffer.from(JSON.stringify({ a: "0".repeat(32), t: "11111111-2222-4333-8444-555555555555", s: Buffer.from("una clave inventada para probar..").toString("base64") })).toString("base64");
  await api("/api/launcher/tunnel", { key, action: "save", host: "mesa.example.com", token: falsa, auto: false });
  try {
    const x = await until("Cloudflare contesta a la clave", async () => { const h = await api("/api/hello"); return h.tunnel.state === "failed" && h; }, 60000);
    if (/no reconoce la clave/.test(x.tunnel.error)) bien("una clave que no vale se explica al momento");
    else console.log("  AVISO  Cloudflare rechaza la clave con otro motivo: " + x.tunnel.error);
  } catch (e) { console.log("  AVISO  sin comprobar la clave: " + e.message); }
  assert.ok(!readFileSync(path.join(casa, "registro.txt"), "utf8").includes(falsa), "la clave no sale en el registro");
  await api("/api/launcher/tunnel", { key, action: "forget" });
  assert.equal(existsSync(path.join(casa, "partidas", "internet.json")), false);

  /* Depende de internet y de Cloudflare: se cuenta, pero no tumba la prueba */
  const t2 = Date.now();
  await api("/api/launcher/tunnel", { key, action: "open" });
  await w.js(`document.querySelector('[data-tab="entrar"]').click()`);
  try {
    const i = await until("la dirección de internet", async () => { const x = await api("/api/hello"); if (x.tunnel.state === "failed") throw Object.assign(new Error(x.tunnel.error), { ya: true }); return x.publicUrl && x; }, 920000);
    console.log(`        la dirección tarda ${((Date.now() - t2) / 1000).toFixed(1)} s en salir`);
    await wait(600);
    await w.foto("2-internet");
    /* Con un DNS público: el de estas máquinas guarda un buen rato el «no existe» */
    const publico = new dns.Resolver({ timeout: 3000, tries: 1 });
    publico.setServers(["1.1.1.1", "8.8.8.8"]);
    const casa1 = new URL(i.publicUrl).hostname;
    const t1 = Date.now();
    const fuera = await until("responde desde fuera", async () => {
      const [ip] = await publico.resolve4(casa1);
      return await new Promise((r, no) => https.get({ host: ip, servername: casa1, headers: { Host: casa1 }, path: "/api/hello", timeout: 5000 }, res => { res.resume(); if (res.statusCode === 200 && res.headers["x-mesa"]) r(true); else no(new Error("HTTP " + res.statusCode)); }).on("error", no).on("timeout", function () { this.destroy(new Error("tarda demasiado")); }));
    }, 50000);
    assert.ok(fuera);
    bien(`se juega por internet; responde ${((Date.now() - t1) / 1000).toFixed(1)} s después de enseñar la dirección`);
  } catch (e) { console.log("  AVISO  sin comprobar el túnel: " + e.message); await w.foto("2-internet"); }
  await api("/api/launcher/tunnel", { key, action: "close" });

  /* Actualizarse con la aplicación abierta: es lo que hace el launcher */
  const nueva = path.join(tmp, "sale", "DnD-main");
  await cp(path.join(casa, "juego"), nueva, { recursive: true });
  await writeFile(path.join(nueva, "package.json"), JSON.stringify({ ...JSON.parse(await readFile(path.join(nueva, "package.json"), "utf8")), version: "99.0.0" }));
  await writeFile(path.join(nueva, "server.js"), (await readFile(path.join(nueva, "server.js"), "utf8")) + "\n// 99\n");
  execFileSync("tar", ["--format=ustar", "-czf", "nueva.tgz", "-C", "sale", "DnD-main"], { cwd: tmp });
  tar = await readFile(path.join(tmp, "nueva.tgz"));
  ultima = "99.0.0";
  const estado = async (accion, mas = {}) => (await api("/api/launcher/update", { key, action: accion, ...mas })).update;
  assert.equal((await estado("check")).state, "new");
  t0 = Date.now();
  await estado("install");
  await until("la versión nueva en marcha", async () => {
    const x = await api("/api/launcher?key=" + key);
    if (x.update && x.update.error) { console.log(x.update); throw new Error(x.update.error); }
    return x.version === "99.0.0";
  }, 90000);
  const vista = `JSON.stringify({ url: location.href, estado: document.readyState, nacio: performance.timeOrigin, textos: document.body ? document.body.innerText.slice(0, 300) : "" })`;
  await until("la ventana vuelve sola con la versión nueva", () => w.js(`performance.timeOrigin > ${t0} && document.readyState === "complete" && !!document.querySelector('[data-act="new"]') && !!document.querySelector(".lz-update.done")`))
    .catch(async e => { console.log("La ventana:", await w.js(vista).catch(x => x.message)); await w.foto("fallo"); throw e; });
  bien("se actualiza desde el launcher sin cerrar la aplicación");
  await wait(1500);
  await w.foto("3-actualizada");
  w.fin();
  await cerrar(abierta);
  bien("se cierra del todo, también el servidor nuevo");

  abierta = abrir();
  w = await pagina();
  await until("la campaña sigue ahí", async () => (await api("/api/launcher?key=" + key)).campaigns.some(c => c.id === id));
  assert.equal((await api("/api/hello")).version, "99.0.0", "el programa no devuelve el juego a su versión");
  w.fin();
  await cerrar(abierta);
  bien("al volver a abrirla siguen la campaña y la versión");

  /* Cerrar mientras aún está arrancando no es un error */
  for (const ms of [0, 60, 150, 300, 600]) {
    abierta = abrir();
    await until("la ventana existe", async () => (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).some(x => x.type === "page"));
    await wait(ms);
    await cerrar(abierta);
  }
  assert.ok(!/fallo:/.test(readFileSync(path.join(casa, "registro.txt"), "utf8")));
  bien("se puede cerrar a medio abrir");

  const instalador = path.resolve("escritorio", "salida", "Mesa-Instalador.exe");
  if (WIN && existsSync(instalador)) {
    const instalar = () => execFileSync(instalador, ["/S"]);
    const sobra = [exe, path.join(process.env.LOCALAPPDATA, "mesa-escritorio-updater"), path.join(process.env.APPDATA, "Microsoft", "Windows", "Start Menu", "Programs", "Mesa.lnk")];
    console.log("        el instalador deja: " + sobra.map(f => existsSync(f)).join(" "));
    const registrada = () => execFileSync("reg.exe", ["query", "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall", "/s"], { encoding: "utf8" }).includes("Uninstall Mesa.exe");
    assert.ok(registrada());
    const desinstalar = async (que, foto) => {
      abierta = abrir();
      w = await pagina();
      await until("la campaña sigue ahí", () => w.js(`document.body.innerText.toLowerCase().includes("la mina perdida") && !!document.querySelector('[data-act="new"]')`));
      await w.js(`document.querySelector('[data-act="app"]').click(); document.querySelector('[data-k="uninstall"]').click()`);
      await until("pregunta por las partidas", () => w.js(`!!document.querySelector('[data-games="${que}"]')`));
      await w.js(`document.querySelector('[data-games="${que}"]').click()`);
      await until("pide confirmarlo", () => w.js(`!!document.querySelector(".modal .btn.danger")`));
      await wait(400);
      await w.foto(foto);
      t0 = Date.now();
      await w.js(`document.querySelector(".modal .btn.danger").click()`);
      assert.equal(await Promise.race([abierta.fin, wait(25000).then(() => "sigue abierta")]), 0);
      await until("no queda el programa", () => !sobra.some(f => existsSync(f)) && !existsSync(path.join(casa, "juego")) && !readdirSync(tmpdir()).some(f => f.startsWith("mesa-desinstalar-")), 120000);
      assert.equal(registrada(), false, "sigue en la lista de aplicaciones de Windows");
      return ((Date.now() - t0) / 1000).toFixed(0);
    };
    let s = await desinstalar("conservar", "4-desinstalar-conservar");
    assert.deepEqual(readdirSync(casa), ["partidas"]);
    bien(`se desinstala desde el launcher conservando las partidas, en ${s} s`);
    instalar();
    s = await desinstalar("borrar", "5-desinstalar-borrar");
    assert.equal(existsSync(casa), false);
    bien(`al volver a instalarla siguen las partidas, y al borrarlo todo no queda nada, en ${s} s`);
    instalar();       // como estaba
  }
  console.log("\nTodo bien\n");
  process.exit(0);
} catch (e) {
  console.error("\nFALLO:", e);
  const r = path.join(casa, "registro.txt");
  if (existsSync(r)) console.error("\nRegistro:\n" + readFileSync(r, "utf8"));
  if (abierta && abierta.exitCode === null) { if (WIN) try { execFileSync("taskkill", ["/F", "/T", "/PID", String(abierta.pid)]); } catch {} else abierta.kill("SIGKILL"); }
  process.exit(1);
}
