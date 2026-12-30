/* Mesa · trabajador de fondo (service worker)

   Lo justo para que Mesa se instale como aplicación y arranque rápido:

   - La aplicación (HTML, CSS, JS, iconos) se pide primero a la red y, si no
     hay, se saca de la copia guardada. Así una versión nueva del servidor
     llega en cuanto se recarga, y sin red el menú de entrada sigue abriendo.
   - Planos, retratos y documentos de la biblioteca (/img/, y el PDF de serie) no cambian nunca: se guardan la primera vez y
     no se vuelven a descargar. En un móvil, un plano de 2 MB por recarga se
     nota.
   - La partida en sí (/api/) no se toca jamás: el estado vivo, las tiradas y
     el flujo de cambios van siempre directos al servidor.

   Todas las rutas son relativas al sitio donde vive Mesa: en GitHub Pages es
   una subcarpeta (/DnD/), no la raíz. */

const VERSION = "mesa-2.48.0";
const SHELL_CACHE = VERSION + "-app";
const IMG_CACHE = "mesa-img";
const IMG_LIMIT = 80;
const DEMO_IMG_CACHE = "mesa-demo-img";   // lo que se sube en la versión de prueba: no se recorta
const SOUND_CACHE = "mesa-sonidos";       // la biblioteca de sonidos: no cambia, se baja una vez

const BASE = new URL("./", self.location.href);
const SHELL = [
  "./",
  "css/mesa.css", "css/efectos.css", "css/launcher.css",
  "fonts/grenze.woff2", "fonts/roboto.woff2", "fonts/roboto-italic.woff2",
  "manifest.webmanifest",
  "icons/icon.svg",
  "icons/icon-192.png",
  "novedades.json",
  ...["castillo", "dragon", "bosque", "tormenta", "cripta", "portal", "taberna", "fragua", "cascada"].map(n => `art/escenas/${n}.webp`),
  ...["desierto", "paso", "robledal", "capital", "pantano", "llanura", "fiordo", "costa", "ruinas", "minas", "puerto"].map(n => `art/escenas/mini/${n}.webp`), "js/musica-clasica.js", "js/escena-inicial.js",
  "js/main.js", "js/ventana.js", "js/launcher.js", "js/escenas.js", "js/escenas-tinta.js", "js/escenas-datos.js", "js/campanas.js", "js/conjuntos.js", "js/paquete.js", "js/net.js", "js/conexion.js", "js/util.js", "js/i18n-launcher.js", "js/i18n.js", "js/icons.js", "js/fullscreen.js",
  "js/schema.js", "js/ataques-core.js", "js/foes-order.js", "js/i18n-combate.js", "js/catalog.js", "js/bestiario-datos.js", "js/bestiario-homebrew.js", "js/bestiario-mundo.js", "js/nombres.js", "js/caras.js", "js/los.js", "js/trazos.js", "js/map.js", "js/auras.js", "js/dice.js",
  "js/dice-panel.js", "js/attacks.js", "js/attacks-core.js", "js/char-editor.js", "js/hoja.js", "js/chips.js", "js/dice3d.js", "js/dice3d-core.js",
  "js/dm.js", "js/retratos.js", "js/player.js", "js/screen.js", "js/party.js", "js/qr.js", "js/efectos.js", "js/combatefx.js",
  "js/engine.js", "js/sync.js", "js/local.js", "js/local-host.js", "js/local-worker.js",
  "js/spells.js", "js/spellbook.js", "js/statblock.js", "js/sheet.js", "js/list-editor.js", "js/despliegue.js", "js/orden-tarjetas.js", "js/rollable.js", "js/sound-core.js", "js/ambient.js", "js/sound-library.js", "js/creador.js", "js/creador-datos.js", "js/creador-arte.js", "js/voice.js", "js/portals.js", "js/forja.js", "js/forja-core.js", "js/forja-draw.js", "js/forja-mats.js", "js/forja-scenes.js", "js/forja-props.js", "js/mapmotion.js", "js/forja-real.js", "js/forja-sprites.js", "js/mapfx.js", "js/atmos.js", "js/atmos-core.js", "js/chars-io.js",
  "js/library.js", "js/library-core.js", "js/tour.js", "js/tour-content.js", "js/tour-example.js", "js/estilos.js", "js/estilos-galeria.js", "js/libros/reglas.js", "js/libros/jugador.js", "js/libros/conjuros.js", "js/libros/conjuros-lista.js", "js/libros/conjuros-mec.js", "js/libros/conjuros-en.js", "js/libros/jugador-en.js", "js/libros/bestiario.js", "js/libros/objetos.js", "js/libros/objetos-datos.js", "js/libros/srd.js",
  /* Lo que usa el agua y la lava en cualquier aparato; el resto de texturas,
     objetos y escenarios de la forja se guarda al usarse: solo los necesita quien dibuja */
  "tex/oleaje.webp", "tex/lava.webp",
  "js/gridfind.js", "js/gridfit.js", "js/wallfind.js", "js/mapnet.js", "js/plan-worker.js", "js/freewalls.js",
  "modelos/muros.bin",
  /* Las escenas de los huecos sin imagen, quietas */
  ...["retrato", "clase", "especie", "trasfondo", "mesa", "monstruo", "mapa", "grimorio", "cofre", "pluma"].map(n => `art/creador/muestras/${n}-fija.webp`),
  /* Siluetas del creador de personajes */
  ...["barbaro", "bardo", "clerigo", "druida", "guerrero", "monje", "paladin", "explorador", "picaro", "hechicero", "brujo", "mago",
    "humano", "elfo", "enano", "mediano", "draconido", "gnomo", "semielfo", "semiorco", "tiefling"].map(n => `art/creador/${n}.svg`)
].map(p => new URL(p, BASE).href);

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then(cache => cache.addAll(SHELL))
      .catch(() => {})            // sin red al instalar: ya se llenará al usarla
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys
        .filter(k => k !== SHELL_CACHE && k !== IMG_CACHE && k !== DEMO_IMG_CACHE && k !== SOUND_CACHE)
        .map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (!url.href.startsWith(BASE.href)) return;
  const rel = url.href.slice(BASE.href.length);
  if (rel.startsWith("api/")) return;

  if (rel.startsWith("img/") || /^libros\/.+\.pdf$/.test(rel)) {
    event.respondWith(imageFirst(req));
    return;
  }
  if (rel.startsWith("sonidos/")) {
    event.respondWith(soundFirst(req));
    return;
  }
  event.respondWith(networkFirst(req));
});

