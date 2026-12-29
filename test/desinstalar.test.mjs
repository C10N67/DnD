/* Desinstalar Mesa: qué se borra y qué no. El borrado de verdad lo prueban en
   Windows escritorio/pruebas/ligera.mjs y humo.mjs. */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, rmdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { plan } from "../servidor/desinstalar.js";

let tmp;
before(async () => { tmp = await mkdtemp(path.join(tmpdir(), "mesa-desinstalar-")); });
after(() => rm(tmp, { recursive: true, force: true }));

const put = async (root, files) => { for (const f of files) { await mkdir(path.dirname(path.join(root, f)), { recursive: true }); await writeFile(path.join(root, f), "x"); } };
const wipe = async p => { for (const f of p.gone) await rm(f, { recursive: true, force: true }); for (const f of p.empty) await rmdir(f).catch(() => {}); };
const GAMES = ["campanas.json", "campanas/a/mesa.json", "images/a.webp", "copias/v1/campanas.json"], EXTRA = ["internet.json", "registro.txt", "actualizaciones/ultima.json"];
const portable = async (name, more = []) => {
  const parent = path.join(tmp, name, "MesaDnD"), here = path.join(parent, "Mesa"), local = path.join(tmp, name, "Local");
  await put(here, ["server.js", "package.json", "servidor/ventana.js", "node/node.exe", "Abrir Mesa (Windows).bat", "fotos/Goblin.png", ...[...GAMES, ...EXTRA].map(f => "data/" + f), ...more]);
  await put(local, ["Mesa/ventana/Default/Prefs", "Otra/cosa.txt"]);
  return { parent, local, here, data: path.join(here, "data"), fotos: path.join(here, "fotos"), env: { LOCALAPPDATA: local }, icons: () => [] };
};

test("borrarlo todo no deja nada de Mesa ni toca lo que no es suyo", async () => {
  const clean = await portable("todo");
  await wipe(plan({ ...clean, keep: false }));
  assert.equal(existsSync(clean.parent), false);
  assert.equal(existsSync(path.join(clean.local, "Mesa")), false);
  assert.ok(existsSync(path.join(clean.local, "Otra", "cosa.txt")));

  const mixed = await portable("mezcla", ["mis notas.txt"]), p = plan({ ...mixed, keep: false });
  assert.deepEqual(p.foreign, ["mis notas.txt"]);
  await wipe(p);
  assert.ok(existsSync(path.join(mixed.here, "mis notas.txt")));
  assert.equal(existsSync(mixed.data), false);
});

test("al conservar siguen las partidas y sus fotos, pero no la clave del túnel", async () => {
  const m = await portable("conservar");
  await wipe(plan({ ...m, keep: true }));
  for (const f of GAMES) assert.ok(existsSync(path.join(m.data, f)), f);
  assert.ok(existsSync(path.join(m.fotos, "Goblin.png")));
  for (const f of EXTRA) assert.equal(existsSync(path.join(m.data, f)), false, f);
  assert.equal(existsSync(path.join(m.here, "server.js")), false);

  const casa = path.join(tmp, "Roaming", "Mesa"), prog = path.join(tmp, "Programs", "Mesa");
  await put(casa, ["juego/server.js", "aplicacion.json", "ventana/Prefs", "partidas-antes-2026/campanas.json", ...[...GAMES, ...EXTRA].map(f => "partidas/" + f)]);
  await put(prog, ["Mesa.exe", "Uninstall Mesa.exe"]);
  const installed = { here: path.join(casa, "juego"), data: path.join(casa, "partidas"), fotos: path.join(casa, "fotos"), program: path.join(prog, "Mesa.exe"), env: {} };
  await wipe(plan({ ...installed, keep: true }));
  for (const f of ["partidas/campanas/a/mesa.json", "partidas-antes-2026/campanas.json"]) assert.ok(existsSync(path.join(casa, f)), f);
  for (const f of ["juego", "ventana", "aplicacion.json", "partidas/internet.json"]) assert.equal(existsSync(path.join(casa, f)), false, f);
  await wipe(plan({ ...installed, keep: false }));
  assert.equal(existsSync(casa), false);
});

test("ante la duda no se ofrece", async () => {
  const shared = await portable("descargas", ["desktop.ini"]), dev = await portable("git", [".git/HEAD"]), m = await portable("datos");
  for (const p of [plan({ ...shared, keep: false }), plan({ ...dev, keep: false }), plan({ ...m, data: path.join(tmp, "otro"), keep: false }), plan({ ...m, home: m.here, keep: false }), plan({ ...m, program: path.join(tmp, "nada", "Mesa.exe"), keep: false })]) {
    assert.ok(p.error);
    assert.equal(p.gone, undefined);
  }
});
