/* Pone el icono de Mesa en el escritorio y en el menú Inicio de Windows.

     node servidor/acceso.js            pone el icono y abre Mesa
     node servidor/acceso.js --solo     solo pone el icono

   El acceso directo abre Node con servidor/ventana.js: todo lo que se ejecuta
   (Node, Edge, cloudflared) va firmado por su autor, así que funciona donde
   Windows no deja usar programas sin firma. El archivo .lnk se escribe a mano
   para no depender de PowerShell, que en esos equipos va limitado. */

import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

/* Formato de Microsoft [MS-SHLLINK]: cabecera, dónde está el programa, textos
   y la misma ruta otra vez en el bloque que Windows usa para resolverla */
export function lnk({ target, args = "", dir = "", icon = "", name = "", minimized = false }) {
  const u16 = s => Buffer.from(s, "utf16le"), ansi = s => Buffer.from(s.replace(/[^\x20-\x7e]/g, "?") + "\0", "latin1");
  const head = Buffer.alloc(76);
  head.writeUInt32LE(76, 0);
  Buffer.from("0114020000000000c000000000000046", "hex").copy(head, 4);
  head.writeUInt32LE(0x2 | 0x4 | 0x10 | 0x20 | 0x40 | 0x80 | 0x200, 20);
  head.writeUInt32LE(0x20, 24);
  head.writeUInt32LE(minimized ? 7 : 1, 60);

  const vol = Buffer.alloc(17);
  vol.writeUInt32LE(17, 0); vol.writeUInt32LE(3, 4); vol.writeUInt32LE(16, 12);
  const a = ansi(target), w = u16(target + "\0"), empty = Buffer.alloc(1), wempty = Buffer.alloc(2);
  const info = Buffer.alloc(36), at = [36];
  for (const b of [vol, a, empty, w]) at.push(at[at.length - 1] + b.length);
  const size = at[4] + wempty.length;
  [size, 36, 1, at[0], at[1], 0, at[2], at[3], at[4]].forEach((n, i) => info.writeUInt32LE(n, i * 4));

  const text = s => { const n = Buffer.alloc(2); n.writeUInt16LE(s.length); return Buffer.concat([n, u16(s)]); };
  const env = Buffer.alloc(0x314);
  env.writeUInt32LE(0x314, 0); env.writeUInt32LE(0xa0000001, 4);
  a.copy(env, 8, 0, 259); w.copy(env, 268, 0, 518);
  return Buffer.concat([head, info, vol, a, empty, w, wempty, text(name), text(dir), text(args), text(icon), env, Buffer.alloc(4)]);
}

/* El escritorio puede estar en OneDrive: la ruta buena la sabe el registro */
function desktop() {
  const home = process.env.USERPROFILE || "";
  try {
    const out = execFileSync("cmd.exe", ["/d", "/c", "chcp 65001>nul & reg query \"HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders\" /v Desktop"], { encoding: "utf8", windowsHide: true, windowsVerbatimArguments: true });
    const m = /REG_(?:EXPAND_)?SZ\s+(.+?)\s*$/m.exec(out);
    if (m) return m[1].replace(/%([^%]+)%/g, (x, n) => process.env[n] ?? x);
  } catch { /* se usa la de siempre */ }
  return path.join(home, "Desktop");
}

export function putIcons({ root = RAIZ, node = process.execPath } = {}) {
  const link = lnk({
    target: node, args: `"${path.join(root, "servidor", "ventana.js")}"`, dir: root,
    icon: path.join(root, "public", "icons", "mesa.ico"), name: "Mesa", minimized: true
  });
  const done = [];
  for (const dir of [desktop(), path.join(process.env.APPDATA || "", "Microsoft", "Windows", "Start Menu", "Programs")]) {
    try { mkdirSync(dir, { recursive: true }); const f = path.join(dir, "Mesa.lnk"); writeFileSync(f, link); done.push(f); } catch (e) { console.error("  " + e.message); }
  }
  return done;
}

if (path.basename(process.argv[1] || "") === "acceso.js") {
  if (process.platform !== "win32") { console.log("El icono es solo para Windows."); process.exit(1); }
  const done = putIcons();
  if (!done.length) { console.error("\n  No se ha podido crear el icono.\n"); process.exit(1); }
  console.log("\n  Icono creado:\n" + done.map(f => "    " + f).join("\n"));
  console.log("\n  Abre Mesa siempre desde ese icono. Si mueves esta carpeta, vuelve a crearlo.\n");
  if (!process.argv.includes("--solo")) process.exit(spawnSync(process.execPath, [path.join(RAIZ, "servidor", "ventana.js")], { stdio: "inherit" }).status || 0);
}
