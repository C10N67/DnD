/* Cuándo se enseña la dirección de internet (servidor/tunel.js), con un reloj de mentira */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { addressReady } from "../servidor/tunel.js";

function mundo({ nombre = 0, entra = 0, dns = true, web = true, conecta = 0 }) {
  let t = 0;
  const vistas = [];
  return { get t() { return t; }, vistas, opciones: {
    now: () => t, pause: async ms => { t += ms; }, joined: () => t >= conecta,
    names: dns ? async () => t >= nombre : async () => null,
    probe: async () => { vistas.push(t); return web ? t >= entra : null; }
  } };
}

test("espera a que exista el nombre y a que se entre de verdad", async () => {
  const m = mundo({ nombre: 150000, entra: 190000 });
  assert.equal(await addressReady("x", m.opciones), "lista");
  assert.ok(m.t >= 190000 && m.t < 200000, String(m.t));
  assert.ok(m.vistas[0] >= 150000, "no se entra antes de que exista el nombre: Cloudflare recordaría el fallo");
});
test("si la red no deja preguntar por el nombre, basta con entrar", async () => {
  const m = mundo({ dns: false, entra: 100000 });
  assert.equal(await addressReady("x", m.opciones), "lista");
  assert.ok(m.t >= 100000 && m.t < 125000, String(m.t));
});
test("si no deja comprobar nada, se da por buena tras cuatro minutos", async () => {
  const m = mundo({ dns: false, web: false });
  assert.equal(await addressReady("x", m.opciones), "lista");
  assert.ok(m.t >= 240000 && m.t < 260000, String(m.t));
});
test("un nombre que no llega nunca, un túnel que no conecta y uno que ya no se quiere", async () => {
  assert.equal(await addressReady("x", mundo({ nombre: Infinity }).opciones), "sin nombre");
  assert.equal(await addressReady("x", mundo({ entra: Infinity }).opciones), "sin nombre");
  const m = mundo({ conecta: Infinity });
  assert.equal(await addressReady("x", m.opciones), "sin conectar");
  assert.ok(m.t <= 46000);
  assert.equal(await addressReady("x", { ...mundo({}).opciones, alive: () => false }), "parada");
});

test("si Cloudflare olvida el túnel tras un corte, se pide otra dirección", { skip: process.platform === "win32", timeout: 30000 }, async () => {
  const tmp = await mkdtemp(path.join(tmpdir(), "mesa-tunel-")), falso = path.join(tmp, "cloudflared"), PORT = 24500 + Math.floor(Math.random() * 1500);
  /* El primero da una dirección y al rato solo recibe negativas; no se cierra solo */
  await writeFile(falso, `#!/usr/bin/env node
const fs = require("fs"), ya = ${JSON.stringify(path.join(tmp, "ya"))}, otra = fs.existsSync(ya);
fs.writeFileSync(ya, "1");
console.error("INF |  https://" + (otra ? "la-nueva" : "la-vieja") + ".trycloudflare.com  |");
if (!otra) setTimeout(() => { for (let i = 0; i < 2; i++) console.error('ERR Register tunnel error from server side error="Failed to get tunnel" connIndex=0'); }, 1500);
setInterval(() => {}, 1000);
`);
  await chmod(falso, 0o755);
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
  const h = spawn(process.execPath, [path.join(root, "server.js"), "--port", String(PORT), "--data", path.join(tmp, "datos"), "--sin-novedades", "--internet"],
    { stdio: "ignore", env: { ...process.env, MESA_CLOUDFLARED: falso, MESA_TUNEL_ESPERA: "0", MESA_RELEVO: "", MESA_APP: "", MESA_ID: "" } });
  const until = async url => { for (let i = 0; i < 150; i++) { const x = await fetch(`http://127.0.0.1:${PORT}/api/hello`).then(r => r.json(), () => ({})); if (x.publicUrl === url) return; await new Promise(r => setTimeout(r, 80)); } throw new Error("no ha salido " + url); };
  try {
    await until("https://la-vieja.trycloudflare.com");
    await until("https://la-nueva.trycloudflare.com");
  } finally { h.kill("SIGTERM"); await new Promise(r => h.once("exit", r)); await rm(tmp, { recursive: true, force: true }); }
});
