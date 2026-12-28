/* Quitar Mesa del ordenador, desde el launcher.

   Un programa no puede borrarse a sí mismo: aquí se decide qué se borra, se
   apunta en una carpeta temporal y se lanza un guion de Windows que espera a
   que Mesa se cierre, lo borra y se borra él. Solo se tocan rutas que ha creado
   Mesa: ante cualquier duda (carpeta compartida, datos en otro sitio, copia de
   desarrollo) no se ofrece, y lo que alguien haya metido en la carpeta se queda. */

import { spawn } from "node:child_process";
import { existsSync, readdirSync, realpathSync } from "node:fs";
import { copyFile, mkdtemp, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { iconFiles } from "./acceso.js";

/* Lo que trae Mesa en su carpeta, sea del ZIP para Windows o del repositorio */
const OURS = new Set(["server.js", "package.json", "servidor", "public", "docs", "README.md", "LICENSE", "node", "cloudflared.exe", "EMPIEZA-AQUI.txt",
  "Abrir Mesa (Windows).bat", "Crear icono de Mesa (Windows).bat", "Jugar por internet (Windows).bat", "Abrir Mesa (Mac y Linux).command", "Jugar por internet (Mac y Linux).command",
  "AGENTS.md", "escritorio", "test", "tools", ".gitattributes", ".github", ".gitignore", "data", "fotos"]);
/* Lo que hay entre las partidas sin ser partidas. internet.json lleva la clave del túnel */
const NOT_GAMES = ["actualizaciones", "internet.json", "ventana.json", "registro.txt", "error.txt"];
const list = dir => { try { return readdirSync(dir); } catch { return []; } };

/* Windows escribe la misma ruta de varias formas (mayúsculas, RUNNER~1) */
const real = f => { try { return realpathSync.native(f); } catch { return path.resolve(f); } };
const same = (a, b) => real(a) === real(b);

/* Qué se borraría: { gone } entero, { empty } solo si queda vacío, { kept }
   dónde siguen las partidas y { foreign } lo que no es de Mesa. O { error }. */
export function plan({ here, data, fotos, keep, program = "", env = process.env, home = homedir(), icons = iconFiles }) {
  const games = list(data).filter(n => NOT_GAMES.includes(n)).map(n => path.join(data, n));
  if (program) {
    /* El programa instalado: todo está en su carpeta de datos (escritorio/nucleo.js) */
    const casa = path.dirname(here), uninstaller = path.join(path.dirname(program), "Uninstall Mesa.exe");
    if (path.basename(here) !== "juego" || !same(data, path.join(casa, "partidas")) || !existsSync(uninstaller)) return { error: "Esta copia de Mesa no la puso el instalador: bórrala a mano." };
    const stay = n => n === "partidas" || n.startsWith("partidas-antes-") || (n === "fotos" && list(path.join(casa, n)).length > 0);
    const cache = env.LOCALAPPDATA ? [path.join(env.LOCALAPPDATA, "mesa-escritorio-updater")] : [];      // la copia que guarda el instalador
    return { uninstaller, foreign: [], empty: [], kept: keep ? data : "", gone: [...keep ? [...games, ...list(casa).filter(n => !stay(n)).map(n => path.join(casa, n))] : [casa], ...cache] };
  }
  const names = list(here), foreign = names.filter(n => !OURS.has(n));
  if (names.includes(".git")) return { error: "Esta carpeta es una copia de desarrollo (tiene .git): bórrala a mano." };
  /* desktop.ini: Documentos, Descargas, el Escritorio... */
  if (!same(data, path.join(here, "data")) || same(here, home) || path.dirname(here) === here || names.includes("desktop.ini"))
    return { error: "Mesa comparte carpeta con otras cosas tuyas. Para no borrar nada que no sea suyo, quítala a mano." };
  const stay = n => keep && (n === "data" || (n === "fotos" && list(fotos).length > 0));
  const parent = path.dirname(here), profile = env.MESA_PERFIL || (env.LOCALAPPDATA ? path.join(env.LOCALAPPDATA, "Mesa") : "");
  return {
    foreign, kept: keep ? data : "",
    gone: [...keep ? games : [], ...names.filter(n => OURS.has(n) && !stay(n)).map(n => path.join(here, n)), ...icons(here), ...profile ? [path.join(profile, "ventana")] : []],
    /* MesaDnD es la carpeta que crea el comando del README */
    empty: [here, ...path.basename(parent) === "MesaDnD" ? [parent] : [], ...profile ? [profile] : []]
  };
}

/* Las rutas van en archivos y en variables, nunca escritas en el guion: así un
   nombre con % & o ^ no puede cambiar lo que hace. ping es la espera: timeout
   no funciona sin teclado. */
const SCRIPT = String.raw`@echo off
setlocal
set "S=%SystemRoot%\System32"
"%S%\chcp.com" 65001 >nul
for %%p in (%MESA_PIDS%) do call :cerrado %%p
if defined MESA_PROGRAMA for /f "delims=" %%d in ("%MESA_PROGRAMA%") do start "" /wait "%~dp0quitar.exe" /S _?=%%d
set /a N=0
:pasada
set "QUEDA="
for /f "usebackq delims=" %%f in ("%~dp0borrar.txt") do (
  if exist "%%f\" (rd /s /q "%%f") else if exist "%%f" del /f /q "%%f"
  if exist "%%f" set "QUEDA=%%f"
) 2>nul
for /f "usebackq delims=" %%f in ("%~dp0vacias.txt") do rd "%%f" 2>nul
if not defined QUEDA goto fin
set /a N+=1
"%S%\ping.exe" -n 2 127.0.0.1 >nul
if %N% lss 60 goto pasada
rem No ha podido con todo: se ensena lo que queda
start "" "%SystemRoot%\explorer.exe" /select,"%QUEDA%"
:fin
"%S%\ping.exe" -n 2 127.0.0.1 >nul
for /f "usebackq delims=" %%f in ("%~dp0vacias.txt") do rd "%%f" 2>nul
(goto) 2>nul & cd /d "%SystemRoot%" & rd /s /q "%MESA_GUION%"

:cerrado
set /a V=0
:mira
"%S%\tasklist.exe" /fi "PID eq %1" /fi "IMAGENAME eq %MESA_EXE%" /nh 2>nul | "%S%\find.exe" " %1 " >nul || exit /b 0
set /a V+=1
if %V% geq 30 ("%S%\taskkill.exe" /f /pid %1 >nul 2>nul & exit /b 0)
"%S%\ping.exe" -n 2 127.0.0.1 >nul
goto mira
`.replace(/\r?\n/g, "\r\n");

/* Lo deja en marcha y vuelve. A partir de aquí Mesa tiene que cerrarse */
export async function launch({ gone, empty, uninstaller = "" }) {
  const dir = await mkdtemp(path.join(tmpdir(), "mesa-desinstalar-"));
  try {
    const lines = l => l.map(f => f + "\r\n").join("");
    await writeFile(path.join(dir, "borrar.txt"), lines(gone));
    await writeFile(path.join(dir, "vacias.txt"), lines(empty));
    await writeFile(path.join(dir, "quitar.cmd"), SCRIPT);
    /* Fuera de su carpeta, que es la que va a borrar */
    if (uninstaller) await copyFile(uninstaller, path.join(dir, "quitar.exe"));
    const env = { ...process.env, MESA_GUION: dir, MESA_PIDS: `${process.pid} ${process.ppid}`, MESA_EXE: path.basename(process.execPath), MESA_PROGRAMA: uninstaller ? path.dirname(uninstaller) : "" };
    /* Dos pasos: lo que lanza Node directamente muere con él; lo que lanza ese
       cmd, no. Y sin «detached», que enseñaría ventanas negras. */
    await new Promise((ok, no) => {
      const child = spawn(path.join(process.env.SystemRoot, "System32", "cmd.exe"), ["/d", "/s", "/c", `"start "" /b cmd.exe /d /c quitar.cmd"`], { cwd: dir, env, windowsHide: true, windowsVerbatimArguments: true, stdio: "ignore" });
      child.on("error", no);
      child.on("exit", code => code ? no(new Error("No se ha podido lanzar el desinstalador")) : ok());
    });
  } catch (e) { await rm(dir, { recursive: true, force: true }).catch(() => {}); throw e; }
}