async function networkFirst(req) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    /* «no-cache»: se pregunta siempre al servidor (un 304 si no ha cambiado).
       Sin esto el navegador podía servir de su propia caché HTTP un módulo
       viejo junto a otros nuevos y la aplicación no arrancaba («does not
       provide an export named …»). */
    const res = await fetch(req, { cache: "no-cache" });
    if (res.ok && res.status === 200) await cacheIfChanged(cache, stripQuery(req), res);
    /* Contesta el túnel que Mesa no está: mejor la copia, que avisa y se
       conecta sola, que la página de error de Cloudflare */
    if (res.status >= 500) throw new Error("sin Mesa");
    return res;
  } catch {
    const hit = await cache.match(stripQuery(req));
    if (hit) return hit;
    if (req.mode === "navigate") {
      const shell = await cache.match(BASE.href);
      if (shell) return shell;
    }
    return new Response("Sin conexión con la partida", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
}

/* Si el ETag no ha cambiado, la copia guardada ya vale: ni se clona ni se
   vuelve a escribir. Un fallo de cuota o de almacenamiento no puede romper
   la respuesta. */
async function cacheIfChanged(cache, key, res) {
  if (!res.ok || res.status !== 200) return;
  let prev = null;
  try { prev = await cache.match(key); } catch {}
  if (prev && sameVersion(prev.headers, res.headers)) return;
  const copy = res.clone();
  cache.put(key, copy).catch(() => {});
}
function sameVersion(a, b) {
  const etagA = a.get("ETag"), etagB = b.get("ETag");
  if (etagA || etagB) return !!etagA && etagA === etagB;
  const lastA = a.get("Last-Modified"), lastB = b.get("Last-Modified");
  return !!lastA && lastA === lastB && a.get("Content-Length") === b.get("Content-Length");
}

/* «/?role=dm» y «/» son la misma página: se guarda una sola vez */
function stripQuery(req) {
  const url = new URL(req.url);
  if (req.mode !== "navigate" || !url.search) return req;
  return new Request(url.origin + url.pathname);
}

async function imageFirst(req) {
  const hit = await caches.match(req);   // también las de la versión de prueba
  if (hit) return hit;
  const cache = await caches.open(IMG_CACHE);
  const res = await fetch(req);
  /* Un PDF grande puede no caber: se sirve igual aunque no se guarde */
  if (res.ok) cache.put(req, res.clone()).then(() => trim(cache)).catch(() => {});
  return res;
}

/* Los sonidos de la biblioteca se guardan la primera vez que suenan. Un
   sonido que cambie tiene que cambiar también de nombre: el guardado no caduca. */
async function soundFirst(req) {
  const cache = await caches.open(SOUND_CACHE);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) cache.put(req, res.clone());
  return res;
}

async function trim(cache) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - IMG_LIMIT; i++) await cache.delete(keys[i]);
}
