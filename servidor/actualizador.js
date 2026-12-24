/* Mesa: el actualizador.

   Mira si en main hay una versión más nueva, enseña al DM sus notas y, si
   quiere, la instala. Nada se instala solo.

   Qué se considera nuevo: un número de versión mayor en package.json, o el
   mismo número con cambios posteriores en main (una «revisión»).

   Cómo se instala:
     1. Se descarga main entero y se desempaqueta aparte (data/actualizaciones).
     2. El código nuevo comprueba las campañas de verdad (servidor/comprobar.js):
        si algo de las fichas o los mapas no cupiera, se para y se dice qué.
     3. Copia de seguridad de los datos en data/copias.
     4. Se cambian solo los archivos distintos; los anteriores se guardan.
     5. Otro proceso toma el relevo (relevo.js). Si no arranca, se deshace.

   No se tocan nunca: data/, fotos/, node/, node_modules/, .git/ ni cloudflared.
   En un clon de git limpio y en main, el paso 4 es un avance rápido de git. */

import { promises as fs, existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { execFile as execFileCb } from "node:child_process";
import { gunzip as gunzipCb } from "node:zlib";
import { readTar } from "./tar.js";

/* Sin ventana: al abrir Mesa desde el icono, cada programa abriría una negra */
const run = promisify(execFileCb), execFile = (bin, args, o = {}) => run(bin, args, { windowsHide: true, ...o });
const gunzip = promisify(gunzipCb);
const REPO = "aleexnager/DnD";
const KEEP = /^(data|fotos|node|node_modules|\.git)(\/|$)|^cloudflared/;
const EVERY = 30 * 60 * 1000;
const MAX_TAR = 400 * 1024 * 1024;

export const cmpVersion = (a, b) => {
  const p = v => String(v || "0").replace(/^v/, "").split(/[.-]/).map(n => parseInt(n, 10) || 0);
  const x = p(a), y = p(b);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0) ? 1 : -1;
  return 0;
};
const isSha = s => /^[0-9a-f]{40}$/.test(String(s || "").trim());
const readJSON = async f => { try { return JSON.parse(await fs.readFile(f, "utf8")); } catch { return null; } };

/* De dónde sale la versión nueva. MESA_ORIGEN permite apuntar a otro sitio
   (las pruebas ponen ahí un servidor de mentira). */
function sources() {
  const o = process.env.MESA_ORIGEN;
  return o
    ? { raw: f => `${o}/raw/${f}`, head: `${o}/commit`, compare: (a, b) => `${o}/compare/${a}...${b}`, tar: () => `${o}/tar` }
    : { raw: f => `https://raw.githubusercontent.com/${REPO}/main/${f}`, head: `https://api.github.com/repos/${REPO}/commits/main`,
      compare: (a, b) => `https://api.github.com/repos/${REPO}/compare/${a}...${b}`,
      tar: sha => `https://codeload.github.com/${REPO}/tar.gz/${sha || "refs/heads/main"}` };
}
async function get(url, type = "json") {
  const res = await fetch(url, { headers: { "User-Agent": "mesa-actualizador" }, signal: AbortSignal.timeout(15000), cache: "no-store" });
  if (!res.ok) throw Object.assign(new Error(`${res.status} en ${new URL(url).host}`), { status: res.status });
  return type === "json" ? res.json() : res;
}

/* Deja la carpeta como estaba antes de la última instalación. Lee de disco lo
   que hay que deshacer: lo puede llamar el guardián, que es código más viejo. */
export async function undoInstall({ here, data }) {
  const work = path.join(data, "actualizaciones"), before = path.join(work, "anterior");
  const plan = await readJSON(path.join(work, "anterior.json"));
  if (!plan) throw new Error("no hay copia de la versión anterior");
  if (plan.git) await execFile("git", ["reset", "--keep", plan.git], { cwd: here });
  else {
    for (const f of plan.changed) await fs.copyFile(path.join(before, f), path.join(here, f));
    for (const f of plan.added) await fs.rm(path.join(here, f), { force: true });
  }
  if (plan.backup && existsSync(plan.backup)) {
    for (const f of await fs.readdir(plan.backup)) await fs.cp(path.join(plan.backup, f), path.join(data, f), { recursive: true, force: true });
  }
  await fs.writeFile(path.join(work, "ultima.json"), JSON.stringify({ from: plan.to, to: plan.from, at: Date.now(), failed: true }));
}

