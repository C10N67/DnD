/* Mesa en su propia ventana, sin instalar nada: es lo que abre el icono.

   El servidor arranca sin ventana negra y la página se enseña en Edge (o
   Chrome) en modo aplicación, con un perfil aparte para no mezclarse con el
   navegador de cada uno. Sin ninguno de los dos, en una pestaña del navegador
   predeterminado. Quien la abre es el DM y entra sin código.

   Al cerrar la ventana se guarda todo y se para el servidor. Si aún hay
   jugadores dentro, la partida sigue hasta que salgan: al abrir otra vez el
   icono se vuelve a ella. */

import { fork, spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { createWriteStream, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const AQUI = fileURLToPath(import.meta.url), RAIZ = path.join(path.dirname(AQUI), "..");
const DATA = path.resolve(process.env.MESA_DATOS || path.join(RAIZ, "data"));
const PORT = Number(process.env.MESA_PUERTO) || 8080;
const LOCK = path.join(DATA, "ventana.json"), LOG = path.join(DATA, "registro.txt");
const wait = ms => new Promise(r => setTimeout(r, ms));

/* La misma carpeta de datos, dicha sin decir cuál es (servidor: X-Mesa-Carpeta) */
export const folderId = dir => createHash("sha256").update(path.resolve(dir)).digest("hex").slice(0, 16);

export function findBrowser(env = process.env, has = existsSync) {
  if (env.MESA_NAVEGADOR) return env.MESA_NAVEGADOR;
  const roots = [env["ProgramFiles(x86)"], env.ProgramFiles, env.LOCALAPPDATA].filter(Boolean);
  for (const rel of [["Microsoft", "Edge", "Application", "msedge.exe"], ["Google", "Chrome", "Application", "chrome.exe"]])
    for (const r of roots) { const f = path.join(r, ...rel); if (has(f)) return f; }
  return "";
}

/* ¿Hay que seguir? Con la ventana abierta, con la página abierta en este mismo
   ordenador o con jugadores dentro. Un corte breve (recargar, actualizarse) no
   cuenta: hacen falta varios segundos seguidos sin nadie. */
export function keeper({ grace = 10000, now = Date.now } = {}) {
  let alone = 0;
  return ({ window, here, players }) => {
    if (window || here || players) { alone = 0; return true; }
    alone = alone || now();
    return now() - alone < grace;
  };
}

const ask = async (port, p, body) => {
  const res = await fetch(`http://127.0.0.1:${port}${p}`, { signal: AbortSignal.timeout(2500), ...(body && { method: "POST", body: JSON.stringify(body) }) });
  return { ok: res.ok, folder: res.headers.get("x-mesa-carpeta"), ...(await res.json()) };
};
const free = port => {
  const on = host => new Promise(r => { const s = createServer(); s.once("error", () => r(false)); s.listen({ port, host, exclusive: true }, () => s.close(() => r(true))); });
  return on("127.0.0.1").then(ok => ok && on("0.0.0.0"));
};

function openWindow(port, pass) {
  const url = `http://localhost:${port}/` + (pass ? `#ventana=${pass}` : ""), bin = findBrowser();
  const profile = path.join(process.env.MESA_PERFIL || path.join(process.env.LOCALAPPDATA || path.join(homedir(), ".mesa"), "Mesa"), "ventana");
  let child;
  if (bin) {
    mkdirSync(profile, { recursive: true });
    const more = process.env.MESA_NAVEGADOR_MAS ? process.env.MESA_NAVEGADOR_MAS.split(" ") : [];
    child = spawn(bin, [`--app=${url}`, `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", "--disable-background-mode", "--hide-crash-restore-bubble", "--window-size=1360,860", ...more], { detached: true, stdio: "ignore" });
  } else {
    /* explorer.exe no vale: con el pase en la dirección (#ventana=...) abre Documentos */
    const [cmd, args] = process.platform === "win32" ? ["rundll32.exe", ["url.dll,FileProtocolHandler", url]] : ["xdg-open", [url]];
    child = spawn(cmd, args, { detached: true, stdio: "ignore" });
  }
  const w = { open: !!bin, close: () => { if (w.open) child.kill(); } };
  child.on("error", () => { w.open = false; });
  child.on("exit", () => { w.open = false; });
  child.unref();
  return w;
}

async function run() {
  mkdirSync(DATA, { recursive: true });
  /* ¿Ya está abierta esta misma Mesa? Dos servidores sobre los mismos datos los
     estropearían: se enseña la que hay. */
  let lock = null;
  try { lock = JSON.parse(readFileSync(LOCK, "utf8")); } catch { /* no estaba abierta */ }
  const mine = folderId(DATA), ports = [...new Set([lock && lock.port, ...Array.from({ length: 41 }, (_, i) => PORT + i)])].filter(Number.isInteger);
  let port = 0;
  for (const p of ports) {
    if (await free(p)) { if (!port && p >= PORT) port = p; if (p >= PORT) break; continue; }
    const there = await ask(p, "/api/hello").catch(() => null);
    if (there && there.folder === mine) return void openWindow(p, lock && lock.port === p ? lock.pass : "");
  }
  if (!port) throw new Error(`No queda ningún puerto libre entre ${PORT} y ${PORT + 40}`);

  const log = createWriteStream(LOG, { flags: "w" });
  log.on("error", () => {});
  const note = t => log.write(`[${new Date().toISOString()}] ${t}\n`);
  const pass = randomBytes(18).toString("hex");
  let server = null, dead = null, crashed = false;
  const serve = async () => {
    dead = null;
    server = fork(path.join(RAIZ, "server.js"), ["--port", String(port), "--data", DATA], {
      cwd: RAIZ, silent: true, windowsHide: true, env: { ...process.env, MESA_APP: "1", MESA_RELEVO: "", MESA_ID: "", MESA_VENTANA: pass, MESA_REGISTRO: LOG }
    });
    server.stdout.on("data", d => log.write(d));
    server.stderr.on("data", d => log.write(d));
    server.on("error", e => { dead = e; });
    server.on("exit", (code, sig) => { crashed = code !== 0; dead = dead || new Error(`El servidor ha terminado (${code ?? sig})`); });
    for (const end = Date.now() + 60000; ;) {
      if (dead) throw dead;
      if (await ask(port, "/api/hello").then(x => x.ok, () => false)) return;
      if (Date.now() > end) { server.kill("SIGKILL"); throw new Error("El servidor no contesta"); }
      await wait(120);
    }
  };
  await serve();
  writeFileSync(LOCK, JSON.stringify({ port, pass }), { mode: 0o600 });
  const win = openWindow(port, pass);
  note(`ventana: ${findBrowser() || "navegador del sistema"}`);

  /* Sin Edge ni Chrome no se sabe cuándo se cierra la ventana: hay que dar
     tiempo a que el navegador de cada uno arranque */
  let keep = keeper({ grace: win.open ? 10000 : 60000 });
  let falls = [];
  let quit = false, asked = false;
  process.on("SIGTERM", () => { quit = true; });
  while (!quit) {
    if (dead) {
      /* Se ha caído a media partida: se levanta otra vez y los aparatos vuelven
         solos. Si se cae tres veces seguidas, no es un tropiezo */
      falls = [...falls.filter(at => Date.now() - at < 5 * 60000), Date.now()];
      if (!crashed || falls.length > 3) break;
      note(dead.message + ": se vuelve a arrancar");
      await serve();
      /* Una pestaña escondida puede tardar un minuto en volver a llamar */
      keep = keeper({ grace: 90000 });
    }
    const who = await ask(port, "/api/launcher/ventana", { pass, action: "gente" }).catch(() => null);
    if (who && who.quit) { asked = true; break; }
    /* Mientras se actualiza no contesta: no es que no haya nadie */
    if (who && !keep({ window: win.open, here: who.here, players: who.players })) break;
    await wait(1000);
  }
  rmSync(LOCK, { force: true });
  if (!dead) {
    note("cerrando");
    await new Promise(r => {
      const t = setTimeout(() => { note("el servidor no se cerraba"); server.kill("SIGKILL"); }, 15000);
      server.once("exit", () => { clearTimeout(t); r(); });
      server.send({ type: "cerrar" }, () => {});
    });
  } else if (win.open) throw dead;
  /* «Cerrar Mesa» en el menú: la página se cierra sola casi siempre */
  if (asked) { for (let i = 0; i < 20 && win.open; i++) await wait(100); win.close(); }
  note("cerrada");
}

if (path.basename(process.argv[1] || "") === "ventana.js") {
  if (!process.argv.includes("--fondo")) {
    /* El icono abre esto; se vuelve a lanzar sin consola y termina, para que no
       quede ninguna ventana negra */
    const child = spawn(process.execPath, [AQUI, "--fondo"], { cwd: RAIZ, detached: true, windowsHide: true, stdio: "ignore" });
    child.on("error", e => { console.error(e.message); process.exit(1); });
    child.unref();
  } else run().then(() => process.exit(0), e => {
    /* No hay dónde enseñarlo: se deja escrito y se abre */
    const file = path.join(DATA, "error.txt");
    let more = "";
    try { more = readFileSync(LOG, "utf8").slice(-4000); } catch { /* no llegó a haber registro */ }
    writeFileSync(file, `Mesa no ha podido abrirse.\r\n\r\n${e.message}\r\n\r\nTus partidas no se han tocado. Prueba con «Abrir Mesa (Windows).bat», que enseña lo que pasa.\r\n\r\n${more}`);
    if (process.platform === "win32" && process.env.MESA_PRUEBAS !== "1") spawn("notepad.exe", [file], { detached: true, stdio: "ignore" }).unref();
    setTimeout(() => process.exit(1), 300);
  });
}
