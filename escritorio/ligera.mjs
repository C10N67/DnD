/* Mesa para Windows sin instalador: un ZIP con el juego, Node y cloudflared.
   Todos sus programas van firmados por sus autores, así que sirve donde Windows
   bloquea los que no llevan firma (Control inteligente de aplicaciones).
   Usa lo que ya ha juntado preparar.mjs. Se construye en Windows. */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { copyFile, cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const AQUI = path.dirname(fileURLToPath(import.meta.url)), RAIZ = path.join(AQUI, ".."), REC = path.join(AQUI, "recursos");
const OBRA = path.join(REC, "ligera"), M = path.join(OBRA, "Mesa"), ZIP = path.join(AQUI, "salida", "Mesa-sin-instalador.zip");
const NODE = JSON.parse(await readFile(path.join(AQUI, "node.json"), "utf8"));

await rm(OBRA, { recursive: true, force: true });
await cp(path.join(REC, "juego"), M, { recursive: true });
for (const f of (await readdir(RAIZ)).filter(f => /\.bat$/i.test(f) || f === "EMPIEZA-AQUI.txt")) await copyFile(path.join(RAIZ, f), path.join(M, f));
await copyFile(path.join(REC, "cloudflared", "cloudflared.exe"), path.join(M, "cloudflared.exe"));

const res = await fetch(NODE.url);
if (!res.ok) throw new Error(`Node: ${res.status}`);
const zip = Buffer.from(await res.arrayBuffer()), huella = createHash("sha256").update(zip).digest("hex");
if (huella !== NODE.sha256) throw new Error(`Node no es el esperado: ${huella}`);
const bajado = path.join(OBRA, "node"), dentro = `node-v${NODE.version}-win-x64`;
await mkdir(bajado, { recursive: true });
await writeFile(path.join(bajado, "node.zip"), zip);
/* El tar de Windows, que entiende ZIP. En el PATH puede salir antes el de Git, que no */
const tar = path.join(process.env.SystemRoot || "", "System32", "tar.exe");
execFileSync(tar, ["-xf", "node.zip", `${dentro}/node.exe`, `${dentro}/LICENSE`], { cwd: bajado });
await mkdir(path.join(M, "node"), { recursive: true });
for (const f of ["node.exe", "LICENSE"]) await copyFile(path.join(bajado, dentro, f), path.join(M, "node", f));

await mkdir(path.dirname(ZIP), { recursive: true });
if (existsSync(ZIP)) await rm(ZIP);
execFileSync(tar, ["-a", "-cf", ZIP, "Mesa"], { cwd: OBRA });
console.log("Listo:", ZIP);