export function createUpdater({ here, data, version, enabled = true, onChange = () => {}, gameFiles = () => [], saveAll = async () => {}, handOver }) {
  const work = path.join(data, "actualizaciones"), stage = path.join(work, "nueva"), before = path.join(work, "anterior");
  const src = sources();
  let st = { state: enabled ? "idle" : "off", latest: null, notes: [], commits: [], progress: 0, error: "", report: null, checked: 0, installed: null, mode: "files", why: "" };
  const set = next => { st = { ...st, ...next }; onChange(); };
  let running = null, stopped = false, timer = null;

  /* Qué confirmación de git es esta copia, si se sabe */
  async function currentSha() {
    if (existsSync(path.join(here, ".git"))) {
      try { return (await execFile("git", ["rev-parse", "HEAD"], { cwd: here })).stdout.trim(); } catch { return ""; }
    }
    try { const s = readFileSync(path.join(here, "servidor", "commit.txt"), "utf8").trim(); return isSha(s) ? s : ""; } catch { return ""; }
  }
  /* ¿Se puede instalar desde aquí? Un clon de git con trabajo propio no se toca */
  async function installMode() {
    if (!existsSync(path.join(here, ".git"))) {
      try { await fs.access(path.join(here, "server.js"), fs.constants.W_OK); return { mode: "files", why: "" }; }
      catch { return { mode: "manual", why: "readonly" }; }
    }
    try {
      const branch = (await execFile("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd: here })).stdout.trim();
      if (branch !== "main") return { mode: "manual", why: "branch" };
      const dirty = (await execFile("git", ["status", "--porcelain", "--untracked-files=no"], { cwd: here })).stdout.trim();
      return dirty ? { mode: "manual", why: "dirty" } : { mode: "git", why: "" };
    } catch { return { mode: "manual", why: "nogit" }; }
  }

  async function check(force = false) {
    if (!enabled || stopped) return st;
    if (running) { await running; return st; }
    if (["downloading", "verifying", "confirm", "installing", "restarting"].includes(st.state)) return st;
    if (!force && Date.now() - st.checked < 60 * 1000) return st;
    running = (async () => {
      if (force) set({ state: "checking", error: "" });
      try {
        const [pkg, news] = await Promise.all([get(src.raw("package.json")), get(src.raw("public/novedades.json")).catch(() => null)]);
        const latest = { version: String(pkg.version || "").slice(0, 20), sha: "", date: "" };
        const mine = await currentSha();
        /* La API de GitHub limita las peticiones sin cuenta: si no contesta,
           basta con el número de versión */
        let commits = [], behind = 0;
        try {
          const head = await get(src.head);
          latest.sha = isSha(head.sha) ? head.sha : "";
          latest.date = String(((head.commit || {}).committer || {}).date || "");
          if (latest.sha && mine && latest.sha !== mine) {
            const cmp = await get(src.compare(mine, latest.sha));
            behind = Number(cmp.ahead_by) || 0;
            commits = (cmp.commits || []).filter(c => ((c.parents || []).length < 2)).slice(-30).reverse()
              .map(c => ({ sha: String(c.sha).slice(0, 7), title: String((c.commit || {}).message || "").split("\n")[0].slice(0, 160), date: String((((c.commit || {}).committer) || {}).date || "") }));
          }
        } catch { /* sin la API no hay lista de cambios, pero sí versión */ }
        const newer = cmpVersion(latest.version, version) > 0;
        const same = cmpVersion(latest.version, version) === 0;
        const notes = (news && Array.isArray(news.versiones) ? news.versiones : []).filter(v => cmpVersion(v.version, version) > 0);
        const how = newer || (same && behind) ? await installMode() : { mode: "files", why: "" };
        set({ state: newer || (same && behind > 0) ? "new" : "current", kind: newer ? "version" : behind ? "revision" : "", latest, notes, commits, checked: Date.now(), error: "", ...how });
      } catch (e) {
        /* Sin internet no pasa nada: solo se cuenta si lo ha pedido el DM */
        set({ state: st.state === "new" ? "new" : "idle", checked: Date.now(), error: force ? "No se ha podido preguntar a GitHub: " + (e.cause && e.cause.code ? e.cause.code : e.message) : "" });
      }
    })();
    await running;
    running = null;
    return st;
  }

  async function download() {
    set({ state: "downloading", progress: 0, error: "", report: null });
    const res = await fetch(src.tar(st.latest && st.latest.sha), { headers: { "User-Agent": "mesa-actualizador" }, signal: AbortSignal.timeout(15 * 60 * 1000) });
    if (!res.ok || !res.body) throw new Error(`La descarga ha fallado (${res.status})`);
    const total = Number(res.headers.get("content-length")) || 0;
    const parts = [];
    let got = 0, told = 0;
    for await (const chunk of res.body) {
      if (cancelled) throw new Error("cancelada");
      parts.push(chunk);
      got += chunk.length;
      if (got > MAX_TAR) throw new Error("La descarga es demasiado grande");
      if (Date.now() - told > 250) { told = Date.now(); set({ progress: total ? Math.min(.99, got / total) : 0, bytes: got }); }
    }
    const files = readTar(await gunzip(Buffer.concat(parts), { maxOutputLength: MAX_TAR * 2 }));
    const names = new Set(files.map(f => f.path));
    for (const must of ["package.json", "server.js", "public/index.html", "servidor/comprobar.js"]) if (!names.has(must)) throw new Error("La descarga no parece Mesa: falta " + must);
    await fs.rm(stage, { recursive: true, force: true });
    const dirs = new Set();
    for (const f of files) {
      if (KEEP.test(f.path)) continue;
      const to = path.join(stage, f.path), dir = path.dirname(to);
      if (!dirs.has(dir)) { await fs.mkdir(dir, { recursive: true }); dirs.add(dir); }
      await fs.writeFile(to, f.body, { mode: f.exec ? 0o755 : 0o644 });
    }
    return files.map(f => f.path).filter(p => !KEEP.test(p));
  }

  async function verify() {
    set({ state: "verifying", progress: 1 });
    await saveAll();
    await execFile(process.execPath, ["--check", path.join(stage, "server.js")]);
    const { stdout } = await execFile(process.execPath, [path.join(stage, "servidor", "comprobar.js"), ...gameFiles()], { maxBuffer: 32 * 1024 * 1024, timeout: 5 * 60 * 1000 });
    const report = JSON.parse(stdout);
    report.games.forEach(g => { delete g.file; });
    report.ok = report.games.every(g => !g.error && !g.lost.length);
    return report;
  }

  /* Los datos, aparte, antes de tocar nada. Las imágenes no se copian: nunca
     cambian ni se borran, y las copias se quedarían con todo el disco. */
  async function backup() {
    const root = path.join(data, "copias");
    const name = new Date().toISOString().slice(0, 19).replace(/[T:]/g, "-") + "-v" + version;
    const to = path.join(root, name);
    await fs.mkdir(to, { recursive: true });
    for (const f of ["campanas.json", "campanas", "mesa.json", "wallmodel.json"]) {
      if (existsSync(path.join(data, f))) await fs.cp(path.join(data, f), path.join(to, f), { recursive: true });
    }
    const all = (await fs.readdir(root)).filter(n => /^\d{4}-/.test(n)).sort();
    for (const old of all.slice(0, -10)) await fs.rm(path.join(root, old), { recursive: true, force: true });
    return to;
  }

  async function apply(names, saved) {
    set({ state: "installing" });
    await fs.rm(before, { recursive: true, force: true });
    await fs.mkdir(before, { recursive: true });
    const planFile = path.join(work, "anterior.json");
    const plan = { from: version, to: st.latest.version, backup: saved, git: "", changed: [], added: [] };
    if (st.mode === "git") {
      plan.git = await currentSha();
      await fs.writeFile(planFile, JSON.stringify(plan));
      const sha = (await fs.readFile(path.join(stage, "servidor", "commit.txt"), "utf8")).trim();
      await execFile("git", ["fetch", "origin", "main"], { cwd: here, timeout: 5 * 60 * 1000 });
      await execFile("git", ["merge", "--ff-only", isSha(sha) ? sha : "origin/main"], { cwd: here });
      return;
    }
    const manifestFile = path.join(work, "archivos.json");
    const old = (await readJSON(manifestFile)) || [];
    const list = new Set(names);
    const todo = [];
    for (const f of names) {
      const now = path.join(here, f);
      const next = await fs.readFile(path.join(stage, f));
      const cur = existsSync(now) ? await fs.readFile(now) : null;
      if (cur && cur.equals(next)) continue;
      (cur ? plan.changed : plan.added).push(f);
      todo.push(f);
      if (cur) { await fs.mkdir(path.dirname(path.join(before, f)), { recursive: true }); await fs.writeFile(path.join(before, f), cur); }
    }
    /* Lo que la versión anterior instaló y esta ya no trae */
    const gone = old.filter(f => typeof f === "string" && !list.has(f) && !KEEP.test(f) && !f.split("/").includes("..") && existsSync(path.join(here, f)));
    for (const f of gone) { plan.changed.push(f); await fs.mkdir(path.dirname(path.join(before, f)), { recursive: true }); await fs.copyFile(path.join(here, f), path.join(before, f)); }
    await fs.writeFile(planFile, JSON.stringify(plan));
    try {
      for (const f of todo) {
        const to = path.join(here, f);
        await fs.mkdir(path.dirname(to), { recursive: true });
        await fs.copyFile(path.join(stage, f), to);
      }
      for (const f of gone) await fs.rm(path.join(here, f), { force: true });
    } catch (e) {
      await undoInstall({ here, data }).catch(() => {});
      throw e;
    }
    await fs.writeFile(manifestFile, JSON.stringify(names));
  }

  let cancelled = false, staged = null;
  async function install({ force = false } = {}) {
    if (!enabled || !["new", "confirm"].includes(st.state) || st.mode === "manual") return;
    cancelled = false;
    try {
      if (!staged) staged = await download();
      const report = await verify();
      set({ report });
      if (!report.ok && !force) return set({ state: "confirm" });
      const saved = await backup();
      await apply(staged, saved);
      await fs.writeFile(path.join(work, "ultima.json"), JSON.stringify({ from: version, to: st.latest.version, at: Date.now(), report }));
      await fs.rm(stage, { recursive: true, force: true });
      set({ state: "restarting" });
      stop();
      setTimeout(() => handOver(() => undoInstall({ here, data })), 700);
    } catch (e) {
      staged = null;
      const msg = String((e && (e.stderr || e.message)) || e).trim().split("\n").slice(-1)[0].slice(0, 300);
      set({ state: "new", error: cancelled ? "" : "No se ha podido actualizar: " + msg });
    }
  }
  function cancel() {
    cancelled = true;
    staged = null;
    if (st.state === "confirm") set({ state: "new", report: null });
  }
  function stop() { stopped = true; clearInterval(timer); }

  return {
    check, install, cancel, stop,
    view: () => ({ version, ...st }),
    /* El DM ya ha visto que se ha actualizado */
    async seen() {
      const f = path.join(work, "ultima.json"), last = await readJSON(f);
      if (last) await fs.writeFile(f, JSON.stringify({ ...last, seen: true })).catch(() => {});
      set({ installed: null });
    },
    async start() {
      const last = await readJSON(path.join(work, "ultima.json"));
      if (last && !last.seen && last.to === version) set({ installed: { from: last.from, to: last.to, failed: !!last.failed, at: last.at } });
      if (!enabled) return;
      setTimeout(() => check().catch(() => {}), 1500).unref();
      timer = setInterval(() => check().catch(() => {}), EVERY);
      timer.unref();
    }
  };
}
