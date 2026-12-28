/* Prueba Mesa sin instalador como la usaría un DM en Windows:

     node escritorio/pruebas/ligera.mjs <Mesa-sin-instalador.zip> <carpeta de capturas>

   Extrae el ZIP, crea el icono con el .bat, abre Mesa desde ese icono, mira que
   entre como DM en una ventana de Edge y sin ventanas negras, se actualiza a
   una versión de mentira, cierra y vuelve a abrir. Al final, lo mismo sin Edge
   ni Chrome a la vista: tiene que salir en el navegador predeterminado. Y se
   desinstala desde el launcher, primero conservando las partidas y luego no. */

import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { cp, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";

const [zip, capturas] = process.argv.slice(2), PUERTO = 18580, CDP = 18581;
const wait = ms => new Promise(r => setTimeout(r, ms));
async function until(que, fn, ms = 30000) {
  let ultimo = "";
  for (const fin = Date.now() + ms; Date.now() < fin;) { try { const x = await fn(); if (x) return x; } catch (e) { ultimo = e.message; } await wait(200); }
  throw new Error(`Se acabó el tiempo: ${que}. ${ultimo}`);
}
const bien = que => console.log("  bien  " + que);
const api = async (p, body) => (await fetch(`http://127.0.0.1:${PUERTO}${p}`, body && { method: "POST", body: JSON.stringify(body) })).json();
/* GitHub lanza esto desde otro PowerShell, y sus módulos no sirven en el de Windows */
const SIN_MODULOS = Object.fromEntries(Object.entries(process.env).filter(([k]) => k.toLowerCase() !== "psmodulepath"));
const ps = orden => execFileSync("powershell.exe", ["-NoProfile", "-Command", "[Console]::OutputEncoding=[Text.Encoding]::UTF8; " + orden], { encoding: "utf8", env: SIN_MODULOS, stdio: ["ignore", "pipe", "inherit"] }).trim();
const TAR = path.join(process.env.SystemRoot, "System32", "tar.exe");

const tmp = await mkdtemp(path.join(tmpdir(), "mesa-ligera-")), sitio = path.join(tmp, "Señor & Cía (casa)", "MesaDnD"), M = path.join(sitio, "Mesa");
await mkdir(sitio, { recursive: true });
await mkdir(capturas, { recursive: true });

let tar = null, ultima = "0.0.1";
const origen = createServer((req, res) => {
  if (req.url === "/raw/package.json") return res.end(JSON.stringify({ version: ultima }));
  if (req.url === "/raw/public/novedades.json") return res.end(JSON.stringify({ versiones: [{ version: ultima, titulo: { es: "Nueva" }, cambios: [] }] }));
  if (req.url === "/zip") return res.end(readFileSync(zip));
  if (req.url === "/tar" && tar) { res.writeHead(200, { "Content-Length": tar.length }); return res.end(tar); }
  res.writeHead(404); res.end("{}");
});
await new Promise(r => origen.listen(0, "127.0.0.1", r));
/* Sin el Node de esta máquina en el PATH: tiene que valer con el del ZIP */
const PATHs = [path.join(process.env.SystemRoot, "System32"), process.env.SystemRoot].join(";");
const env = { ...process.env, PATH: PATHs, Path: PATHs, MESA_PUERTO: String(PUERTO), MESA_PERFIL: path.join(tmp, "perfil"), MESA_PRUEBAS: "1", MESA_ORIGEN: `http://127.0.0.1:${origen.address().port}`, MESA_NAVEGADOR_MAS: `--remote-debugging-port=${CDP}` };

const ventanas = () => JSON.parse(ps("ConvertTo-Json -Compress @(Get-Process | Where-Object { $_.MainWindowHandle -ne 0 } | ForEach-Object { \"$($_.ProcessName) $($_.Id) $($_.MainWindowTitle)\" })") || "[]");
const antes = new Set(ventanas());
const negras = () => ventanas().filter(v => !antes.has(v) && /^(node|cmd|conhost|openconsole|windowsterminal|git|cloudflared)\b/i.test(v));
const procesos = () => Number(ps(`@(Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -like '*mesa-ligera-*' }).Count`));

async function pagina() {
  const t = await until("Edge enseña Mesa", async () => (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(x => x.type === "page" && x.url.startsWith(`http://localhost:${PUERTO}/`)), 60000);
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((r, no) => { ws.onopen = r; ws.onerror = no; });
  let n = 0;
  const espera = new Map();
  ws.onmessage = m => { const d = JSON.parse(m.data); if (espera.has(d.id)) { espera.get(d.id)(d); espera.delete(d.id); } };
  const pide = (method, params = {}) => new Promise(r => { const id = ++n; espera.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
  return {
    js: async code => { const d = await pide("Runtime.evaluate", { expression: code, awaitPromise: true, returnByValue: true }); if (d.result.exceptionDetails) throw new Error(JSON.stringify(d.result.exceptionDetails)); return d.result.result.value; },
    foto: async nombre => { const d = await pide("Page.captureScreenshot", { format: "png" }); await writeFile(path.join(capturas, nombre + ".png"), Buffer.from(d.result.data, "base64")); }
  };
}
/* Como pulsar la X: el aviso normal de cierre a la ventana de ese perfil */
const cerrarVentana = () => ps(`Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -like '*mesa-ligera-*' -and $_.CommandLine -notlike '*--type=*' } | ForEach-Object { taskkill /PID $_.ProcessId }`);

try {
  execFileSync(TAR, ["-xf", path.resolve(zip), "-C", sitio]);
  const firmas = ps(`Get-ChildItem -LiteralPath '${M}' -Recurse -File | Where-Object { $_.Extension -in '.exe','.dll','.node','.msi','.com','.scr' } | ForEach-Object { $f = Get-AuthenticodeSignature -LiteralPath $_.FullName; "$($_.Name) $($f.Status) $($f.SignerCertificate.Subject)" }`).split(/\r?\n/);
  console.log(firmas.map(f => "        " + f).join("\n"));
  assert.equal(firmas.length, 2);
  assert.ok(firmas.every(f => /^(node\.exe Valid .*OpenJS|cloudflared\.exe Valid .*Cloudflare)/.test(f)), "todo lo que se ejecuta va firmado");
  bien("todos los programas del ZIP van firmados");

  console.log(execFileSync("cmd.exe", ["/d", "/s", "/c", `""${path.join(M, "Crear icono de Mesa (Windows).bat")}" --solo"`], { env, encoding: "utf8", windowsVerbatimArguments: true, input: "" }));
  const lnk = path.join(ps("[Environment]::GetFolderPath('Desktop')"), "Mesa.lnk"), menu = path.join(process.env.APPDATA, "Microsoft", "Windows", "Start Menu", "Programs", "Mesa.lnk");
  assert.ok(existsSync(lnk) && existsSync(menu));
  const s = JSON.parse(ps(`$s = (New-Object -ComObject WScript.Shell).CreateShortcut('${lnk}'); ConvertTo-Json -Compress @($s.TargetPath, $s.Arguments, $s.WorkingDirectory, $s.IconLocation)`));
  console.log("        " + s.join("\n        "));
  assert.ok(s[0], "el acceso directo está vacío");
  assert.equal(realpathSync.native(s[0]), realpathSync.native(path.join(M, "node", "node.exe")));
  assert.equal(s[1], `"${path.join(M, "servidor", "ventana.js")}"`);
  bien("el icono apunta donde debe, con espacios y acentos");

  /* El icono lo abre el Explorador, que no hereda este entorno: se le deja puesto */
  const vars = ["MESA_PUERTO", "MESA_PERFIL", "MESA_PRUEBAS", "MESA_ORIGEN", "MESA_NAVEGADOR_MAS"];
  let t0 = Date.now();
  ps(`${vars.map(v => `$env:${v}='${env[v]}'`).join("; ")}; Start-Process -FilePath '${lnk}'`);
  let w = await pagina();
  bien(`se abre desde el icono en ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  await until("el DM entra sin código", () => w.js(`!!document.querySelector('[data-act="new"]') && !document.querySelector("#pin")`));
  assert.equal(await w.js("location.hash"), "");
  await wait(2500);
  await w.foto("ligera-1");
  assert.deepEqual(negras(), []);
  console.log("        ventanas: " + ventanas().filter(v => !antes.has(v)).join(" | "));
  bien("entra como DM, en su ventana y sin ventanas negras");
  await w.js(`document.querySelector('[data-act="app"]').click()`);
  await wait(400);
  await w.foto("ligera-2-menu");

  const D = path.join(M, "data"), pin = JSON.parse(readFileSync(path.join(D, "campanas.json"), "utf8")).pin;
  const { key } = await api("/api/launcher/dm", { pin });
  const { id } = await api("/api/launcher/op", { key, type: "create", title: "La mina perdida" });

  const nueva = path.join(tmp, "sale", "DnD-main");
  await cp(M, nueva, { recursive: true, filter: f => !/[\\/](data|node|cloudflared\.exe)$/.test(f) });
  await writeFile(path.join(nueva, "package.json"), JSON.stringify({ ...JSON.parse(await readFile(path.join(nueva, "package.json"), "utf8")), version: "99.0.0" }));
  execFileSync(TAR, ["--format=ustar", "-czf", "nueva.tgz", "-C", "sale", "DnD-main"], { cwd: tmp });
  tar = await readFile(path.join(tmp, "nueva.tgz"));
  ultima = "99.0.0";
  assert.equal((await api("/api/launcher/update", { key, action: "check" })).update.state, "new");
  t0 = Date.now();
  await api("/api/launcher/update", { key, action: "install" });
  const vistas = new Set();
  await until("la versión nueva en marcha", async () => {
    negras().forEach(v => vistas.add(v));
    const x = await api("/api/launcher?key=" + key);
    if (x.update && x.update.error) throw new Error(x.update.error);
    return x.version === "99.0.0";
  }, 90000);
  await until("la ventana vuelve sola", () => w.js(`performance.timeOrigin > ${t0} && !!document.querySelector('[data-act="new"]')`));
  assert.deepEqual([...vistas, ...negras()], []);
  assert.ok(existsSync(path.join(M, "node", "node.exe")) && existsSync(path.join(M, "cloudflared.exe")));
  bien("se actualiza desde el launcher, sin ventanas negras y sin perder sus programas");

  t0 = Date.now();
  cerrarVentana();
  await until("al cerrar la ventana no queda nada en marcha", () => procesos() === 0, 45000);
  bien(`al cerrar la ventana se cierra todo, en ${((Date.now() - t0) / 1000).toFixed(0)} s`);

  ps(`${vars.map(v => `$env:${v}='${env[v]}'`).join("; ")}; Start-Process -FilePath '${lnk}'`);
  w = await pagina();
  await until("la campaña sigue ahí", async () => (await api("/api/launcher?key=" + key)).campaigns.some(c => c.id === id));
  await until("vuelve a entrar", () => w.js(`!!document.querySelector('[data-act="new"]')`));
  await w.js(`mesaEscritorio.hacer("cerrar"); 1`);
  await until("«Cerrar Mesa» lo cierra todo", () => procesos() === 0, 30000);
  bien("al volver a abrirla sigue la campaña, y «Cerrar Mesa» la cierra");

  /* Se ocultan desde dentro: Windows repone ProgramFiles en cada proceso nuevo */
  const ocultar = "data:text/javascript," + encodeURIComponent(`for (const v of ["ProgramFiles", "ProgramFiles(x86)"]) process.env[v] = "";`);
  spawn(path.join(M, "node", "node.exe"), ["--import", ocultar, path.join(M, "servidor", "ventana.js"), "--fondo"], { env, windowsHide: true, stdio: "ignore" });
  const gente = action => api("/api/launcher/ventana", { pass: JSON.parse(readFileSync(path.join(D, "ventana.json"), "utf8")).pass, action });
  await until("la página se abre en el navegador predeterminado", async () => (await gente("gente")).here > 0);
  assert.match(readFileSync(path.join(D, "registro.txt"), "utf8"), /navegador del sistema/);
  await gente("cerrar");
  await until("también así se cierra todo", () => procesos() === 0, 30000);
  /* La pestaña se queda, y taparía la ventana de la prueba siguiente. Solo se
     cierra un navegador que no estuviera ya abierto. */
  const pid = v => v.split(" ")[1], previos = new Set([...antes].map(pid));
  for (const v of ventanas()) if (/^(msedge|chrome|firefox|opera) /.test(v) && !previos.has(pid(v))) execFileSync("taskkill", ["/PID", pid(v)]);
  bien("sin Edge ni Chrome se abre en el navegador predeterminado");

  const oscuras = new Set();
  const desinstalar = async (que, foto) => {
    ps(`${vars.map(v => `$env:${v}='${env[v]}'`).join("; ")}; Start-Process -FilePath '${lnk}'`);
    const v = await pagina();
    await until("la campaña sigue ahí", () => v.js(`document.body.innerText.toLowerCase().includes("la mina perdida") && !!document.querySelector('[data-act="new"]')`));
    await v.js(`document.querySelector('[data-act="app"]').click(); document.querySelector('[data-k="uninstall"]').click()`);
    await until("pregunta por las partidas", () => v.js(`!!document.querySelector('[data-games="${que}"]')`));
    await v.foto(foto + "-1");
    await v.js(`document.querySelector('[data-games="${que}"]').click()`);
    await until("pide confirmarlo", () => v.js(`!!document.querySelector(".modal .btn.danger")`));
    await wait(400);
    await v.foto(foto + "-2");
    const t = Date.now();
    await v.js(`document.querySelector(".modal .btn.danger").click()`);
    await until("no queda el programa", () => { negras().forEach(x => oscuras.add(x)); return procesos() === 0 && !existsSync(path.join(M, "node")) && !existsSync(path.join(tmp, "perfil")) && !readdirSync(tmpdir()).some(f => f.startsWith("mesa-desinstalar-")); }, 90000);
    assert.ok(!existsSync(lnk) && !existsSync(menu), "siguen los iconos");
    assert.deepEqual([...oscuras], []);
    return ((Date.now() - t) / 1000).toFixed(0);
  };
  let s1 = await desinstalar("conservar", "ligera-3-conservar");
  assert.deepEqual(readdirSync(M), ["data"]);
  assert.ok(existsSync(path.join(D, "campanas", id)));
  bien(`se desinstala desde el launcher conservando las partidas, en ${s1} s`);

  /* Se vuelve a poner con el comando del README, que no debe pisar las partidas */
  const orden = /cmd \/c (".+acceso\.js.*")/.exec(readFileSync("README.md", "utf8"))[1]
    .replace("cd /d %USERPROFILE%", "cd .").replace(/https:\S+\.zip/, `http://127.0.0.1:${origen.address().port}/zip`).replace("acceso.js", "acceso.js --solo");
  const instalar = () => new Promise(r => { let dice = ""; const c = spawn("cmd.exe", ["/d", "/c", orden], { cwd: path.dirname(sitio), env, windowsVerbatimArguments: true, windowsHide: true }); for (const s of [c.stdout, c.stderr]) s.on("data", d => { dice += d; }); c.on("exit", () => r(dice)); });
  console.log(await instalar());
  assert.ok(existsSync(lnk) && existsSync(path.join(M, "server.js")));
  assert.match(await instalar(), /ya esta instalada/);
  s1 = await desinstalar("borrar", "ligera-4-borrar");
  await until("no queda ni su carpeta", () => !existsSync(sitio), 20000);
  bien(`al volver a instalarla siguen las partidas, y al borrarlo todo no queda nada, en ${s1} s`);
  console.log("\nTodo bien\n");
  process.exit(0);
} catch (e) {
  console.error("\nFALLO:", e);
  for (const f of ["registro.txt", "error.txt"]) { const r = path.join(M, "data", f); if (existsSync(r)) console.error(`\n${f}:\n` + readFileSync(r, "utf8")); }
  try { console.error(ps("Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*mesa-ligera-*' -and $_.CommandLine -notlike '*--type=*' } | ForEach-Object { \"$($_.ProcessId) $($_.CommandLine)\" }")); } catch {}
  process.exit(1);
}
