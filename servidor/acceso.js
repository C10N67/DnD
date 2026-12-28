/* Pone el icono de Mesa en el escritorio y en el menú Inicio de Windows.

     node servidor/acceso.js            pone el icono y abre Mesa
     node servidor/acceso.js --solo     solo pone el icono

   El acceso directo abre Node con servidor/ventana.js: todo lo que se ejecuta
   (Node, Edge, cloudflared) va firmado por su autor, así que funciona donde
   Windows no deja usar programas sin firma. El archivo .lnk se escribe a mano
   para no depender de PowerShell, que en esos equipos va limitado. */

import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

/* La ruta como la recorre el Explorador: Este equipo, la unidad y un elemento
   por carpeta. Sin esto Windows da el acceso directo por vacío. */
function idList(target) {
  const parts = path.win32.normalize(target).split("\\"), drive = /^[a-z]:$/i.test(parts[0]);
  if (!drive) return null;             // una carpeta de red: se queda con la ruta escrita
  const item = body => { const n = Buffer.alloc(2); n.writeUInt16LE(body.length + 2); return Buffer.concat([n, body]); };
  const disk = Buffer.alloc(23);
  disk[0] = 0x2f; disk.write(parts[0] + "\\", 1, "latin1");
  const items = [item(Buffer.from("1f50e04fd020ea3a6910a2d808002b30309d", "hex")), item(disk)];
  parts.slice(1).forEach((name, i, all) => {
    const file = i === all.length - 1, head = Buffer.alloc(12);
    head[0] = file ? 0x32 : 0x31;
    head.writeUInt16LE(file ? 0x20 : 0x10, 10);
    let short = Buffer.from(name.replace(/[^\x20-\x7e]/g, "_") + "\0", "latin1");
    if (short.length % 2) short = Buffer.concat([short, Buffer.alloc(1)]);
    const long = Buffer.from(name + "\0", "utf16le"), ext = Buffer.alloc(20);
    ext.writeUInt16LE(20 + long.length + 2, 0); ext.writeUInt16LE(3, 2);
    ext.writeUInt32LE(0xbeef0004, 4); ext.writeUInt16LE(0x14, 16);
    const at = Buffer.alloc(2);
    at.writeUInt16LE(2 + head.length + short.length);
    items.push(item(Buffer.concat([head, short, ext, long, at])));
  });
  const all = Buffer.concat([...items, Buffer.alloc(2)]), size = Buffer.alloc(2);
  size.writeUInt16LE(all.length);
  return Buffer.concat([size, all]);
}

/* Formato de Microsoft [MS-SHLLINK]: cabecera, elementos, ruta y textos */
export function lnk({ target, args = "", dir = "", icon = "", name = "", minimized = false }) {
  const u16 = s => Buffer.from(s, "utf16le"), ansi = s => Buffer.from(s.replace(/[^\x20-\x7e]/g, "?") + "\0", "latin1");
  const head = Buffer.alloc(76);
  head.writeUInt32LE(76, 0);
  Buffer.from("0114020000000000c000000000000046", "hex").copy(head, 4);
  const ids = idList(target);
  head.writeUInt32LE((ids ? 0x1 : 0) | 0x2 | 0x4 | 0x10 | 0x20 | 0x40 | 0x80, 20);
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
  return Buffer.concat([head, ids || Buffer.alloc(0), info, vol, a, empty, w, wempty, text(name), text(dir), text(args), text(icon), Buffer.alloc(4)]);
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

const places = () => [desktop(), path.join(process.env.APPDATA || "", "Microsoft", "Windows", "Start Menu", "Programs")];
/* Los iconos que abren la Mesa de esta carpeta, y no la de otra */
export const iconFiles = root => places().map(d => path.join(d, "Mesa.lnk")).filter(f => {
  try { return readFileSync(f).includes(Buffer.from(path.join(root, "servidor", "ventana.js"), "utf16le")); } catch { return false; }
});

export function putIcons({ root = RAIZ, node = process.execPath } = {}) {
  const link = lnk({
    target: node, args: `"${path.join(root, "servidor", "ventana.js")}"`, dir: root,
    icon: path.join(root, "public", "icons", "mesa.ico"), name: "Mesa", minimized: true
  });
  const done = [];
  for (const dir of places()) {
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
