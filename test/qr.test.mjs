/* El QR para entrar */
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { qrMatrix, qrSVG } from "../public/js/qr.js";

/* Lector mínimo e independiente del generador: deshace la máscara, recorre los
   módulos y separa los bloques, para volver al texto */
function leer(m) {
  const n = m.length, v = (n - 17) / 4, res = Array.from({ length: n }, () => Array(n).fill(false));
  const tapa = (x, y, w, h) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (m[j] && i >= 0 && i < n) res[j][i] = true; };
  tapa(0, 0, 9, 9); tapa(n - 8, 0, 8, 9); tapa(0, n - 8, 9, 8); tapa(6, 0, 1, n); tapa(0, 6, n, 1);
  const centros = [[], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]][v];
  for (const x of centros) for (const y of centros) if (!(x === 6 && y === 6) && !(x === 6 && y === n - 7) && !(x === n - 7 && y === 6)) tapa(x - 2, y - 2, 5, 5);
  if (v >= 7) { tapa(n - 11, 0, 3, 6); tapa(0, n - 11, 6, 3); }
  const f = [[2, 8], [3, 8], [4, 8]].map(([x, y]) => m[y][x] ? 1 : 0), mask = (f[0] << 2 | f[1] << 1 | f[2]) ^ 0b101;
  const on = [(i, j) => (i + j) % 2, i => i % 2, (i, j) => j % 3, (i, j) => (i + j) % 3, (i, j) => (Math.floor(i / 2) + Math.floor(j / 3)) % 2,
    (i, j) => i * j % 2 + i * j % 3, (i, j) => (i * j % 2 + i * j % 3) % 2, (i, j) => (i * j % 3 + (i + j) % 2) % 2][mask];
  const bits = [];
  for (let c = n - 1, sube = true; c > 0; c -= 2, sube = !sube) {
    if (c === 6) c--;
    for (let k = 0; k < n; k++) { const y = sube ? n - 1 - k : k; for (const x of [c, c - 1]) if (!res[y][x]) bits.push((m[y][x] ? 1 : 0) ^ (on(y, x) === 0 ? 1 : 0)); }
  }
  const total = [0, 16, 28, 44, 64, 86, 108, 124, 154, 182, 216][v];       // datos con corrección M
  const bloques = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5][v], largo = bloques - total % bloques;
  const cw = []; for (let i = 0; i < total; i++) cw.push(parseInt(bits.slice(i * 8, i * 8 + 8).join(""), 2));
  const b = Array.from({ length: bloques }, () => []), corto = Math.floor(total / bloques); let p = 0;
  for (let i = 0; i <= corto; i++) for (let k = 0; k < bloques; k++) if (i < corto || k >= largo) b[k].push(cw[p++]);
  const s = b.flat().map(x => x.toString(2).padStart(8, "0")).join(""), cab = v < 10 ? 8 : 16;
  assert.equal(s.slice(0, 4), "0100");
  const cuantos = parseInt(s.slice(4, 4 + cab), 2);
  return Buffer.from(Array.from({ length: cuantos }, (_, i) => parseInt(s.slice(4 + cab + i * 8, 12 + cab + i * 8), 2))).toString("utf8");
}

test("el QR se lee y dice exactamente la dirección, en todas las versiones", () => {
  for (const largo of [5, 14, 20, 26, 40, 60, 80, 100, 120, 150, 180, 213]) {
    const t = ("http://192.168.1.35:8080/?role=player&x=" + "abñ9".repeat(60)).slice(0, largo);
    let corto = t; while (Buffer.byteLength(corto) > 213) corto = corto.slice(0, -1);
    assert.equal(leer(qrMatrix(corto)), corto);
  }
  assert.throws(() => qrMatrix("x".repeat(214)));
  assert.match(qrSVG("http://192.168.1.35:8080"), /^<svg class="qr" viewBox="0 0 (\d+) \1"/);
});

test("la corrección de errores es la del estándar", () => {
  /* Huella de una matriz contrastada con la de qrcode-terminal (Kazuhiko Arase) */
  const h = createHash("sha256").update(qrMatrix("http://192.168.1.35:8080/?role=player", 0).map(r => r.map(Number).join("")).join("\n")).digest("hex");
  assert.equal(h, "4ae2cb6a8704ce724de5df1d7898fc2b9504404862d349f8ed21d082eb68d8a3");
});
