/* Junta en recursos/ lo que lleva dentro el instalador: el juego tal como está
   en el repositorio y cloudflared, para jugar por internet sin instalar nada. */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const AQUI = path.dirname(fileURLToPath(import.meta.url)), RAIZ = path.join(AQUI, ".."), A = path.join(AQUI, "recursos");
/* Una versión concreta y su huella: si lo descargado no es exactamente eso, no hay instalador */
const CF = JSON.parse(await readFile(path.join(AQUI, "cloudflared.json"), "utf8"));

await rm(path.join(A, "juego"), { recursive: true, force: true });
await mkdir(path.join(A, "juego"), { recursive: true });
await mkdir(path.join(A, "cloudflared"), { recursive: true });
for (const f of ["server.js", "package.json", "servidor", "public", "docs", "README.md", "LICENSE"])
  if (existsSync(path.join(RAIZ, f))) await cp(path.join(RAIZ, f), path.join(A, "juego", f), { recursive: true });
/* El actualizador compara por commit: en un zip de GitHub lo pone git; aquí, nosotros */
const sha = process.env.GITHUB_SHA || (() => { try { return execFileSync("git", ["rev-parse", "HEAD"], { cwd: RAIZ, encoding: "utf8" }).trim(); } catch { return ""; } })();
if (/^[0-9a-f]{40}$/.test(sha)) await writeFile(path.join(A, "juego", "servidor", "commit.txt"), sha + "\n");

if (!process.argv.includes("--sin-cloudflared")) {
  const res = await fetch(CF.url);
  if (!res.ok) throw new Error(`cloudflared: ${res.status}`);
  const exe = Buffer.from(await res.arrayBuffer());
  const huella = createHash("sha256").update(exe).digest("hex");
  if (huella !== CF.sha256) throw new Error(`cloudflared no es el esperado: ${huella}`);
  await writeFile(path.join(A, "cloudflared", "cloudflared.exe"), exe);
}
console.log("Listo:", A);
