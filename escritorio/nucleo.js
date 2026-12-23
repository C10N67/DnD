/* Mesa de escritorio: lo que no depende de Electron, para poder probarlo.

   Dónde vive cada cosa:
     el programa          lo pone el instalador; trae dentro una copia del juego
     <casa>/juego         el código que se ejecuta; lo actualiza la propia Mesa
     <casa>/partidas      campañas, personajes, mapas e imágenes del DM
     <casa>/fotos         las fotos de criaturas que ponga el DM
   <casa> es la carpeta de datos del usuario (%APPDATA%\Mesa; en la versión de
   Microsoft Store, %USERPROFILE%\MesaDatos). Desinstalar o reinstalar el
   programa no la toca. */

import { promises as fs, existsSync, readFileSync } from "node:fs";
import { createServer } from "node:net";
import path from "node:path";

export const rutas = casa => ({ casa, juego: path.join(casa, "juego"), partidas: path.join(casa, "partidas"), fotos: path.join(casa, "fotos"), registro: path.join(casa, "registro.txt"), copias: path.join(casa, "partidas", "copias") });

export function comparar(a, b) {
  const p = v => String(v || "0").replace(/^v/, "").split(/[.-]/).map(n => parseInt(n, 10) || 0);
  const x = p(a), y = p(b);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0) ? 1 : -1;
  return 0;
}
export function version(carpeta) {
  try { return String(JSON.parse(readFileSync(path.join(carpeta, "package.json"), "utf8")).version || ""); } catch { return ""; }
}
const completo = carpeta => ["server.js", "public/index.html", "servidor/relevo.js", "servidor/actualizador.js"].every(f => existsSync(path.join(carpeta, f)));

/* Los datos, aparte, antes de que los abra un código más nuevo. Las imágenes
   no: nunca cambian ni se borran. */
export async function copiaSeguridad(partidas, etiqueta) {
  const hay = ["campanas.json", "campanas", "mesa.json", "wallmodel.json"].filter(f => existsSync(path.join(partidas, f)));
  if (!hay.length) return "";
  const a = path.join(partidas, "copias", new Date().toISOString().slice(0, 19).replace(/[T:]/g, "-") + "-" + etiqueta);
  await fs.mkdir(a, { recursive: true });
  for (const f of hay) await fs.cp(path.join(partidas, f), path.join(a, f), { recursive: true });
  return a;
}

/* Deja listo <casa>/juego. Solo se cambia si falta, está incompleto o el
   programa trae una versión más nueva: lo que haya actualizado Mesa por su
   cuenta manda. Devuelve qué ha hecho. */
export async function prepararJuego({ trae, casa, rehacer = false }) {
  const { juego, partidas } = rutas(casa);
  const mia = completo(juego) ? version(juego) : "", suya = version(trae);
  if (!suya) throw new Error("El programa está incompleto: falta el juego en " + trae);
  if (mia && !rehacer && comparar(suya, mia) <= 0) return { hecho: "nada", version: mia };
  if (mia) await copiaSeguridad(partidas, "v" + mia);
  /* Primero entero en una carpeta aparte y luego el cambio de nombre: un corte
     de luz a medias no deja una versión mezclada */
  const nuevo = juego + ".nuevo", viejo = juego + ".viejo";
  await fs.rm(nuevo, { recursive: true, force: true });
  await fs.mkdir(casa, { recursive: true });
  await fs.cp(trae, nuevo, { recursive: true });
  await fs.rm(viejo, { recursive: true, force: true });
  if (existsSync(juego)) await insistir(() => fs.rename(juego, viejo));
  try { await insistir(() => fs.rename(nuevo, juego)); }
  catch (e) { if (existsSync(viejo)) await fs.rename(viejo, juego).catch(() => {}); throw e; }
  await fs.rm(viejo, { recursive: true, force: true }).catch(() => {});
  /* Lo que el actualizador creía instalado ya no vale */
  await fs.rm(path.join(partidas, "actualizaciones"), { recursive: true, force: true }).catch(() => {});
  return { hecho: mia ? "renovado" : "instalado", version: suya, antes: mia };
}
/* En Windows, el antivirus suele tener los archivos recién copiados cogidos un
   momento: se espera y se repite */
