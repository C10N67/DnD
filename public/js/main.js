/* Arranque: vuelve a la partida en la que estaba esta pestaña o abre el
   launcher, que es donde se elige campaña, papel y personaje. */

import { useArtSet } from "./conjuntos.js";
import "./ventana.js";
import { toast } from "./util.js";
import { store, tabSession, savedSeat, saveSeat, useSession, forgetSeat, dmKey, join, ping, connect, reconnect, onState, onStatus, showDoc, DEMO } from "./net.js";
import { showLost } from "./conexion.js";
import { startI18n, loadSpellTexts } from "./i18n.js";
import { transition } from "./efectos.js";
import { setBaseFaces } from "./schema.js";
import { openLauncher } from "./launcher.js";
import { fullscreenOnTouch } from "./fullscreen.js";

const app = () => document.getElementById("app");
if (window.mesaEscritorio && window.mesaEscritorio.barra) document.documentElement.classList.add("ventana");

/* Los botones laterales del ratón (3, atrás; 4, adelante) sacarían de la partida,
   y el tablero los tomaría por el izquierdo. En el launcher, visto desde un
   navegador, siguen sirviendo para ir atrás. */
for (const t of ["pointerdown", "pointerup", "mousedown", "mouseup", "auxclick"]) addEventListener(t, e => {
  if (e.button !== 3 && e.button !== 4) return;
  e.stopImmediatePropagation();
  if (window.mesaEscritorio || store.session) e.preventDefault();
}, true);

/* La dirección puede pedir papel y campaña (?role=dm&c=…): así el DM lleva
   una campaña en cada pestaña y la tele se abre sola en el proyector. */
const asked = () => {
  const q = new URLSearchParams(location.search), r = q.get("role");
  return { role: ["dm", "player", "screen"].includes(r) ? r : null, campaign: /^[a-z0-9]{6,32}$/.test(q.get("c") || "") ? q.get("c") : "" };
};

/* Entró por el QR de la tele con un móvil o una tableta: dura lo que la pestaña */
function fromQR() {
  try {
    if (new URLSearchParams(location.search).get("qr") === "1") sessionStorage.setItem("mesa.qr", "1");
    return sessionStorage.getItem("mesa.qr") === "1" && !standalone() && matchMedia("(pointer: coarse)").matches;
  } catch { return false; }
}

/* La vista previa de la pestaña Party del DM: la tele dentro de un marco, que
   recibe la partida de la página que la contiene */
async function preview() {
  const { mountScreen } = await import("./screen.js");
  let mounted = false;
  window.mesaVista = doc => {
    showDoc(doc);
    if (mounted) return;
    mounted = true;
    app().className = "";
    mountScreen(app(), { preview: true });
  };
  window.frameElement.dispatchEvent(new Event("mesa:lista"));
}
const framed = () => { try { return !!window.frameElement && new URLSearchParams(location.search).get("vista") === "1"; } catch { return false; } };

async function boot() {
  if (framed()) return preview();
  if (fromQR()) fullscreenOnTouch();
  const { role, campaign } = asked();
  const here = tabSession(role);
  if (here && (!campaign || here.campaign === campaign)) {
    const a = await ping(here.token);
    if (a && a.ok && a.playable) return start({ ...here, campaign: a.campaign });
    if (a && !a.ok) forgetSeat(here);
  }
  /* La tele no tiene nada que elegir: entra sola si hay sesión, y si no, la
     espera con la escena puesta */
  if (role === "screen") {
    try { return await start({ ...await join({ name: "Pantalla", role, campaign }), name: "Pantalla" }); } catch { /* al launcher */ }
  }
  if (role === "dm" && campaign && dmKey()) {
    try {
      const seat = savedSeat(campaign, "dm"), a = seat && await ping(seat.token);
      if (a && a.ok && a.campaign === campaign) return await start({ ...seat, campaign });
      const s = { ...await join({ name: localStorage.getItem("mesa.name") || "DM", role, campaign }), name: "DM" };
      saveSeat(s);
      return await start(s);
    } catch { /* al launcher */ }
  }
  openLauncher(app(), { wanted: role, enter: start, installBox: paintInstall });
}

