/* La conexión con la mesa: pedir cosas con un límite de espera, enterarse de
   que se ha caído aunque nadie lo diga, y contarlo con palabras.

   Una conexión puede morir en silencio (el móvil se duerme, se cambia de wifi,
   el ordenador se suspende): ni el navegador ni el servidor avisan. Por eso
   nada espera sin fin y el servidor manda un latido que aquí se echa en falta. */

import { el, overlayHost, toast } from "./util.js";
import { icon } from "./icons.js";

const HERE = /^(localhost|127\.|\[::1\])/, LAN = /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/;

/* Por qué falló lo último: «red» no se llega, «mesa» contesta otro en su lugar
   (Cloudflare, el router de un hotel), «lenta» se acabó la espera. */
let cause = "red";
export function whyLost(kind = cause, host = location.hostname, online = navigator.onLine) {
  if (HERE.test(host)) return "Mesa no contesta en este ordenador: puede que se haya cerrado. Ábrela otra vez y esta página se conectará sola.";
  if (online === false) return "Este aparato se ha quedado sin red. Mira el wifi o los datos.";
  if (kind === "mesa") return host.endsWith(".trycloudflare.com")
    ? "Mesa no contesta en el ordenador del DM. Si la ha cerrado y vuelto a abrir, la dirección ha cambiado: pídele la nueva."
    : "Mesa no contesta en el ordenador del DM: puede que esté cerrada o que el ordenador se haya dormido.";
  if (LAN.test(host)) return "No se llega al ordenador del DM. Mira que sigues en su misma wifi, que no se haya dormido y que Mesa siga abierta.";
  return kind === "lenta" ? "La conexión va muy lenta o se corta. Prueba a acercarte al wifi o a usar los datos."
    : "No se llega al ordenador del DM. Mira tu conexión; si te va bien, puede que Mesa esté cerrada o que ese ordenador se haya dormido.";
}

/* «lost» distingue un fallo de red de un «no» de Mesa. «limit» en ms; 0, sin límite */
export async function request(url, { what = "Eso no se ha podido hacer.", limit, blob = false, ...opts } = {}) {
  const size = opts.body ? opts.body.size || opts.body.length || 0 : 0;
  const ctl = new AbortController(), most = limit === undefined ? 20000 + size / 25 : limit;
  const timer = most && setTimeout(() => ctl.abort(), most);
  try {
    const res = await fetch(url, { ...opts, signal: ctl.signal });
    const json = /json/.test(res.headers.get("content-type") || "");
    /* Mesa siempre contesta JSON: una página web es de quien está en medio */
    if (!json && !(blob && res.ok)) throw new Error("no es Mesa");
    return { ok: res.ok, status: res.status, data: json ? await res.json() : await res.blob() };
  } catch (e) {
    cause = ctl.signal.aborted ? "lenta" : e instanceof TypeError ? "red" : "mesa";
    throw Object.assign(new Error(`${what} ${whyLost()}`), { lost: true });
  } finally { clearTimeout(timer); }
}

/* Un flujo de avisos del servidor. «lost» se llama una vez, cuando se corta o
   cuando deja de latir. */
const OPENING = 12000, FIRST = 60000, SILENCE = 25000, STALE = 15000;
export function listen(url, handlers, lost) {
  const es = new EventSource(url);
  let last = Date.now(), most = OPENING;
  const seen = () => { last = Date.now(); most = SILENCE; };
  for (const [k, fn] of Object.entries(handlers)) es.addEventListener(k, e => { seen(); fn(JSON.parse(e.data)); });
  es.addEventListener("latido", seen);
  /* El primer estado puede ser grande y la conexión, lenta */
  es.onopen = () => { last = Date.now(); most = FIRST; };
  const close = () => { clearInterval(timer); es.close(); };
  const fail = () => { close(); lost(); };
  es.onerror = fail;
  /* Con la hora y no con un solo temporizador: dormido, el tiempo no corre */
  const timer = setInterval(() => { if (Date.now() - last > most) fail(); }, 5000);
  close.stale = () => Date.now() - last > STALE;
  return close;
}

/* Vuelve la red, se desbloquea el móvil o se vuelve a la pestaña. Devuelve
   cómo dejar de escucharlo. */
export function onWake(fn) {
  const shown = () => { if (!document.hidden) fn(); }, back = e => { if (e.persisted) fn(); };
  addEventListener("online", fn);
  addEventListener("pageshow", back);
  document.addEventListener("visibilitychange", shown);
  return () => { removeEventListener("online", fn); removeEventListener("pageshow", back); document.removeEventListener("visibilitychange", shown); };
}

/* El aviso, por encima de todo: también de una ventana abierta o del mapa a
   pantalla completa. Los cortes de un instante no lo sacan. */
export function showLost({ onStatus, retry }) {
  let node = null, timer = null;
  const paint = () => {
    if (!node) {
      node = el(`<div class="net-lost" role="alert">${icon("wifi", 22)}<div><b>Sin conexión con la partida</b><p></p><small>Se vuelve a intentar solo. Mientras tanto, lo que hagas puede no guardarse.</small></div><button class="btn sm">Reintentar</button></div>`);
      node.querySelector("button").addEventListener("click", retry);
      overlayHost().appendChild(node);
      document.documentElement.classList.add("is-lost");
    }
    const p = node.querySelector("p"), text = whyLost();
    if (p.dataset.say !== text) { p.dataset.say = text; p.textContent = text; }
  };
  onStatus(ok => {
    if (!ok) { if (node) paint(); else timer = timer || setTimeout(paint, 1200); return; }
    clearTimeout(timer);
    timer = null;
    document.dispatchEvent(new CustomEvent("mesa:online"));
    if (!node) return;
    node.remove();
    node = null;
    document.documentElement.classList.remove("is-lost");
    toast("Conexión recuperada", "good");
    /* Las imágenes que se pidieron sin red se quedaron rotas */
    for (const img of document.images) if (img.complete && !img.naturalWidth && img.src) img.src = img.src;
  });
}