async function insistir(hacer) {
  for (let i = 0; ; i++) {
    try { return await hacer(); }
    catch (e) { if (i >= 12 || !["EPERM", "EACCES", "EBUSY", "ENOTEMPTY"].includes(e.code)) throw e; await new Promise(r => setTimeout(r, 250)); }
  }
}

/* El primer puerto libre desde el de siempre. Se mira en todas las redes y
   también en 127.0.0.1: Windows deja abrir 0.0.0.0 aunque otro programa tenga
   ya el local, y la ventana acabaría enseñando ese otro. */
export async function puertoLibre(desde = 8080, hasta = desde + 40) {
  const libre = (puerto, donde) => new Promise(r => {
    const s = createServer();
    s.once("error", () => r(false));
    s.listen({ port: puerto, host: donde, exclusive: true }, () => s.close(() => r(true)));
  });
  for (let p = desde; p <= hasta; p++) if (await libre(p, "127.0.0.1") && await libre(p, "0.0.0.0")) return p;
  throw new Error(`No queda ningún puerto libre entre ${desde} y ${hasta}`);
}

/* El código del DM, que guarda el propio servidor */
export function codigoDM(partidas) {
  try { return String(JSON.parse(readFileSync(path.join(partidas, "campanas.json"), "utf8")).pin || ""); } catch { return ""; }
}

export const hayPartidas = partidas => existsSync(path.join(partidas, "campanas.json")) || existsSync(path.join(partidas, "mesa.json"));

/* Dónde están las partidas dentro de lo que ha elegido el DM: la carpeta de
   Mesa, su «data», o la carpeta que la contiene */
export async function buscarPartidas(elegida) {
  const mirar = [elegida, path.join(elegida, "data"), path.join(elegida, "partidas")];
  for (const e of await fs.readdir(elegida, { withFileTypes: true }).catch(() => [])) if (e.isDirectory()) mirar.push(path.join(elegida, e.name, "data"));
  return mirar.find(hayPartidas) || "";
}

/* Copia las partidas de otra Mesa a esta. Las que hubiera aquí no se pierden:
   quedan enteras en una carpeta al lado. */
export async function traerPartidas({ de, casa }) {
  const { partidas, fotos } = rutas(casa);
  const origen = path.resolve(de), destino = path.resolve(partidas);
  if (origen === destino || (destino + path.sep).startsWith(origen + path.sep)) throw new Error("Esas son las partidas que ya usa la aplicación");
  if (!hayPartidas(origen)) throw new Error("Ahí no hay partidas de Mesa");
  const nuevo = partidas + ".nuevo";
  await fs.rm(nuevo, { recursive: true, force: true });
  await fs.mkdir(casa, { recursive: true });
  const fuera = new Set(["actualizaciones"].map(n => path.join(origen, n)));
  await fs.cp(origen, nuevo, { recursive: true, filter: s => !fuera.has(path.resolve(s)) });
  let aparte = "";
  if (existsSync(partidas)) {
    if (hayPartidas(partidas)) {
      aparte = partidas + "-antes-" + new Date().toISOString().slice(0, 19).replace(/[T:]/g, "-");
      await insistir(() => fs.rename(partidas, aparte));
    } else await fs.rm(partidas, { recursive: true, force: true });
  }
  await insistir(() => fs.rename(nuevo, partidas));
  const susFotos = path.join(path.dirname(origen), "fotos");
  if (existsSync(susFotos) && path.resolve(susFotos) !== path.resolve(fotos)) await fs.cp(susFotos, fotos, { recursive: true, force: false });
  return { aparte };
}