/* «hold» deja que el launcher acabe su salto antes de cambiar la vista */
async function start(session, hold = Promise.resolve()) {
  useSession(session);
  const role = session.role;
  const [view] = await Promise.all([role === "dm" ? import("./dm.js") : role === "screen" ? import("./screen.js") : import("./player.js"), firstState(), hold]);
  const mount = role === "dm" ? view.mountDM : role === "screen" ? view.mountScreen : view.mountPlayer;
  await transition(() => { app().className = ""; mount(app()); });
  /* Sonido ambiente: lo que el servidor diga que se oye desde aquí */
  const ambient = () => import("./ambient.js").catch(() => new Promise(r => setTimeout(r, 5000)).then(ambient));
  const { ambientUpdate } = await ambient();
  const sound = () => ambientUpdate(role, store.doc ? store.doc.sounds : []);
  onState(sound);
  sound();
}
/* No se pinta nada hasta tener el estado */
function firstState() {
  const once = new Promise(resolve => onState(resolve));
  connect();
  return once;
}

if (!DEMO) showLost({ onStatus, retry: reconnect });

/* Una imagen que falla suelta, con la conexión en pie, se queda rota hasta
   repintar: se pide otra vez, hasta tres veces y cada vez más tarde */
const imgTries = new WeakMap();
document.addEventListener("error", e => {
  const img = e.target, n = imgTries.get(img) || 0;
  if (img.tagName !== "IMG" || n >= 3) return;
  imgTries.set(img, n + 1);
  setTimeout(() => { if (img.isConnected && !img.naturalWidth && img.src) img.src = img.src; }, 1000 * 3 ** n);
}, true);

/* Las imágenes que eligió el DM para esta campaña: antes de que nadie pinte */
onState(doc => useArtSet(doc && doc.session && doc.session.artSet));

/* ---------- Instalar como aplicación ----------
   Chrome y Edge avisan de que se puede instalar; Safari en iPhone no, así
   que ahí se explica el gesto. Y sin HTTPS (fuera de este ordenador) el
   navegador no deja instalar nada: se dice en vez de enseñar un botón que no
   haría nada. */
let installPrompt = null;
const standalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

window.addEventListener("beforeinstallprompt", e => {
  e.preventDefault();
  installPrompt = e;
  paintInstall();
});
window.addEventListener("appinstalled", () => {
  installPrompt = null;
  paintInstall();
  toast("Mesa ya está instalada", "good");
});

function paintInstall() {
  const box = document.getElementById("install");
  if (!box) return;
  let html = "";
  if (standalone() || window.mesaEscritorio) html = "";
  else if (installPrompt) html = `<button class="btn" id="installBtn">Instalar Mesa como aplicación</button>`;
  else if (isIOS() && window.isSecureContext) html = `<p class="prose">Para tenerla como aplicación: botón <b>Compartir</b> → <b>Añadir a pantalla de inicio</b>.</p>`;
  else if (!window.isSecureContext) html = `<p class="prose">Para instalar Mesa como aplicación en este aparato hace falta entrar por HTTPS. Mira «Instalar como aplicación» en el README.</p>`;
  box.innerHTML = html;
  box.classList.toggle("hidden", !html);
  const btn = document.getElementById("installBtn");
  if (btn) btn.addEventListener("click", async () => {
    const ev = installPrompt;
    installPrompt = null;
    if (!ev) return;
    ev.prompt();
    await ev.userChoice.catch(() => null);
    paintInstall();
  });
}

/* En la aplicación de escritorio el servidor está siempre: no hace falta caché */
if ("serviceWorker" in navigator && window.isSecureContext && !window.mesaEscritorio) {
  window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
}

startI18n();
/* En inglés, los conjuros traducidos antes de pintar nada (rollable traduce
   la descripción entera antes de partirla); si tarda, se arranca igual */
/* Las caras de serie de las criaturas (la carpeta «fotos» del servidor): sin
   ellas, o en la versión de prueba, se queda el icono */
const faces = DEMO ? Promise.resolve() : fetch("fotos/indice.json").then(r => r.ok ? r.json() : null)
  .then(j => { if (j) setBaseFaces(j.fotos); }, () => {});
Promise.all([
  Promise.race([loadSpellTexts(), new Promise(r => setTimeout(r, 1500))]),
  Promise.race([faces, new Promise(r => setTimeout(r, 1500))])
]).then(boot).catch(e => { console.error(e); if (!app().children.length) window.cargaFallida(); });
