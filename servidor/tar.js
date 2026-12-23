/* Leer un .tar (el que da GitHub) sin dependencias. Devuelve los archivos
   normales con su ruta dentro de la carpeta raíz; enlaces, rutas absolutas y
   «..» se descartan. */

const str = (b, a, n) => { const s = b.subarray(a, a + n); const z = s.indexOf(0); return s.subarray(0, z < 0 ? n : z).toString("utf8"); };

export function readTar(buf) {
  const files = [];
  let at = 0, longName = "", pax = {};
  while (at + 512 <= buf.length) {
    const head = buf.subarray(at, at + 512);
    if (head.every(b => b === 0)) break;
    const size = parseInt(str(head, 124, 12).trim() || "0", 8);
    if (!Number.isFinite(size) || size < 0 || at + 512 + size > buf.length) throw new Error("La descarga ha llegado incompleta");
    const type = String.fromCharCode(head[156] || 48);
    const body = buf.subarray(at + 512, at + 512 + size);
    at += 512 + Math.ceil(size / 512) * 512;
    if (type === "x") {
      pax = {};
      let i = 0;
      while (i < body.length) {
        const sp = body.indexOf(32, i), len = parseInt(body.subarray(i, sp).toString(), 10);
        if (!(len > 0)) break;
        const rec = body.subarray(sp + 1, i + len - 1).toString("utf8"), eq = rec.indexOf("=");
        pax[rec.slice(0, eq)] = rec.slice(eq + 1);
        i += len;
      }
      continue;
    }
    if (type === "g") continue;
    if (type === "L") { longName = body.toString("utf8").replace(/\0+$/, ""); continue; }
    const prefix = str(head, 345, 155), short = str(head, 0, 100);
    const full = pax.path || longName || (prefix ? prefix + "/" + short : short);
    const mode = parseInt(str(head, 100, 8).trim() || "0", 8);
    longName = ""; pax = {};
    if (type !== "0" && type !== "\0") continue;
    const rel = full.split("/").slice(1).join("/");
    if (!rel || rel.startsWith("/") || /[\\:\0]/.test(rel) || rel.split("/").some(p => p === ".." || p === "." || p === "")) continue;
    files.push({ path: rel, body, exec: !!(mode & 0o111) });
  }
  return files;
}
