/* La foto quieta de cada escena viva (public/art/escenas/<id>.webp): la que se
   ve mientras carga la animación, sin WebGL y en el selector del launcher.

     npm start                                   # en otra ventana
     node tools/escenas/fotos.mjs http://localhost:8080 [id ...]

   Hace falta Playwright (npm i --no-save playwright): no es dependencia de Mesa. */
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const [url, ...only] = process.argv.slice(2);
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 752 }, serviceWorkers: "block" })).newPage();
page.on("console", m => { if (/Escena/.test(m.text())) console.log(m.text()); });
await page.goto(url + "/novedades.json");
const out = await page.evaluate(async only => {
  document.head.append(Object.assign(document.createElement("base"), { href: "/" }));
  const c = document.createElement("canvas"); c.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh"; document.body.append(c);
  const m = await import("/js/escenas.js"), s = m.createScenes(c), out = {};
  s.pause(true);
  for (const id of only.length ? only : m.SCENE_NAMES) { await s.show(id, { instant: true }); s.freeze(id === "tormenta" ? 14 : 12, 1); /* A los 14 el haz del faro barre el mar */ out[id] = c.toDataURL("image/webp", .86); }
  return out;
}, only);
for (const [id, data] of Object.entries(out)) { const b = Buffer.from(data.split(",")[1], "base64"); writeFileSync(new URL(`../../public/art/escenas/${id}.webp`, import.meta.url), b); console.log(id, Math.round(b.length / 1024) + " KB"); }
await browser.close();
